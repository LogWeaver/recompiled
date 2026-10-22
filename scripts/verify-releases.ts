/**
 * Refreshes catalog/lock from upstream GitHub releases.
 *
 *   npm run verify-releases                     # every game and emulator
 *   npm run verify-releases -- --only ship      # slugs starting with "ship"
 *   npm run verify-releases -- --no-download    # never download assets
 *
 * For every entry (catalog/games and catalog/emulators): resolve the repo
 * (following renames), fetch the release the entry's channel points at, match
 * assets against the entry's asset rules, and record each build's SHA-256.
 * GitHub publishes a digest for most assets; when it does not, the asset is
 * downloaded and hashed here unless --no-download.
 *
 * Lockfiles are written to catalog/lock/<kind>/<slug>.json. A build's `scan`
 * (from scripts/scan-releases.ts) is carried over whenever the SHA-256 is
 * unchanged; run scan-releases after this to scan anything new.
 *
 * Set GITHUB_TOKEN to raise the API rate limit. Unauthenticated is fine for a
 * catalog this size.
 *
 * A lockfile is only rewritten when something other than checkedAt or the
 * star count changed, so a quiet upstream leaves the working tree clean.
 * When a pinned release tag changes (or an entry is new), the last line of
 * output is a single machine-readable summary:
 *
 *   release-changes: [{"kind":"game","slug":"...","from":"1.0.0","to":"1.1.0"}]
 *
 * "from" is null for an entry that had no lockfile yet.
 */
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  Emulator,
  Game,
  Lock,
  type AssetRule,
  type Build,
  type EntryKind,
  type ReleaseChannel,
} from "../catalog/schema";

const ROOT = path.resolve(import.meta.dirname, "..");
const LOCK_DIR = path.join(ROOT, "catalog", "lock");

/** The fields the verifier needs, common to games and emulators. */
type Entry = {
  kind: EntryKind;
  slug: string;
  title: string;
  repo: string;
  release: ReleaseChannel;
  assets: AssetRule[];
};

type Source = {
  kind: EntryKind;
  dir: string;
  parse: (raw: unknown) => Entry;
};

const SOURCES: Source[] = [
  {
    kind: "game",
    dir: path.join(ROOT, "catalog", "games"),
    parse: (raw) => {
      const g = Game.parse(raw);
      return {
        kind: "game",
        slug: g.slug,
        title: g.title,
        repo: g.project.repo,
        release: g.release,
        assets: g.assets,
      };
    },
  },
  {
    kind: "emulator",
    dir: path.join(ROOT, "catalog", "emulators"),
    parse: (raw) => {
      const e = Emulator.parse(raw);
      return {
        kind: "emulator",
        slug: e.slug,
        title: e.name,
        repo: e.project.repo,
        release: e.release,
        assets: e.assets,
      };
    },
  },
];

const args = process.argv.slice(2);
const onlyIdx = args.indexOf("--only");
const only = onlyIdx >= 0 ? args[onlyIdx + 1] : undefined;
const download = !args.includes("--no-download");

const headers: Record<string, string> = {
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
  "User-Agent": "recompiled-catalog-verify",
};
if (process.env.GITHUB_TOKEN) {
  headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
}

async function gh<T>(endpoint: string): Promise<T> {
  const res = await fetch(`https://api.github.com/${endpoint}`, { headers });
  if (!res.ok) {
    const remaining = res.headers.get("x-ratelimit-remaining");
    const hint =
      res.status === 403 && remaining === "0"
        ? " (rate limited; set GITHUB_TOKEN)"
        : "";
    throw new Error(`GitHub ${res.status} for ${endpoint}${hint}`);
  }
  return (await res.json()) as T;
}

type RepoResponse = {
  full_name: string;
  html_url: string;
  stargazers_count: number;
  license: { spdx_id: string; name: string } | null;
};

type AssetResponse = {
  name: string;
  size: number;
  digest: string | null;
  browser_download_url: string;
};

