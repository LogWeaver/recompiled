import { z } from "zod";

/**
 * Catalog schema.
 *
 * `catalog/games/*.json` are hand-maintained descriptions of each port:
 * what the game is, which upstream project produces it, which game data the
 * player must already own, and how to recognise upstream release assets.
 *
 * `catalog/lock/*.json` are machine-written by `scripts/verify-releases.ts`:
 * the pinned upstream release and the SHA-256 of every build we advertise.
 * The site only ever serves hashes from the lockfile.
 */

export const Platform = z.enum(["windows", "macos", "linux"]);
export type Platform = z.infer<typeof Platform>;

export const Arch = z.enum(["x64", "arm64", "x86", "universal"]);
export type Arch = z.infer<typeof Arch>;

export const OriginPlatform = z.enum([
  "n64",
  "ps1",
  "ps2",
  "xbox360",
  "pc",
  "genesis",
  "gba",
]);
export type OriginPlatform = z.infer<typeof OriginPlatform>;

export const ProjectKind = z.enum([
  "decompilation",
  "static-recompilation",
  "reimplementation",
  /** A community client or launcher that runs the player's own retail copy. */
  "launcher",
]);
export type ProjectKind = z.infer<typeof ProjectKind>;

export const Maturity = z.enum(["stable", "beta", "in-development"]);
export type Maturity = z.infer<typeof Maturity>;

/**
 * crc32 is here because UPS and BPS patches carry the CRC32 of the file they
 * expect, so a patch author's own release artifact documents its base.
 */
export const HashAlgorithm = z.enum(["sha1", "sha256", "md5", "crc32"]);
export type HashAlgorithm = z.infer<typeof HashAlgorithm>;

const hex = z.string().regex(/^[0-9a-f]+$/, "hash must be lowercase hex");
const crc32Hex = z.string().regex(/^[0-9a-f]{8}$/, "expected 8 hex digits");

/** A known-good fingerprint of a file the player must supply. */
export const Fingerprint = z.object({
  label: z.string().min(1),
  algorithm: HashAlgorithm,
  value: hex,
});
export type Fingerprint = z.infer<typeof Fingerprint>;

/** Something the player must already own for this port to work. */
export const RequiredFile = z.object({
  label: z.string().min(1),
  description: z.string().min(1),
  /** Empty when upstream does not publish fingerprints. */
  fingerprints: z.array(Fingerprint).default([]),
  /** Where the fingerprints were taken from, so they can be re-checked. */
  fingerprintSource: z.string().url().optional(),
  /** Anything the player should know when checking by hand. */
  note: z.string().optional(),
});
export type RequiredFile = z.infer<typeof RequiredFile>;

/** How to recognise a release asset for a platform. */
export const AssetRule = z.object({
  platform: Platform,
  arch: Arch.optional(),
  /** JavaScript regular expression tested against the asset file name. */
  pattern: z.string().min(1),
  /** Shown to players, e.g. "Windows (x64)" or "Linux AppImage". */
  label: z.string().optional(),
});
export type AssetRule = z.infer<typeof AssetRule>;

export const ReleaseChannel = z.discriminatedUnion("channel", [
  /** The newest non-prerelease release. */
  z.object({ channel: z.literal("latest") }),
  /** The newest release including prereleases. */
  z.object({ channel: z.literal("prerelease") }),
  /** A fixed tag, for projects that publish rolling builds under one tag. */
  z.object({ channel: z.literal("tag"), tag: z.string().min(1) }),
  /**
   * The newest release (prereleases included, drafts excluded) whose tag
   * matches a JavaScript regular expression. For repositories that publish
   * more than one thing, such as this one's `launcher-v*` releases.
   */
  z.object({ channel: z.literal("tag-pattern"), pattern: z.string().min(1) }),
]);
export type ReleaseChannel = z.infer<typeof ReleaseChannel>;

export const AttestationKind = z.enum([
  /** A SHA256SUMS-style file listing the digest of each release asset. */
  "sha256sums",
  /** A minisign signature per asset (also what the Tauri updater emits). */
  "minisign",
  /** A detached OpenPGP signature per asset. Not verifiable yet. */
  "gpg",
]);
export type AttestationKind = z.infer<typeof AttestationKind>;

/**
 * How the upstream project vouches for its own release assets, beyond the
 * digest GitHub computes. Declared by hand on the project; the verifier
 * fetches the named file from the pinned release and checks every build
 * against it. A mismatch fails the refresh. For signed kinds the key is
 * pinned here: a release signed by any other key fails until a human has
 * checked the new key out of band and updated this entry.
 */
