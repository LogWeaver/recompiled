/**
 * Mirroring pinned builds to object storage. Pure logic over an injectable
 * store and fetcher so it can be tested against an in-process mock; the
 * S3 client and the catalog walk live in mirror-releases.ts.
 *
 * Rules, in order:
 *   1. A build without a pinned SHA-256 is never mirrored, nor is one the
 *      malware scan flagged (its mirror URL, if any, is dropped).
 *   2. An object already present with the right size is left alone
 *      (idempotent), and the build just gets its mirror URL.
 *   3. The upstream file is downloaded and hashed; bytes that do not match
 *      the pin are never uploaded.
 *   4. After upload the object is read back and hashed again; a mismatch
 *      deletes it and fails.
 */
import { createHash } from "node:crypto";
import { once } from "node:events";
import { createWriteStream } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import { finished } from "node:stream/promises";
import type { Build, EntryKind, Lock } from "../catalog/schema";
import { isHidden } from "../src/lib/release-state";

export type ObjectStore = {
  /** Size of the object, or null when it does not exist. */
  head(key: string): Promise<{ size: number } | null>;
  /** Uploads a local file as the object. */
  put(key: string, filePath: string, size: number): Promise<void>;
  /** Streams the object back. */
  get(key: string): Promise<AsyncIterable<Uint8Array>>;
  delete(key: string): Promise<void>;
};

/** Downloads `url` to `dest` and returns the SHA-256 of what was written. */
export type Fetcher = (url: string, dest: string) => Promise<string>;

export type MirrorDeps = {
  store: ObjectStore;
  fetchToFile: Fetcher;
  /** Base URL the bucket is served from, without a trailing slash. */
  publicBase: string;
  /** Where downloads are staged. */
  tmpDir: string;
  dryRun?: boolean;
  log?: (line: string) => void;
};

export type MirrorOutcome =
  | { status: "present"; mirrorUrl: string }
  | { status: "uploaded"; mirrorUrl: string }
  | { status: "dry-run"; mirrorUrl: string }
  | { status: "unverified" }
  /** The scan flagged this file; the site hides it, so the mirror must not offer it. */
  | { status: "withheld" }
  | { status: "failed"; reason: string };

/** `games/<slug>/<tag>/<asset>`: one object per pinned file, forever. */
export function mirrorKey(
  kind: EntryKind,
  slug: string,
  tag: string,
  assetName: string,
): string {
  return `${kind}s/${slug}/${tag}/${assetName}`;
}

export function mirrorUrlFor(publicBase: string, key: string): string {
  const base = publicBase.replace(/\/+$/, "");
  return `${base}/${key.split("/").map(encodeURIComponent).join("/")}`;
}

export async function sha256OfStream(
  stream: AsyncIterable<Uint8Array>,
): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of stream) hash.update(chunk);
  return hash.digest("hex");
}

/** The default fetcher: streams a URL to disk while hashing it. */
export async function fetchToFile(url: string, dest: string): Promise<string> {
  const res = await fetch(url, {
    headers: { "User-Agent": "recompiled-catalog-mirror" },
  });
  if (!res.ok || !res.body) {
    throw new Error(`download ${res.status} for ${url}`);
  }
  const hash = createHash("sha256");
  const out = createWriteStream(dest);
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    hash.update(value);
    if (!out.write(value)) await once(out, "drain");
  }
  out.end();
  await finished(out);
  return hash.digest("hex");
}

export async function mirrorBuild(
  kind: EntryKind,
  slug: string,
  tag: string,
  build: Build,
  deps: MirrorDeps,
): Promise<MirrorOutcome> {
  const log = deps.log ?? (() => {});
  if (!build.sha256) return { status: "unverified" };
  if (isHidden(build)) return { status: "withheld" };

  const key = mirrorKey(kind, slug, tag, build.assetName);
  const mirrorUrl = mirrorUrlFor(deps.publicBase, key);

  const existing = await deps.store.head(key);
  if (existing && existing.size === build.size) {
    return { status: "present", mirrorUrl };
  }
  if (existing) {
    log(
      `  ${key}: present with size ${existing.size}, expected ${build.size}; re-uploading`,
    );
  }
  if (deps.dryRun) return { status: "dry-run", mirrorUrl };

  const staged = path.join(
    deps.tmpDir,
    `${slug}-${tag}-${build.assetName}`.replace(/[^\w.-]+/g, "_"),
  );
  try {
    log(`  downloading ${build.assetName}`);
    const got = await deps.fetchToFile(build.url, staged);
    if (got !== build.sha256) {
      return {
        status: "failed",
        reason: `${build.assetName}: upstream bytes hash to ${got}, not the pinned ${build.sha256}; not mirrored`,
      };
    }

    log(`  uploading ${key}`);
    await deps.store.put(key, staged, build.size);

    const readBack = await sha256OfStream(await deps.store.get(key));
    if (readBack !== build.sha256) {
      await deps.store.delete(key).catch(() => {});
      return {
        status: "failed",
        reason: `${key}: mirror returned ${readBack} after upload, not ${build.sha256}; object removed`,
      };
    }
    return { status: "uploaded", mirrorUrl };
  } catch (err) {
    return {
      status: "failed",
      reason: `${build.assetName}: ${(err as Error).message}`,
    };
  } finally {
    await rm(staged, { force: true });
  }
}

export type LockMirrorResult = {
  lock: Lock;
  changed: boolean;
  outcomes: { assetName: string; outcome: MirrorOutcome }[];
};

/** Mirrors every build of a lockfile and returns it with mirror URLs set. */
export async function mirrorLock(
  lock: Lock,
  deps: MirrorDeps,
): Promise<LockMirrorResult> {
  const outcomes: LockMirrorResult["outcomes"] = [];
  const builds: Build[] = [];
  let changed = false;
  for (const build of lock.builds) {
    const outcome = await mirrorBuild(
      lock.kind,
      lock.slug,
      lock.release.tag,
      build,
      deps,
    );
    outcomes.push({ assetName: build.assetName, outcome });
    let mirrorUrl = build.mirrorUrl;
    if (outcome.status === "present" || outcome.status === "uploaded") {
      mirrorUrl = outcome.mirrorUrl;
    } else if (
      outcome.status === "unverified" ||
      outcome.status === "withheld"
    ) {
      mirrorUrl = undefined;
    }
    if (mirrorUrl !== build.mirrorUrl) changed = true;
    builds.push({ ...build, mirrorUrl });
  }
  return { lock: { ...lock, builds }, changed, outcomes };
}