type ReleaseResponse = {
  tag_name: string;
  name: string | null;
  published_at: string | null;
  html_url: string;
  prerelease: boolean;
  assets: AssetResponse[];
};

async function fetchRelease(
  repo: string,
  release: ReleaseChannel,
): Promise<ReleaseResponse> {
  switch (release.channel) {
    case "latest":
      return gh<ReleaseResponse>(`repos/${repo}/releases/latest`);
    case "tag":
      return gh<ReleaseResponse>(`repos/${repo}/releases/tags/${release.tag}`);
    case "prerelease": {
      const list = await gh<ReleaseResponse[]>(
        `repos/${repo}/releases?per_page=5`,
      );
      if (list.length === 0) throw new Error(`no releases for ${repo}`);
      return list[0];
    }
  }
}

async function sha256Of(url: string, expectedSize: number): Promise<string> {
  const res = await fetch(url, {
    headers: { "User-Agent": headers["User-Agent"] },
  });
  if (!res.ok || !res.body) {
    throw new Error(`download ${res.status} for ${url}`);
  }
  const hash = createHash("sha256");
  let seen = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    hash.update(value);
    seen += value.byteLength;
  }
  if (seen !== expectedSize) {
    throw new Error(
      `size mismatch for ${url}: got ${seen}, expected ${expectedSize}`,
    );
  }
  return hash.digest("hex");
}

function parseDigest(digest: string | null): string | null {
  if (!digest) return null;
  const m = /^sha256:([0-9a-f]{64})$/.exec(digest);
  return m ? m[1] : null;
}

function fmtSize(bytes: number): string {
  if (bytes >= 1 << 30) return `${(bytes / (1 << 30)).toFixed(1)} GB`;
  if (bytes >= 1 << 20) return `${(bytes / (1 << 20)).toFixed(1)} MB`;
  return `${Math.ceil(bytes / 1024)} KB`;
}

function licenseLabel(license: RepoResponse["license"]): string | null {
  if (!license) return null;
  return license.spdx_id === "NOASSERTION" ? license.name : license.spdx_id;
}

type VerifyResult = { lock: Lock; unmatchedRules: number };

async function verifyEntry(
  entry: Entry,
  existing: Lock | null,
): Promise<VerifyResult> {
  const repo = await gh<RepoResponse>(`repos/${entry.repo}`);
  if (repo.full_name !== entry.repo) {
    console.log(`  note: ${entry.repo} now lives at ${repo.full_name}`);
  }
  const release = await fetchRelease(repo.full_name, entry.release);
  const sameRelease = existing?.release.tag === release.tag_name;

  const builds: Build[] = [];
  let unmatchedRules = 0;
  for (const rule of entry.assets) {
    const re = new RegExp(rule.pattern);
    const matches = release.assets.filter((a) => re.test(a.name));
    if (matches.length === 0) {
      unmatchedRules++;
      console.warn(
        `  warn: no asset matched /${rule.pattern}/ for ${rule.platform}`,
      );
    }
    for (const asset of matches) {
      let sha256 = parseDigest(asset.digest);
      let hashSource: Build["hashSource"] = sha256
        ? "github-digest"
        : "unavailable";

      // Reuse a hash already computed for this exact asset in this release.
      const prior = sameRelease
        ? existing?.builds.find(
            (b) =>
              b.assetName === asset.name && b.size === asset.size && b.sha256,
          )
        : undefined;
      if (!sha256 && prior?.sha256) {
        sha256 = prior.sha256;
        hashSource = prior.hashSource;
      }

      if (!sha256 && download) {
        console.log(`  hashing ${asset.name} (${fmtSize(asset.size)})`);
        sha256 = await sha256Of(asset.browser_download_url, asset.size);
        hashSource = "downloaded";
      }

      // A scan describes exact bytes, so it follows the hash: kept while the
      // asset is byte-identical (even across a tag change), dropped as soon as
      // the hash differs so scan-releases looks at the new bytes.
      const scan = sha256
        ? existing?.builds.find((b) => b.sha256 === sha256)?.scan
        : undefined;

      builds.push({
        platform: rule.platform,
        arch: rule.arch,
        label: rule.label,
        assetName: asset.name,
        url: asset.browser_download_url,
        size: asset.size,
        sha256,
        hashSource,
        ...(scan ? { scan } : {}),
      });
    }
  }

  const lock = Lock.parse({
    kind: entry.kind,
    slug: entry.slug,
    repo: repo.full_name,
    repoUrl: repo.html_url,
    license: licenseLabel(repo.license),
    stars: repo.stargazers_count,
    checkedAt: new Date().toISOString(),
    release: {
      tag: release.tag_name,
      name: release.name,
      publishedAt: release.published_at,
      url: release.html_url,
      prerelease: release.prerelease,
    },
    builds,
  });
  return { lock, unmatchedRules };
}