export const Attestation = z.object({
  kind: AttestationKind,
  /**
   * JavaScript regular expression tested against release asset names. For
   * "sha256sums" it must match the sums file. For "minisign" and "gpg" it
   * must match each per-asset signature file, named `<asset>.minisig`,
   * `<asset>.sig` or `<asset>.asc`.
   */
  assetPattern: z.string().min(1),
  /**
   * The pinned signing key. minisign: the public key line (base64, 56
   * characters), the full key file, or the base64-wrapped key file Tauri
   * stores in tauri.conf.json. gpg: the ASCII-armoured public key. Unused
   * for "sha256sums".
   */
  publicKey: z.string().min(1).optional(),
});
export type Attestation = z.infer<typeof Attestation>;

/**
 * One question and its answer, shown on the entry's page and emitted as
 * FAQPage JSON-LD. Three questions are generated for every entry (safe,
 * legal, needs the original game); these are the per-entry additions.
 */
export const FaqItem = z.object({
  q: z.string().min(1),
  /** One short paragraph; the first sentence should answer the question. */
  a: z.string().min(1),
});
export type FaqItem = z.infer<typeof FaqItem>;

export const Project = z.object({
  name: z.string().min(1),
  /** "owner/name" on GitHub. Renames are followed and recorded in the lock. */
  repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/, "expected owner/name"),
  homepage: z.string().url().optional(),
  /** SPDX id or a short description such as "Sustainable Use License". */
  license: z.string().optional(),
  kind: ProjectKind,
  maturity: Maturity,
  /**
   * "open": source is public and can be reviewed. "closed": only binaries are
   * published; the hash pin still applies but the site shows an Unaudited
   * badge because nobody outside the project can read what the binary does.
   */
  sourceAccess: z.enum(["open", "closed"]).default("open"),
  attestation: Attestation.optional(),
});
export type Project = z.infer<typeof Project>;

export const Game = z.object({
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  title: z.string().min(1),
  originalPlatform: OriginPlatform,
  originalYear: z.number().int().min(1970).max(2100),
  originalDeveloper: z.string().min(1),
  project: Project,
  /** One sentence shown on cards. */
  tagline: z.string().min(1),
  /** A few short paragraphs. */
  description: z.array(z.string().min(1)).min(1),
  highlights: z.array(z.string().min(1)).default([]),
  requirements: z.array(RequiredFile).min(1),
  /** Plain-language steps from "downloaded the archive" to "playing". */
  setup: z.array(z.string().min(1)).min(1),
  assets: z.array(AssetRule).min(1),
  release: ReleaseChannel.default({ channel: "latest" }),
  tags: z.array(z.string().min(1)).default([]),
  /** Questions specific to this port, appended after the generated three. */
  faq: z.array(FaqItem).default([]),
});
export type Game = z.infer<typeof Game>;

/**
 * An emulator: open-source software that runs a whole system's library from
 * the player's own dumps. Listed under the same rule as ports: no game
 * content, no copyrighted firmware or keys, pinned to upstream releases.
 */
export const Emulator = z.object({
  slug: Game.shape.slug,
  name: z.string().min(1),
  /** Systems it runs, as shown to players, e.g. "Game Boy Advance". */
  systems: z.array(z.string().min(1)).min(1),
  project: Project.pick({
    repo: true,
    homepage: true,
    license: true,
    attestation: true,
  }),
  tagline: z.string().min(1),
  description: z.array(z.string().min(1)).min(1),
  highlights: z.array(z.string().min(1)).default([]),
  /** Dumps, firmware or keys the player must supply themselves. */
  requirements: z.array(RequiredFile).default([]),
  setup: z.array(z.string().min(1)).min(1),
  assets: z.array(AssetRule).min(1),
  release: ReleaseChannel.default({ channel: "latest" }),
  tags: z.array(z.string().min(1)).default([]),
  /** Questions specific to this emulator, appended after the generated three. */
  faq: z.array(FaqItem).default([]),
});
export type Emulator = z.infer<typeof Emulator>;

/**
 * A tool: software published by this project itself, pinned exactly like a
 * port so the site can offer it with a hash and "Verify a download" can
 * recognise it. Today that is the desktop launcher (`catalog/tools`).
 */
export const Tool = z.object({
  slug: Game.shape.slug,
  name: z.string().min(1),
  project: Project.pick({ repo: true, homepage: true, license: true }),
  tagline: z.string().min(1),
  description: z.array(z.string().min(1)).min(1),
  assets: z.array(AssetRule).min(1),
  release: ReleaseChannel.default({ channel: "latest" }),
  tags: z.array(z.string().min(1)).default([]),
});
export type Tool = z.infer<typeof Tool>;

