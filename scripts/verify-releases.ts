/**
 * Refreshes catalog/lock from upstream GitHub releases.
 *
 *   npm run verify-releases                     # every game, emulator and patch
 *   npm run verify-releases -- --only ship      # slugs starting with "ship"
 *   npm run verify-releases -- --no-download    # never download assets
 *
 * For every entry (catalog/games, catalog/emulators and catalog/patches):
 * resolve the repo (following renames), fetch the release the entry's channel
 * points at, match assets against the entry's asset rules, and record each
 * asset's SHA-256. GitHub publishes a digest for most assets; when it does
 * not, the asset is downloaded and hashed here unless --no-download.
 *
 * Patch assets are also opened: the patch (or the one file inside a zip the
 * rule names) is parsed, its format checked against the entry, and the
 * source and target checksums it carries are recorded, so the site can show
 * what a patch expects and produces without ever touching a ROM.
 *
 * Lockfiles are written to catalog/lock/<kind>s/<slug>.json. A build's `scan`
 * (from scripts/scan-releases.ts) is carried over whenever the SHA-256 is
 * unchanged; run scan-releases after this to scan anything new.
 *
 * Set GITHUB_TOKEN to raise the API rate limit. Unauthenticated is fine for a
 * catalog this size.
 *
 * A lockfile is only rewritten when something other than checkedAt or the
 * star count changed, so a quiet upstream leaves the working tree clean.
 * When the pinned tag changes, the previous release and its builds are
 * pushed onto the lockfile's `history` (newest first, capped at
 * HISTORY_LIMIT) so old hashes stay verifiable on the site's release pages.
 * When a pinned release tag changes (or an entry is new), the last line of
 * output is a single machine-readable summary:
 *
 *   release-changes: [{"kind":"game","slug":"...","from":"1.0.0","to":"1.1.0"}]
 *
 * "from" is null for an entry that had no lockfile yet.
 *
 * When an entry declares `project.attestation`, the sums file or per-asset
 * signatures are fetched from the same release and every build is checked
 * against them (see scripts/attestation.ts). A build that upstream
 * contradicts, or a signature from a key other than the pinned one, fails
 * the entry: its lockfile is left untouched and the script exits non-zero.
 * minisign needs the file itself, so under --no-download a build keeps its
 * previous `attested` result while its hash is unchanged.
 */
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  Emulator,
  Game,
  HISTORY_LIMIT,
  Lock,
  Tool,
  Patch,
  PatchLock,
  type AssetRule,
  type Attestation,
  type Build,
  type EntryKind,
  type PatchArtifact,
  type PatchAssetRule,
  type PatchFormat,
  type ReleaseChannel,
  type ReleaseSnapshot,
} from "../catalog/schema";
import {
  decideGpg,
  decideMinisign,
  decideSha256Sums,
  isFatal,
  parseMinisignPublicKey,
  parseMinisignSignature,
  parseSha256Sums,
  signatureNamesFor,
  type AttestationOutcome,
} from "./attestation";
import { inspectPatch } from "../src/lib/patch";
import { findZipEntry, listZip, readZipEntry } from "../src/lib/zip";

const ROOT = path.resolve(import.meta.dirname, "..");
const LOCK_DIR = path.join(ROOT, "catalog", "lock");

/** Sums and signature files are tiny; anything bigger is not one. */
const MAX_ATTESTATION_BYTES = 1 << 20;
/** Legacy (non-prehashed) minisign signatures need the whole file in memory. */
const MAX_IN_MEMORY_ASSET = 256 << 20;

/** Lockfile directory per entry kind. */
const LOCK_SUBDIR: Record<EntryKind, string> = {
  game: "games",
  emulator: "emulators",
  patch: "patches",
  tool: "tools",
};

type EntryBase = {
  slug: string;
  title: string;
  repo: string;
  release: ReleaseChannel;
  /** How the project vouches for its own assets, if it does. */
  attestation?: Attestation;
};

