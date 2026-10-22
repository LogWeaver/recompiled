// Mirrors catalog/schema.ts (the zod schema in the repo root) plus the
// shapes returned by the Rust commands in src-tauri/src.

export type Platform = "windows" | "macos" | "linux";
export type Arch = "x64" | "arm64" | "x86" | "universal";
export type HashAlgorithm = "sha1" | "sha256" | "md5";
export type Maturity = "stable" | "beta" | "in-development";

export interface Fingerprint {
  label: string;
  algorithm: HashAlgorithm;
  value: string;
}

export interface RequiredFile {
  label: string;
  description: string;
  fingerprints: Fingerprint[];
  fingerprintSource?: string;
  note?: string;
}

export interface AssetRule {
  platform: Platform;
  arch?: Arch;
  pattern: string;
  label?: string;
}

export interface Project {
  name: string;
  repo: string;
  homepage?: string;
  license?: string;
  kind: "decompilation" | "static-recompilation" | "reimplementation";
  maturity: Maturity;
}

export interface Game {
  slug: string;
  title: string;
  originalPlatform: string;
  originalYear: number;
  originalDeveloper: string;
  project: Project;
  tagline: string;
  description: string[];
  highlights?: string[];
  requirements: RequiredFile[];
  setup: string[];
  assets: AssetRule[];
  tags?: string[];
}

export interface Build {
  platform: Platform;
  arch?: Arch;
  label?: string;
  assetName: string;
  url: string;
  size: number;
  sha256: string | null;
  hashSource: "github-digest" | "downloaded" | "unavailable";
}

export interface Lock {
  slug: string;
  repo: string;
  repoUrl: string;
  license: string | null;
  stars: number;
  checkedAt: string;
  release: {
    tag: string;
    name: string | null;
    publishedAt: string | null;
    url: string;
    prerelease: boolean;
  };
  builds: Build[];
}

export interface CatalogEntry {
  game: Game;
  lock: Lock | null;
}

/** Where the catalog the UI is showing came from. */
export type CatalogSource = "remote" | "cached" | "bundled";

/** The envelope served by https://recompiled.gg/catalog.json. */
export interface RemoteCatalog {
  schemaVersion: number;
  /** Newest lockfile check across the catalog, ISO 8601, or null. */
  catalogUpdatedAt: string | null;
  games: CatalogEntry[];
}

export interface LoadedCatalog {
  entries: CatalogEntry[];
  source: CatalogSource;
  updatedAt: string | null;
  /** Why the live catalog could not be used, when it could not. */
  problem: string | null;
}

// --- Rust side -------------------------------------------------------------

export interface AppInfo {
  root: string;
  downloads: string;
  games: string;
  os: Platform;
  arch: Arch;
  version: string;
}

export interface DownloadResult {
  status: "ok" | "mismatch" | "cancelled";
  path: string;
  bytes: number;
  expectedSha256: string;
  actualSha256: string | null;
  reused: boolean;
}

export interface Executable {
  path: string;
  name: string;
  relative: string;
}

export interface Manifest {
  slug: string;
  tag: string;
  assetName: string;
  sha256: string;
  platform: string;
  installedAt: number;
  kind: "archive" | "file";
}

export interface InstallInfo {
  dir: string;
  manifest: Manifest;
  executables: Executable[];
  placedFiles: string[];
}

export interface FingerprintResult {
  path: string;
  size: number;
  hashes: Record<string, string>;
}

export interface Launched {
  pid: number;
  command: string;
  cwd: string;
}

export type ProgressPhase = "download" | "verify" | "extract" | "fingerprint";

export interface Progress {
  slug: string;
  phase: ProgressPhase;
  done: number;
  total: number | null;
}