/**
 * Patches: ROM hacks and fan translations.
 *
 * A patch entry never points at game data. It names the base game the player
 * must already own, with that file's fingerprints taken from the patch
 * author's own documentation, and it names the patch artifact in the
 * author's GitHub release. The site fetches that artifact, checks it against
 * the pinned SHA-256, and applies it in the player's browser. No pre-patched
 * file is ever produced or stored on our side.
 *
 * Only GitHub release assets are pinnable, so there is no URL field anywhere
 * in this schema: `project.repo` plus `release` plus an asset rule is the
 * whole address.
 */
export const PatchFormat = z.enum(["ips", "ups", "bps", "xdelta"]);
export type PatchFormat = z.infer<typeof PatchFormat>;

export const PatchCategory = z.enum(["hack", "translation"]);
export type PatchCategory = z.infer<typeof PatchCategory>;

/** The game the patch is applied to. The player supplies it. */
export const BaseGame = z.object({
  title: z.string().min(1),
  /** As shown to players, e.g. "Game Boy Color". */
  system: z.string().min(1),
  /** File extension of the ROM and of the patched output, e.g. "gbc". */
  extension: z.string().regex(/^[a-z0-9]+$/),
  description: z.string().min(1),
  /**
   * Fingerprints of the accepted base revisions. Several entries may share a
   * label (one per algorithm); a patch asset rule refers to the label.
   */
  fingerprints: z.array(Fingerprint).min(1),
  /** Where the fingerprints were taken from, so they can be re-checked. */
  fingerprintSource: z.string().url(),
  note: z.string().optional(),
});
export type BaseGame = z.infer<typeof BaseGame>;

/** How to recognise the patch inside a release. */
export const PatchAssetRule = z.object({
  /** JavaScript regular expression tested against the release asset name. */
  pattern: z.string().min(1),
  /**
   * When the asset is a zip archive, a regular expression tested against the
   * paths inside it; exactly one path must match. The archive is unpacked in
   * the browser.
   */
  archiveEntry: z.string().min(1).optional(),
  /**
   * Label of the base fingerprint(s) this patch applies to. Omitted when the
   * patch applies to every listed revision.
   */
  base: z.string().min(1).optional(),
  label: z.string().optional(),
});
export type PatchAssetRule = z.infer<typeof PatchAssetRule>;

export const Patch = z.object({
  slug: Game.shape.slug,
  title: z.string().min(1),
  category: PatchCategory,
  baseGame: BaseGame,
  project: z.object({
    repo: Project.shape.repo,
    homepage: z.string().url().optional(),
    license: z.string().optional(),
    /** The author or team, as credited by the project. */
    author: z.string().min(1),
  }),
  format: PatchFormat,
  tagline: z.string().min(1),
  description: z.array(z.string().min(1)).min(1),
  highlights: z.array(z.string().min(1)).default([]),
  release: ReleaseChannel.default({ channel: "latest" }),
  assets: z.array(PatchAssetRule).min(1),
  tags: z.array(z.string().min(1)).default([]),
});
export type Patch = z.infer<typeof Patch>;

export const EntryKind = z.enum(["game", "emulator", "patch", "tool"]);
export type EntryKind = z.infer<typeof EntryKind>;

export const HashSource = z.enum([
  /** GitHub published the digest alongside the asset. */
  "github-digest",
  /** We downloaded the asset and hashed it ourselves. */
  "downloaded",
  /** No digest available and download was skipped. Not shown as verified. */
  "unavailable",
]);
export type HashSource = z.infer<typeof HashSource>;

export const ScanVerdict = z.enum([
  "clean",
  "suspicious",
  "malicious",
  "pending",
]);
export type ScanVerdict = z.infer<typeof ScanVerdict>;

/**
 * Malware-scan result for a build's asset, written by
 * `scripts/scan-releases.ts`. It describes the exact bytes behind `sha256`:
 * verify-releases carries it forward while the pinned hash is unchanged and
 * drops it when the hash changes, so a re-uploaded asset is scanned again.
 *
 * The site's quarantine rule (`src/lib/release-state.ts`) reads `verdict`,
 * `detections` and `scannedAt`.
 */