/** The fields the verifier needs from each kind of entry. */
type Entry =
  | (EntryBase & { kind: "game" | "emulator" | "tool"; assets: AssetRule[] })
  | (EntryBase & { kind: "patch"; format: PatchFormat; assets: PatchAssetRule[] });

type AnyLock = Lock | PatchLock;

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
        attestation: g.project.attestation,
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
        attestation: e.project.attestation,
      };
    },
  },
  {
    kind: "tool",
    dir: path.join(ROOT, "catalog", "tools"),
    parse: (raw) => {
      const t = Tool.parse(raw);
      return {
        kind: "tool",
        slug: t.slug,
        title: t.name,
        repo: t.project.repo,
        release: t.release,
        assets: t.assets,
      };
    },
  },
  {
    kind: "patch",
    dir: path.join(ROOT, "catalog", "patches"),
    parse: (raw) => {
      const p = Patch.parse(raw);
      return {
        kind: "patch",
        slug: p.slug,
        title: p.title,
        repo: p.project.repo,
        release: p.release,
        format: p.format,
        assets: p.assets,
      };
    },
  },
];

const args = process.argv.slice(2);
const onlyIdx = args.indexOf("--only");
const only = onlyIdx >= 0 ? args[onlyIdx + 1] : undefined;
const download = !args.includes("--no-download");
/** One timestamp per run, for checkedAt and verifiedAt. */
const now = new Date().toISOString();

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
  draft: boolean;
  assets: AssetResponse[];
};

/**
 * A `tag-pattern` entry whose repository has no matching release yet. That
 * is the normal state before a project's first release, so it is reported
 * and skipped rather than failing the run.
 */
class NoMatchingRelease extends Error {}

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
    case "tag-pattern": {
      // Newest first; drafts are only visible with a token and never count.
      const re = new RegExp(release.pattern);
      const list = await gh<ReleaseResponse[]>(
        `repos/${repo}/releases?per_page=30`,
      );
      const match = list.find((r) => !r.draft && re.test(r.tag_name));
      if (!match) {
        throw new NoMatchingRelease(
          `no release of ${repo} has a tag matching /${release.pattern}/ yet`,
        );
      }
      return match;
    }
  }
}

async function openDownload(url: string) {
  const res = await fetch(url, {
    headers: { "User-Agent": headers["User-Agent"] },
  });
  if (!res.ok || !res.body) {
    throw new Error(`download ${res.status} for ${url}`);
  }
  return res.body.getReader();
}

function checkSize(seen: number, expected: number, url: string) {
  if (seen !== expected) {
    throw new Error(`size mismatch for ${url}: got ${seen}, expected ${expected}`);
  }
}

type Downloaded = {
  sha256: string;
  blake2b512: Buffer;
  /** Only when asked for; legacy minisign signatures sign the whole file. */
  body?: Buffer;
};

/**
 * Streams an asset once, hashing it with SHA-256 (the pin) and BLAKE2b-512
 * (what prehashed minisign signatures cover) in the same pass. The bytes are
 * kept only when asked for.
 */
async function downloadAsset(
  url: string,
  expectedSize: number,
  keepBody = false,
): Promise<Downloaded> {
  if (keepBody && expectedSize > MAX_IN_MEMORY_ASSET) {
    throw new Error(
      `${url} is too large (${fmtSize(expectedSize)}) to verify a legacy minisign signature in memory`,
    );
  }
  const reader = await openDownload(url);
  const sha = createHash("sha256");
  const blake = createHash("blake2b512");
  const chunks: Uint8Array[] = [];
  let seen = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    sha.update(value);
    blake.update(value);
    if (keepBody) chunks.push(value);
    seen += value.byteLength;
  }
  checkSize(seen, expectedSize, url);
  return {
    sha256: sha.digest("hex"),
    blake2b512: blake.digest(),
    body: keepBody ? Buffer.concat(chunks) : undefined,
  };
}

