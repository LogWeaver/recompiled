/**
 * Scan on ingest: checks every pinned release asset against VirusTotal and
 * records the verdict in the lockfile, so the site can hold a new build in
 * quarantine until it is known to be clean.
 *
 *   npm run scan-releases                   # builds whose scan is missing or pending
 *   npm run scan-releases -- --only ship    # slugs starting with "ship"
 *   npm run scan-releases -- --dry-run      # no network: print what would be submitted
 *   npm run scan-releases -- --no-wait      # do not poll analyses submitted this run
 *   npm run scan-releases -- --wait 300     # poll submitted analyses for up to N seconds
 *
 * For each candidate build: look the SHA-256 up (GET /files/{hash}); if
 * VirusTotal has never seen the file, download the pinned asset, confirm it
 * hashes to the lockfile value, and upload it (POST /files, or the upload-URL
 * route above 32 MB). Builds VirusTotal cannot take are recorded as
 * `pending` with a note, never skipped. The public-API budget of 4 requests
 * per minute is respected with backoff; set VIRUSTOTAL_REQUESTS_PER_MINUTE
 * for a premium key.
 *
 * Runs after verify-releases, which carries existing scans forward while a
 * build's hash is unchanged. Needs VIRUSTOTAL_API_KEY unless --dry-run.
 *
 * Exit status is non-zero when the key is missing or a downloaded asset did
 * not match its pinned hash. A malicious verdict is not a failure here: it
 * is written to the lockfile, hidden by the site, and shown to the reviewer
 * of the refresh pull request.
 */
import { createHash } from "node:crypto";
import { createWriteStream, openAsBlob } from "node:fs";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { Lock, type Build, type EntryKind } from "../catalog/schema";
import {
  DIRECT_UPLOAD_LIMIT,
  UPLOAD_URL_LIMIT,
  VirusTotalClient,
  scanBuild,
  settleAnalyses,
  type ScanOutcome,
} from "./virustotal";

const ROOT = path.resolve(import.meta.dirname, "..");
const LOCK_DIR = path.join(ROOT, "catalog", "lock");
const KINDS: EntryKind[] = ["game", "emulator"];

const args = process.argv.slice(2);
const onlyIdx = args.indexOf("--only");
const only = onlyIdx >= 0 ? args[onlyIdx + 1] : undefined;
const dryRun = args.includes("--dry-run");
const waitIdx = args.indexOf("--wait");
const waitSeconds = args.includes("--no-wait")
  ? 0
  : waitIdx >= 0
    ? Number(args[waitIdx + 1])
    : 600;

function fmtSize(bytes: number): string {
  if (bytes >= 1 << 30) return `${(bytes / (1 << 30)).toFixed(1)} GB`;
  if (bytes >= 1 << 20) return `${(bytes / (1 << 20)).toFixed(1)} MB`;
  return `${Math.ceil(bytes / 1024)} KB`;
}

function needsScan(b: Build): boolean {
  return b.sha256 !== null && (!b.scan || b.scan.verdict === "pending");
}