/** True when `next` differs from `prev` in anything but checkedAt and stars. */
function materiallyChanged(prev: Lock | null, next: Lock): boolean {
  if (!prev) return true;
  const normalised = { ...next, checkedAt: prev.checkedAt, stars: prev.stars };
  return JSON.stringify(normalised) !== JSON.stringify(prev);
}

function lockPath(kind: EntryKind, slug: string): string {
  return path.join(LOCK_DIR, `${kind}s`, `${slug}.json`);
}

async function readLock(kind: EntryKind, slug: string): Promise<Lock | null> {
  try {
    const raw = await readFile(lockPath(kind, slug), "utf8");
    return Lock.parse(JSON.parse(raw));
  } catch {
    return null;
  }
}

async function main() {
  let failures = 0;
  const releaseChanges: {
    kind: EntryKind;
    slug: string;
    from: string | null;
    to: string;
  }[] = [];

  for (const source of SOURCES) {
    await mkdir(path.join(LOCK_DIR, `${source.kind}s`), { recursive: true });
    let files: string[];
    try {
      files = (await readdir(source.dir))
        .filter((f) => f.endsWith(".json"))
        .sort();
    } catch {
      continue; // no entries of this kind yet
    }

    for (const file of files) {
      const raw = JSON.parse(await readFile(path.join(source.dir, file), "utf8"));
      let entry: Entry;
      try {
        entry = source.parse(raw);
      } catch (err) {
        failures++;
        console.error(`x ${file}: invalid entry\n${(err as Error).message}`);
        continue;
      }
      if (entry.slug !== path.basename(file, ".json")) {
        failures++;
        console.error(
          `x ${file}: slug "${entry.slug}" does not match file name`,
        );
        continue;
      }
      if (only && !entry.slug.startsWith(only)) continue;

      console.log(`> ${entry.title} (${entry.repo})`);
      try {
        const existing = await readLock(entry.kind, entry.slug);
        const { lock, unmatchedRules } = await verifyEntry(entry, existing);
        if (materiallyChanged(existing, lock)) {
          await writeFile(
            lockPath(entry.kind, entry.slug),
            JSON.stringify(lock, null, 2) + "\n",
          );
        }
        if (existing?.release.tag !== lock.release.tag) {
          releaseChanges.push({
            kind: entry.kind,
            slug: entry.slug,
            from: existing?.release.tag ?? null,
            to: lock.release.tag,
          });
        }
        const verified = lock.builds.filter((b) => b.sha256).length;
        console.log(
          `  ${lock.release.tag}: ${lock.builds.length} builds, ${verified} with SHA-256`,
        );
        if (lock.builds.length === 0) failures++;
        if (unmatchedRules > 0) {
          failures++;
          console.error(
            `x ${entry.slug}: ${unmatchedRules} asset rule(s) matched nothing in ${lock.release.tag}`,
          );
        }
      } catch (err) {
        failures++;
        console.error(`x ${entry.slug}: ${(err as Error).message}`);
      }
    }
  }

  if (failures > 0) {
    console.error(`\n${failures} problem(s)`);
    process.exit(1);
  }
  console.log("\nlockfile up to date");
  if (releaseChanges.length > 0) {
    console.log(`release-changes: ${JSON.stringify(releaseChanges)}`);
  }
}

main();