/** Fetches a sums or signature file; these are text and tiny. */
async function fetchAttestationText(asset: AssetResponse): Promise<string> {
  if (asset.size > MAX_ATTESTATION_BYTES) {
    throw new Error(
      `${asset.name} is ${fmtSize(asset.size)}; a sums or signature file should be tiny`,
    );
  }
  const res = await fetch(asset.browser_download_url, {
    headers: { "User-Agent": headers["User-Agent"] },
  });
  if (!res.ok) {
    throw new Error(`download ${res.status} for ${asset.browser_download_url}`);
  }
  return res.text();
}

/** The attestation inputs an entry shares across its builds. */
type AttestationContext = {
  declared: Attestation;
  /** Release assets matching the declared pattern. */
  assets: AssetResponse[];
  /** Parsed sums, for "sha256sums". */
  sums?: Map<string, string>;
  /** The pinned minisign key id, so a prior result from another key is dropped. */
  pinnedKeyId?: string;
};

async function loadAttestation(
  declared: Attestation,
  release: ReleaseResponse,
): Promise<AttestationContext> {
  const re = new RegExp(declared.assetPattern);
  const assets = release.assets.filter((a) => re.test(a.name));
  if (assets.length === 0) {
    throw new Error(
      `attestation pattern /${declared.assetPattern}/ matched no asset in ${release.tag_name}`,
    );
  }
  const ctx: AttestationContext = { declared, assets };
  if (declared.kind === "sha256sums") {
    ctx.sums = new Map();
    for (const asset of assets) {
      for (const [name, hash] of parseSha256Sums(
        await fetchAttestationText(asset),
      )) {
        ctx.sums.set(name, hash);
      }
    }
    if (ctx.sums.size === 0) {
      throw new Error(
        `${assets.map((a) => a.name).join(", ")} contains no SHA-256 lines`,
      );
    }
  } else if (declared.kind === "minisign" && declared.publicKey) {
    ctx.pinnedKeyId = parseMinisignPublicKey(declared.publicKey).keyId;
  }
  return ctx;
}

/** A prior result is reusable only for the same kind under the same key. */
function reusableAttested(
  prior: Build["attested"] | undefined,
  ctx: AttestationContext,
): Build["attested"] | undefined {
  if (!prior || prior.kind !== ctx.declared.kind) return undefined;
  if (ctx.pinnedKeyId && prior.keyId !== ctx.pinnedKeyId) return undefined;
  return prior;
}

/** Downloads a small asset (a patch) whole, returning bytes and hash. */
async function downloadBytes(
  url: string,
  expectedSize: number,
): Promise<{ bytes: Uint8Array; sha256: string }> {
  const reader = await openDownload(url);
  const chunks: Uint8Array[] = [];
  let seen = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    seen += value.byteLength;
    if (seen > expectedSize) break;
  }
  checkSize(seen, expectedSize, url);
  const bytes = new Uint8Array(seen);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.byteLength;
  }
  return { bytes, sha256: createHash("sha256").update(bytes).digest("hex") };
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

type VerifyResult = { lock: AnyLock; unmatchedRules: number; pinned: number };

/**
 * The history for a lock pinned to `nextTag`, given the lock it replaces.
 * Unchanged while the tag is the same. When it changes, the previous release
 * becomes the newest snapshot; any older snapshot of that same tag, or of the
 * tag now current, is dropped so a tag appears once across current + history.
 */
function nextHistory(
  existing: Lock | null,
  nextTag: string,
): ReleaseSnapshot[] {
  if (!existing) return [];
  if (existing.release.tag === nextTag) return existing.history;
  const previous: ReleaseSnapshot = {
    release: existing.release,
    builds: existing.builds,
    checkedAt: existing.checkedAt,
  };
  const kept = existing.history.filter(
    (h) => h.release.tag !== previous.release.tag && h.release.tag !== nextTag,
  );
  return [previous, ...kept].slice(0, HISTORY_LIMIT);
}

function matchAssets(
  release: ReleaseResponse,
  pattern: string,
  describe: string,
): { matches: AssetResponse[]; unmatched: number } {
  const re = new RegExp(pattern);
  const matches = release.assets.filter((a) => re.test(a.name));
  if (matches.length === 0) {
    console.warn(`  warn: no asset matched /${pattern}/ for ${describe}`);
  }
  return { matches, unmatched: matches.length === 0 ? 1 : 0 };
}