function uploadRoute(size: number): string {
  if (size > UPLOAD_URL_LIMIT) return "record pending (over the 650 MB limit)";
  if (size > DIRECT_UPLOAD_LIMIT) return "upload via GET /files/upload_url";
  return "upload via POST /files";
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Downloads one asset to `dir`, verifying its hash on the way through. */
async function downloadVerified(
  build: Build,
  dir: string,
): Promise<Blob | null> {
  const target = path.join(dir, `${build.sha256}.bin`);
  const res = await fetch(build.url, {
    headers: { "User-Agent": "recompiled-catalog-scan" },
  });
  if (!res.ok || !res.body) {
    throw new Error(`download ${res.status} for ${build.url}`);
  }
  const hash = createHash("sha256");
  const source = Readable.fromWeb(
    res.body as import("node:stream/web").ReadableStream,
  );
  source.on("data", (chunk: Buffer) => hash.update(chunk));
  await pipeline(source, createWriteStream(target));
  const actual = hash.digest("hex");
  if (actual !== build.sha256) {
    console.error(
      `  x ${build.assetName}: downloaded SHA-256 ${actual} does not match pinned ${build.sha256}`,
    );
    await rm(target, { force: true });
    return null;
  }
  return openAsBlob(target);
}

type Candidate = { file: string; lock: Lock; build: Build };

async function loadCandidates(): Promise<{
  locks: Map<string, Lock>;
  candidates: Candidate[];
}> {
  const locks = new Map<string, Lock>();
  const candidates: Candidate[] = [];
  for (const kind of KINDS) {
    const dir = path.join(LOCK_DIR, `${kind}s`);
    let files: string[];
    try {
      files = (await readdir(dir)).filter((f) => f.endsWith(".json")).sort();
    } catch {
      continue;
    }
    for (const f of files) {
      const file = path.join(dir, f);
      const lock = Lock.parse(JSON.parse(await readFile(file, "utf8")));
      locks.set(file, lock);
      if (only && !lock.slug.startsWith(only)) continue;
      for (const build of lock.builds) {
        if (needsScan(build)) candidates.push({ file, lock, build });
      }
    }
  }
  return { locks, candidates };
}

async function main() {
  const { locks, candidates } = await loadCandidates();
  const total = [...locks.values()].reduce((n, l) => n + l.builds.length, 0);
  console.log(
    `${candidates.length} of ${total} builds need a scan${only ? ` (slugs starting with "${only}")` : ""}`,
  );

  if (dryRun) {
    for (const { lock, build } of candidates) {
      const prior = build.scan;
      const step = prior?.analysisId
        ? `check analysis ${prior.analysisId}`
        : `if unknown, ${uploadRoute(build.size)}`;
      console.log(
        `  ${lock.slug} ${build.assetName} (${fmtSize(build.size)}): look up ${build.sha256}; ${step}`,
      );
    }
    console.log("dry run: nothing submitted, nothing written");
    return;
  }

  const apiKey = process.env.VIRUSTOTAL_API_KEY;
  if (!apiKey) {
    console.error(
      "VIRUSTOTAL_API_KEY is not set. Builds cannot be promoted unscanned; set the key or use --dry-run.",
    );
    process.exit(1);
  }
  if (candidates.length === 0) {
    console.log("every pinned build already has a verdict");
    return;
  }

  const perMinute = Number(process.env.VIRUSTOTAL_REQUESTS_PER_MINUTE) || 4;
  const client = new VirusTotalClient(
    { apiKey, requestsPerMinute: perMinute },
    { fetch, now: Date.now, sleep, log: console.log },
  );
  const tmp = await mkdtemp(path.join(tmpdir(), "recompiled-scan-"));
  const results: { build: Build; outcome: ScanOutcome }[] = [];
  let hashMismatches = 0;

  try {
    for (const { lock, build } of candidates) {
      console.log(`> ${lock.slug} ${build.assetName} (${fmtSize(build.size)})`);
      const outcome = await scanBuild(build, {
        client,
        now: Date.now,
        log: console.log,
        fetchAsset: (b) => downloadVerified(b, tmp),
      });
      if (outcome.hashMismatch) hashMismatches++;
      results.push({ build, outcome });
      const s = outcome.scan;
      console.log(
        `  ${s.verdict} (${s.detections}/${s.engines})${s.note ? `: ${s.note}` : ""}`,
      );
    }

    const submitted = results.filter((r) => r.outcome.submitted);
    if (submitted.length > 0 && waitSeconds > 0) {
      console.log(
        `\nwaiting up to ${waitSeconds}s for ${submitted.length} analysis(es)`,
      );
      await settleAnalyses(submitted, {
        client,
        now: Date.now,
        log: console.log,
        sleep,
        deadlineMs: waitSeconds * 1000,
      });
    }
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }

  // Apply outcomes to the in-memory locks and write the ones that changed.
  let written = 0;
  for (const { build, outcome } of results) build.scan = outcome.scan;
  for (const [file, lock] of locks) {
    const next = JSON.stringify(Lock.parse(lock), null, 2) + "\n";
    const prev = await readFile(file, "utf8");
    if (next !== prev) {
      await writeFile(file, next);
      written++;
    }
  }

  const counts: Record<string, number> = {};
  for (const { outcome } of results) {
    counts[outcome.scan.verdict] = (counts[outcome.scan.verdict] ?? 0) + 1;
  }
  console.log(
    `\n${results.length} scanned: ${Object.entries(counts)
      .map(([v, n]) => `${n} ${v}`)
      .join(", ")}; ${written} lockfile(s) updated; ${client.requests} API request(s)`,
  );
  const flagged = results.filter(
    (r) => r.outcome.scan.verdict !== "clean" && r.outcome.scan.verdict !== "pending",
  );
  for (const { build, outcome } of flagged) {
    console.error(
      `! ${build.assetName}: ${outcome.scan.verdict} (${outcome.scan.detections}/${outcome.scan.engines}) ${outcome.scan.reportUrl}`,
    );
  }
  if (hashMismatches > 0) {
    console.error(
      `\n${hashMismatches} asset(s) no longer match their pinned hash; refusing to continue`,
    );
    process.exit(1);
  }
}

main();