export const Scan = z.object({
  provider: z.literal("virustotal"),
  /** The analysis we submitted, or null when the file was only looked up. */
  analysisId: z.string().nullable(),
  verdict: ScanVerdict,
  /** Engines reporting malicious or suspicious at the last check. */
  detections: z.number().int().nonnegative(),
  /** Engines that returned any result. 0 until VirusTotal has analysed the file. */
  engines: z.number().int().nonnegative(),
  /**
   * When the current verdict was reached. A re-check that leaves the verdict
   * unchanged keeps it, so the quarantine window for a pending build does
   * not restart every day.
   */
  scannedAt: z.string().datetime(),
  reportUrl: z.string().url(),
  /** Why a verdict is still pending, or anything a reviewer should know. */
  note: z.string().optional(),
});
export type Scan = z.infer<typeof Scan>;

export const Build = z.object({
  platform: Platform,
  arch: Arch.optional(),
  label: z.string().optional(),
  assetName: z.string().min(1),
  url: z.string().url(),
  size: z.number().int().nonnegative(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/).nullable(),
  hashSource: HashSource,
  /**
   * Set when the pinned SHA-256 was also checked against the upstream
   * project's own sums file or signature (see `Attestation`). Absent when the
   * project declares none, or the check could not run for this asset.
   */
  attested: z
    .object({
      kind: AttestationKind,
      verifiedAt: z.string().datetime(),
      /** The signing key id (minisign) or fingerprint (gpg) that verified. */
      keyId: z.string().optional(),
    })
    .optional(),
  /**
   * A copy of this exact file (same SHA-256) in Recompiled's own object
   * storage, written by scripts/mirror-releases.ts after the hash was
   * reviewed and merged. Upstream stays the primary link; this one survives
   * a deleted release or a GitHub outage.
   */
  mirrorUrl: z.string().url().optional(),
  /** Absent on builds pinned before scanning went live, or never hashed. */
  scan: Scan.optional(),
});
export type Build = z.infer<typeof Build>;

/** The upstream GitHub release a lockfile is pinned to. */
export const Release = z.object({
  tag: z.string().min(1),
  name: z.string().nullable(),
  publishedAt: z.string().datetime().nullable(),
  url: z.string().url(),
  prerelease: z.boolean(),
});
export type Release = z.infer<typeof Release>;

/**
 * A release this entry was previously pinned to, kept so its hashes stay
 * verifiable after upstream moves on. Written by verify-releases.ts when the
 * pinned tag changes; the snapshot is the lockfile's release and builds as
 * they were at that moment.
 */
export const ReleaseSnapshot = z.object({
  release: Release,
  builds: z.array(Build),
  /** When the snapshot was last verified as the current release. */
  checkedAt: z.string().datetime(),
});
export type ReleaseSnapshot = z.infer<typeof ReleaseSnapshot>;

/** How many previous releases a lockfile keeps. */
export const HISTORY_LIMIT = 20;

const LockBase = z.object({
  slug: Game.shape.slug,
  /** Resolved "owner/name" after following GitHub renames. */
  repo: Project.shape.repo,
  repoUrl: z.string().url(),
  /** The license GitHub detects on the upstream repo, if any. */
  license: z.string().nullable(),
  stars: z.number().int().nonnegative(),
  checkedAt: z.string().datetime(),
  release: Release,
});

export const Lock = LockBase.extend({
  kind: z.enum(["game", "emulator"]),
  builds: z.array(Build),
  /**
   * Previously pinned releases, newest first, at most HISTORY_LIMIT. Empty
   * for lockfiles written before history existed; nothing is back-filled.
   */
  history: z.array(ReleaseSnapshot).default([]),
});
export type Lock = z.infer<typeof Lock>;

/** What a UPS or BPS patch says about the file it expects or produces. */
export const PatchSide = z.object({
  size: z.number().int().nonnegative(),
  crc32: crc32Hex,
});
export type PatchSide = z.infer<typeof PatchSide>;

/** One pinned patch file in a release. */
export const PatchArtifact = z.object({
  label: z.string().optional(),
  base: z.string().optional(),
  assetName: z.string().min(1),
  url: z.string().url(),
  size: z.number().int().nonnegative(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/).nullable(),
  hashSource: HashSource,
  /** Set when the asset is a zip: the patch file inside it. */
  archiveEntry: z
    .object({ name: z.string().min(1), size: z.number().int().nonnegative() })
    .optional(),
  /**
   * Read from the patch itself when it was downloaded. `format` is null when
   * the verifier skipped downloads; `source`/`target` are null for formats
   * without checksums (IPS).
   */
  format: PatchFormat.nullable(),
  source: PatchSide.nullable(),
  target: PatchSide.nullable(),
});
export type PatchArtifact = z.infer<typeof PatchArtifact>;

export const PatchLock = LockBase.extend({
  kind: z.literal("patch"),
  patches: z.array(PatchArtifact),
});
export type PatchLock = z.infer<typeof PatchLock>;