async function verifyBuilds(
  entry: Extract<Entry, { kind: "game" | "emulator" | "tool" }>,
  release: ReleaseResponse,
  existing: Lock | null,
): Promise<{ builds: Build[]; unmatchedRules: number }> {
  const sameRelease = existing?.release.tag === release.tag_name;
  const attestation = entry.attestation
    ? await loadAttestation(entry.attestation, release)
    : null;
  const builds: Build[] = [];
  let unmatchedRules = 0;
  for (const rule of entry.assets) {
    const { matches, unmatched } = matchAssets(release, rule.pattern, rule.platform);
    unmatchedRules += unmatched;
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

      let downloaded: Downloaded | undefined;
      if (!sha256 && download) {
        console.log(`  hashing ${asset.name} (${fmtSize(asset.size)})`);
        downloaded = await downloadAsset(asset.browser_download_url, asset.size);
        sha256 = downloaded.sha256;
        hashSource = "downloaded";
      }

      let attested: Build["attested"];
      if (attestation) {
        // A previous result carries over only for the same bytes.
        const priorAttested =
          prior && prior.sha256 === sha256
            ? reusableAttested(prior.attested, attestation)
            : undefined;
        const outcome = await attestBuild(
          attestation,
          asset,
          sha256,
          downloaded,
          priorAttested !== undefined,
        );
        if (isFatal(outcome)) throw new Error(outcome.reason);
        switch (outcome.status) {
          case "verified":
            attested = {
              kind: outcome.kind,
              verifiedAt: priorAttested?.verifiedAt ?? now,
              keyId: outcome.keyId,
            };
            break;
          case "skipped":
            attested = priorAttested;
            if (!attested) console.log(`  note: ${outcome.reason}`);
            break;
          case "missing":
            console.warn(`  warn: ${outcome.reason}`);
            break;
        }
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
        attested,
        // A mirror holds these exact bytes; keep it only while the hash holds.
        mirrorUrl:
          prior && prior.sha256 === sha256 ? prior.mirrorUrl : undefined,
        ...(scan ? { scan } : {}),
      });
    }
  }
  return { builds, unmatchedRules };
}

/**
 * Opens the pinned patch and reads what it says about its base and output.
 * The checksums come from the author's own artifact, never from a ROM.
 */
async function inspectArtifact(
  bytes: Uint8Array,
  rule: PatchAssetRule,
  expectedFormat: PatchFormat,
  assetName: string,
): Promise<Pick<PatchArtifact, "archiveEntry" | "format" | "source" | "target">> {
  let patchBytes = bytes;
  let archiveEntry: PatchArtifact["archiveEntry"];
  if (rule.archiveEntry) {
    const entry = findZipEntry(listZip(bytes), rule.archiveEntry);
    patchBytes = await readZipEntry(bytes, entry);
    archiveEntry = { name: entry.name, size: entry.size };
    console.log(`  unpacked ${entry.name} (${fmtSize(entry.size)})`);
  }
  const info = inspectPatch(patchBytes);
  if (info.format !== expectedFormat) {
    throw new Error(
      `${assetName}${archiveEntry ? " > " + archiveEntry.name : ""} is a ${info.format} patch, entry says ${expectedFormat}`,
    );
  }
  return { archiveEntry, format: info.format, source: info.source, target: info.target };
}

