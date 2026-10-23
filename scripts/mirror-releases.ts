/**
 * Mirrors every pinned build to an S3-compatible bucket and records the
 * mirror URL in the lockfile.
 *
 *   npm run mirror-releases                    # every game and emulator
 *   npm run mirror-releases -- --only ship     # slugs starting with "ship"
 *   npm run mirror-releases -- --dry-run       # report, upload nothing
 *
 * Objects are keyed `<kind>s/<slug>/<tag>/<assetName>` and never
 * overwritten once present with the right size, so a re-run is a no-op and
 * old releases stay available. Only builds with a pinned SHA-256 are
 * mirrored; the upstream bytes are hashed before upload and the object is
 * read back and hashed after, so the mirror can only ever hold the pinned
 * bytes. See docs/mirrors.md for the bucket setup.
 *
 * Environment (all required unless noted):
 *   MIRROR_ENDPOINT           S3 endpoint, e.g. https://<account>.r2.cloudflarestorage.com
 *   MIRROR_BUCKET             bucket name
 *   MIRROR_ACCESS_KEY_ID      access key with read and write on the bucket
 *   MIRROR_SECRET_ACCESS_KEY  its secret
 *   MIRROR_PUBLIC_URL         base URL the bucket is served from, e.g. https://mirror.recompiled.gg
 *   MIRROR_REGION             optional, default "auto" (what R2 expects)
 */
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { createReadStream } from "node:fs";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Lock, type EntryKind } from "../catalog/schema";
import {
  fetchToFile,
  mirrorLock,
  type MirrorOutcome,
  type ObjectStore,
} from "./mirror";

const ROOT = path.resolve(import.meta.dirname, "..");
const LOCK_DIR = path.join(ROOT, "catalog", "lock");
const KINDS: EntryKind[] = ["game", "emulator"];

const args = process.argv.slice(2);
const onlyIdx = args.indexOf("--only");
const only = onlyIdx >= 0 ? args[onlyIdx + 1] : undefined;
const dryRun = args.includes("--dry-run");

type Config = {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicUrl: string;
  region: string;
};

function readConfig(): Config {
  const need = (name: string): string => {
    const v = process.env[name];
    if (!v) {
      console.error(
        `missing ${name}. Required: MIRROR_ENDPOINT, MIRROR_BUCKET, MIRROR_ACCESS_KEY_ID, MIRROR_SECRET_ACCESS_KEY, MIRROR_PUBLIC_URL (see docs/mirrors.md)`,
      );
      process.exit(1);
    }
    return v;
  };
  return {
    endpoint: need("MIRROR_ENDPOINT"),
    bucket: need("MIRROR_BUCKET"),
    accessKeyId: need("MIRROR_ACCESS_KEY_ID"),
    secretAccessKey: need("MIRROR_SECRET_ACCESS_KEY"),
    publicUrl: need("MIRROR_PUBLIC_URL"),
    region: process.env.MIRROR_REGION || "auto",
  };
}

/** An ObjectStore over the AWS SDK, which also speaks to R2 and MinIO. */
export function s3Store(client: S3Client, bucket: string): ObjectStore {
  return {
    async head(key) {
      try {
        const res = await client.send(
          new HeadObjectCommand({ Bucket: bucket, Key: key }),
        );
        return { size: res.ContentLength ?? -1 };
      } catch (err) {
        const status = (err as { $metadata?: { httpStatusCode?: number } })
          .$metadata?.httpStatusCode;
        if (status === 404) return null;
        throw err;
      }
    },
    async put(key, filePath, size) {
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: createReadStream(filePath),
          ContentLength: size,
          ContentType: "application/octet-stream",
        }),
      );
    },
    async get(key) {
      const res = await client.send(
        new GetObjectCommand({ Bucket: bucket, Key: key }),
      );
      if (!res.Body) throw new Error(`empty body for ${key}`);
      return res.Body as AsyncIterable<Uint8Array>;
    },
    async delete(key) {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
  };
}

export function s3Client(cfg: Config): S3Client {
  return new S3Client({
    endpoint: cfg.endpoint,
    region: cfg.region,
    credentials: {
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
    },
    forcePathStyle: true,
    // R2 does not accept the aws-chunked encoding the SDK uses for its
    // default CRC checksums; integrity is checked by hashing the read-back.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
}

function describe(outcome: MirrorOutcome): string {
  switch (outcome.status) {
    case "present":
      return "already mirrored";
    case "uploaded":
      return "uploaded and verified";
    case "dry-run":
      return "would upload";
    case "unverified":
      return "no pinned SHA-256, not mirrored";
    case "withheld":
      return "flagged by the malware scan, not mirrored";
    case "failed":
      return `FAILED: ${outcome.reason}`;
  }
}

async function main() {
  const cfg = readConfig();
  const store = s3Store(s3Client(cfg), cfg.bucket);
  const tmpDir = await mkdtemp(path.join(tmpdir(), "recompiled-mirror-"));
  let failures = 0;
  const summary: { kind: EntryKind; slug: string; mirrored: number; total: number }[] =
    [];

  try {
    for (const kind of KINDS) {
      const dir = path.join(LOCK_DIR, `${kind}s`);
      let files: string[];
      try {
        files = (await readdir(dir)).filter((f) => f.endsWith(".json")).sort();
      } catch {
        continue;
      }
      for (const file of files) {
        const slug = path.basename(file, ".json");
        if (only && !slug.startsWith(only)) continue;
        const lockPath = path.join(dir, file);
        const lock = Lock.parse(JSON.parse(await readFile(lockPath, "utf8")));
        console.log(`> ${kind} ${slug} @ ${lock.release.tag}`);

        const result = await mirrorLock(lock, {
          store,
          fetchToFile,
          publicBase: cfg.publicUrl,
          tmpDir,
          dryRun,
          log: (line) => console.log(line),
        });
        for (const { assetName, outcome } of result.outcomes) {
          const line = `  ${assetName}: ${describe(outcome)}`;
          if (outcome.status === "failed") {
            failures++;
            console.error(line);
          } else {
            console.log(line);
          }
        }
        if (result.changed && !dryRun) {
          await writeFile(
            lockPath,
            JSON.stringify(Lock.parse(result.lock), null, 2) + "\n",
          );
        }
        summary.push({
          kind,
          slug,
          mirrored: result.lock.builds.filter((b) => b.mirrorUrl).length,
          total: result.lock.builds.length,
        });
      }
    }
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }

  const mirrored = summary.reduce((n, s) => n + s.mirrored, 0);
  const total = summary.reduce((n, s) => n + s.total, 0);
  if (failures > 0) {
    console.error(`\n${failures} build(s) failed; ${mirrored}/${total} mirrored`);
    process.exit(1);
  }
  console.log(`\n${mirrored}/${total} builds mirrored${dryRun ? " (dry run)" : ""}`);
}

// Only run as a script; tests import s3Store and s3Client.
if (process.argv[1] && /mirror-releases\.(ts|js)$/.test(process.argv[1])) {
  main();
}