async function verifyPatches(
  entry: Extract<Entry, { kind: "patch" }>,
  release: ReleaseResponse,
  existing: PatchLock | null,
): Promise<{ patches: PatchArtifact[]; unmatchedRules: number }> {
  const sameRelease = existing?.release.tag === release.tag_name;
  const patches: PatchArtifact[] = [];
  // Two rules may name the same zip (one patch per base revision inside it).
  const downloads = new Map<string, Promise<{ bytes: Uint8Array; sha256: string }>>();
  let unmatchedRules = 0;
  for (const rule of entry.assets) {
    const { matches, unmatched } = matchAssets(
      release,
      rule.pattern,
      rule.label ?? rule.base ?? "patch",
    );
    unmatchedRules += unmatched;
    for (const asset of matches) {
      const digest = parseDigest(asset.digest);
      const prior = sameRelease
        ? existing?.patches.find(
            (p) =>
              p.assetName === asset.name &&
              p.size === asset.size &&
              p.sha256 !== null &&
              p.format !== null &&
              (p.archiveEntry === undefined) === (rule.archiveEntry === undefined) &&
              (digest === null || digest === p.sha256),
          )
        : undefined;

      let artifact: PatchArtifact;
      if (prior) {
        artifact = {
          ...prior,
          label: rule.label,
          base: rule.base,
          url: asset.browser_download_url,
        };
      } else if (download) {
        let pending = downloads.get(asset.browser_download_url);
        if (!pending) {
          console.log(`  downloading ${asset.name} (${fmtSize(asset.size)})`);
          pending = downloadBytes(asset.browser_download_url, asset.size);
          downloads.set(asset.browser_download_url, pending);
        }
        const { bytes, sha256 } = await pending;
        if (digest && digest !== sha256) {
          throw new Error(
            `${asset.name}: downloaded SHA-256 ${sha256} differs from GitHub's digest ${digest}`,
          );
        }
        const inspected = await inspectArtifact(bytes, rule, entry.format, asset.name);
        artifact = {
          label: rule.label,
          base: rule.base,
          assetName: asset.name,
          url: asset.browser_download_url,
          size: asset.size,
          sha256,
          hashSource: digest ? "github-digest" : "downloaded",
          ...inspected,
        };
      } else {
        artifact = {
          label: rule.label,
          base: rule.base,
          assetName: asset.name,
          url: asset.browser_download_url,
          size: asset.size,
          sha256: digest,
          hashSource: digest ? "github-digest" : "unavailable",
          format: null,
          source: null,
          target: null,
        };
      }
      patches.push(artifact);
    }
  }
  return { patches, unmatchedRules };
}

async function verifyEntry(
  entry: Entry,
  existing: AnyLock | null,
): Promise<VerifyResult> {
  const repo = await gh<RepoResponse>(`repos/${entry.repo}`);
  if (repo.full_name !== entry.repo) {
    console.log(`  note: ${entry.repo} now lives at ${repo.full_name}`);
  }
  const release = await fetchRelease(repo.full_name, entry.release);

  const base = {
    slug: entry.slug,
    repo: repo.full_name,
    repoUrl: repo.html_url,
    license: licenseLabel(repo.license),
    stars: repo.stargazers_count,
    checkedAt: now,
    release: {
      tag: release.tag_name,
      name: release.name,
      publishedAt: release.published_at,
      url: release.html_url,
      prerelease: release.prerelease,
    },
  };

  if (entry.kind === "patch") {
    const prior = existing?.kind === "patch" ? existing : null;
    const { patches, unmatchedRules } = await verifyPatches(entry, release, prior);
    const lock = PatchLock.parse({ ...base, kind: "patch", patches });
    return {
      lock,
      unmatchedRules,
      pinned: patches.filter((p) => p.sha256).length,
    };
  }

  const prior = existing && existing.kind !== "patch" ? existing : null;
  const { builds, unmatchedRules } = await verifyBuilds(entry, release, prior);
  const lock = Lock.parse({
    ...base,
    kind: entry.kind,
    builds,
    history: nextHistory(prior, release.tag_name),
  });
  return { lock, unmatchedRules, pinned: builds.filter((b) => b.sha256).length };
}

function artifactCount(lock: AnyLock): number {
  return lock.kind === "patch" ? lock.patches.length : lock.builds.length;
}

/**
 * Checks one build against the entry's attestation. Downloads the asset when
 * a signature needs the bytes and nothing from a previous run can be reused.
 */
async function attestBuild(
  ctx: AttestationContext,
  asset: AssetResponse,
  sha256: string | null,
  downloaded: Downloaded | undefined,
  havePrior: boolean,
): Promise<AttestationOutcome> {
  switch (ctx.declared.kind) {
    case "sha256sums":
      return decideSha256Sums({
        assetName: asset.name,
        sha256,
        sums: ctx.sums ?? new Map(),
      });
    case "gpg":
      return decideGpg({ assetName: asset.name });
    case "minisign": {
      const names = signatureNamesFor(asset.name);
      const sigAsset = ctx.assets.find((a) => names.includes(a.name));
      const publicKeyText = ctx.declared.publicKey;
      if (!sigAsset) {
        return decideMinisign({
          assetName: asset.name,
          signatureText: null,
          publicKeyText,
        });
      }
      const signatureText = await fetchAttestationText(sigAsset);
      if (!downloaded) {
        if (havePrior) {
          return {
            status: "skipped",
            reason: `${asset.name}: unchanged, keeping the previous minisign result`,
          };
        }
        if (!download) {
          return {
            status: "skipped",
            reason: `${asset.name}: minisign needs the file (run with downloads enabled)`,
          };
        }
      }
      // A legacy signature covers the whole file, a prehashed one its BLAKE2b.
      // Checking the key id first means a key change fails before any
      // download.
      let legacy = false;
      try {
        const parsed = parseMinisignSignature(signatureText);
        legacy = parsed.algorithm === "Ed";
        if (ctx.pinnedKeyId && parsed.keyId !== ctx.pinnedKeyId) {
          return decideMinisign({
            assetName: asset.name,
            signatureText,
            publicKeyText,
          });
        }
      } catch {
        // decideMinisign reports the parse error as a mismatch.
      }
      if (!downloaded || (legacy && !downloaded.body)) {
        console.log(
          `  downloading ${asset.name} (${fmtSize(asset.size)}) to check its signature`,
        );
        downloaded = await downloadAsset(
          asset.browser_download_url,
          asset.size,
          legacy,
        );
        if (sha256 && downloaded.sha256 !== sha256) {
          return {
            status: "mismatch",
            reason: `${asset.name}: downloaded bytes hash to ${downloaded.sha256}, not the pinned ${sha256}`,
          };
        }
      }
      return decideMinisign({
        assetName: asset.name,
        signatureText,
        publicKeyText,
        message: downloaded.body,
        blake2b512: downloaded.blake2b512,
      });
    }
  }
}

/** True when `next` differs from `prev` in anything but checkedAt and stars. */
function materiallyChanged(prev: AnyLock | null, next: AnyLock): boolean {
  if (!prev) return true;
  const normalised = { ...next, checkedAt: prev.checkedAt, stars: prev.stars };
  return JSON.stringify(normalised) !== JSON.stringify(prev);
}

function lockPath(kind: EntryKind, slug: string): string {
  return path.join(LOCK_DIR, LOCK_SUBDIR[kind], `${slug}.json`);
}

async function readLock(kind: EntryKind, slug: string): Promise<AnyLock | null> {
  try {
    const raw = JSON.parse(await readFile(lockPath(kind, slug), "utf8"));
    return kind === "patch" ? PatchLock.parse(raw) : Lock.parse(raw);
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
    await mkdir(path.join(LOCK_DIR, LOCK_SUBDIR[source.kind]), { recursive: true });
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
        const { lock, unmatchedRules, pinned } = await verifyEntry(entry, existing);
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
        const noun = entry.kind === "patch" ? "patches" : "builds";
        const attested =
          lock.kind !== "patch" && entry.attestation
            ? `, ${lock.builds.filter((b) => b.attested).length} attested by upstream ${entry.attestation.kind}`
            : "";
        console.log(
          `  ${lock.release.tag}: ${artifactCount(lock)} ${noun}, ${pinned} with SHA-256${attested}`,
        );
        if (artifactCount(lock) === 0) failures++;
        if (unmatchedRules > 0) {
          failures++;
          console.error(
            `x ${entry.slug}: ${unmatchedRules} asset rule(s) matched nothing in ${lock.release.tag}`,
          );
        }
      } catch (err) {
        if (err instanceof NoMatchingRelease) {
          console.warn(`  skip: ${err.message}`);
          continue;
        }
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
