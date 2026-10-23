import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  Emulator,
  Game,
  Lock,
  Tool,
  Patch,
  PatchLock,
  type Build,
  type Emulator as EmulatorT,
  type EntryKind,
  type Game as GameT,
  type Lock as LockT,
  type Patch as PatchT,
  type PatchLock as PatchLockT,
  type Platform,
  type ReleaseSnapshot,
  type Tool as ToolT,
} from "../../catalog/schema";
import { isHidden } from "./release-state";

/**
 * The quarantine rule lives in ./release-state so the client-side download
 * panel can run it too; it is re-exported here as the catalog's own API.
 */
export {
  isHidden,
  isReleased,
  releaseState,
  QUARANTINE_HOURS,
  type ReleaseState,
} from "./release-state";

/**
 * Server-only catalog access. Reads are synchronous on purpose: the catalog is
 * a handful of JSON files committed to the repo, and synchronous reads let
 * every page prerender as static HTML under Cache Components without any
 * Suspense boundaries.
 */

export type CatalogEntry = {
  game: GameT;
  lock: LockT | null;
};

export type EmulatorEntry = {
  emulator: EmulatorT;
  lock: LockT | null;
};

export type ToolEntry = {
  tool: ToolT;
  lock: LockT | null;
};

export type PatchEntry = {
  patch: PatchT;
  lock: PatchLockT | null;
};

const ROOT = process.cwd();
const GAMES_DIR = path.join(ROOT, "catalog", "games");
const EMULATORS_DIR = path.join(ROOT, "catalog", "emulators");
const TOOLS_DIR = path.join(ROOT, "catalog", "tools");
const PATCHES_DIR = path.join(ROOT, "catalog", "patches");
const LOCK_DIR = path.join(ROOT, "catalog", "lock");
const LOCK_SUBDIR: Record<EntryKind, string> = {
  game: "games",
  emulator: "emulators",
  patch: "patches",
  tool: "tools",
};

function readJsonDir(dir: string): unknown[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => JSON.parse(readFileSync(path.join(dir, f), "utf8")));
}

function readLockRaw(kind: EntryKind, slug: string): unknown | null {
  const p = path.join(LOCK_DIR, LOCK_SUBDIR[kind], `${slug}.json`);
  return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null;
}

function readLock(kind: "game" | "emulator" | "tool", slug: string): LockT | null {
  const raw = readLockRaw(kind, slug);
  return raw === null ? null : Lock.parse(raw);
}

function readPatchLock(slug: string): PatchLockT | null {
  const raw = readLockRaw("patch", slug);
  return raw === null ? null : PatchLock.parse(raw);
}

let games: CatalogEntry[] | null = null;
let emulators: EmulatorEntry[] | null = null;
let tools: ToolEntry[] | null = null;
let patches: PatchEntry[] | null = null;
const memoise = process.env.NODE_ENV === "production";

export function getCatalog(): CatalogEntry[] {
  if (games && memoise) return games;
  games = readJsonDir(GAMES_DIR)
    .map((raw): CatalogEntry => {
      const game = Game.parse(raw);
      return { game, lock: readLock("game", game.slug) };
    })
    .sort((a, b) => a.game.title.localeCompare(b.game.title));
  return games;
}

export function getEmulators(): EmulatorEntry[] {
  if (emulators && memoise) return emulators;
  emulators = readJsonDir(EMULATORS_DIR)
    .map((raw): EmulatorEntry => {
      const emulator = Emulator.parse(raw);
      return { emulator, lock: readLock("emulator", emulator.slug) };
    })
    .sort((a, b) => a.emulator.name.localeCompare(b.emulator.name));
  return emulators;
}

/**
 * Tools published by this project (the desktop launcher). A tool has no page
 * of its own; the home page offers it, and its lock is missing until the
 * first release is tagged.
 */
export function getTools(): ToolEntry[] {
  if (tools && memoise) return tools;
  tools = readJsonDir(TOOLS_DIR)
    .map((raw): ToolEntry => {
      const tool = Tool.parse(raw);
      return { tool, lock: readLock("tool", tool.slug) };
    })
    .sort((a, b) => a.tool.name.localeCompare(b.tool.name));
  return tools;
}

export function getTool(slug: string): ToolEntry | undefined {
  return getTools().find((e) => e.tool.slug === slug);
}

export function getPatches(): PatchEntry[] {
  if (patches && memoise) return patches;
  patches = readJsonDir(PATCHES_DIR)
    .map((raw): PatchEntry => {
      const patch = Patch.parse(raw);
      return { patch, lock: readPatchLock(patch.slug) };
    })
    .sort((a, b) => a.patch.title.localeCompare(b.patch.title));
  return patches;
}

export function getEntry(slug: string): CatalogEntry | undefined {
  return getCatalog().find((e) => e.game.slug === slug);
}

export function getEmulator(slug: string): EmulatorEntry | undefined {
  return getEmulators().find((e) => e.emulator.slug === slug);
}

export function getPatch(slug: string): PatchEntry | undefined {
  return getPatches().find((e) => e.patch.slug === slug);
}

export function getSlugs(): string[] {
  return getCatalog().map((e) => e.game.slug);
}

export function getEmulatorSlugs(): string[] {
  return getEmulators().map((e) => e.emulator.slug);
}

export function getPatchSlugs(): string[] {
  return getPatches().map((e) => e.patch.slug);
}

/** A release the lockfile knows: the pinned one, or one it was pinned to. */
export type ReleaseRecord = ReleaseSnapshot & { current: boolean };

/**
 * Every release recorded for an entry: the pinned release first, then the
 * history newest first. A tag appears once; the pinned release wins.
 */
export function getReleases(lock: LockT | null): ReleaseRecord[] {
  if (!lock) return [];
  const seen = new Set([lock.release.tag]);
  const past: ReleaseRecord[] = [];
  for (const h of lock.history) {
    if (seen.has(h.release.tag)) continue;
    seen.add(h.release.tag);
    past.push({ ...h, current: false });
  }
  return [
    {
      release: lock.release,
      builds: lock.builds,
      checkedAt: lock.checkedAt,
      current: true,
    },
    ...past,
  ];
}

export function getRelease(
  lock: LockT | null,
  tag: string,
): ReleaseRecord | undefined {
  return getReleases(lock).find((r) => r.release.tag === tag);
}

/**
 * Builds whose SHA-256 is pinned in the lockfile and whose scan did not flag
 * them. Quarantined builds count: their hash is pinned, they are just not
 * downloadable yet.
 */
export function verifiedBuilds(lock: LockT | null): Build[] {
  return (
    lock?.builds.filter((b) => b.sha256 !== null && !isHidden(b)) ?? []
  );
}

/** Patch files whose SHA-256 is pinned in the lockfile. */
export function verifiedPatches(lock: PatchLockT | null): PatchLockT["patches"] {
  return lock?.patches.filter((p) => p.sha256 !== null) ?? [];
}

export function buildsByPlatform(
  lock: LockT | null,
): Record<Platform, Build[]> {
  const out: Record<Platform, Build[]> = { windows: [], macos: [], linux: [] };
  for (const b of lock?.builds ?? []) out[b.platform].push(b);
  return out;
}

/** Everything the browser needs to recognise a downloaded file. */
export type HashIndexEntry = {
  sha256: string;
  kind: EntryKind;
  slug: string;
  title: string;
  project: string;
  tag: string;
  assetName: string;
  /** Absent for patch files, which are not platform specific. */
  platform?: Platform;
  label?: string;
  size: number;
  /** False when the hash belongs to an earlier release kept in the lockfile's history. */
  current: boolean;
};

export function getHashIndex(): HashIndexEntry[] {
  const out: HashIndexEntry[] = [];
  const push = (
    kind: "game" | "emulator" | "tool",
    slug: string,
    title: string,
    project: string,
    lock: LockT | null,
  ) => {
    if (!lock) return;
    // The pinned release first, then every release the lockfile remembers,
    // so a file downloaded last month still verifies after an upstream update.
    for (const record of getReleases(lock)) {
      for (const b of record.builds) {
        // A flagged build must not be reported as "matches the catalog".
        if (!b.sha256 || isHidden(b)) continue;
        out.push({
          sha256: b.sha256,
          kind,
          slug,
          title,
          project,
          tag: record.release.tag,
          assetName: b.assetName,
          platform: b.platform,
          label: b.label,
          size: b.size,
          current: record.current,
        });
      }
    }
  };
  for (const { game, lock } of getCatalog()) {
    push("game", game.slug, game.title, game.project.name, lock);
  }
  for (const { emulator, lock } of getEmulators()) {
    push("emulator", emulator.slug, emulator.name, emulator.name, lock);
  }
  for (const { tool, lock } of getTools()) {
    push("tool", tool.slug, tool.name, tool.name, lock);
  }
  for (const { patch, lock } of getPatches()) {
    if (!lock) continue;
    for (const p of lock.patches) {
      if (!p.sha256) continue;
      out.push({
        sha256: p.sha256,
        kind: "patch",
        slug: patch.slug,
        title: patch.title,
        project: patch.project.author,
        tag: lock.release.tag,
        assetName: p.assetName,
        label: p.label ?? "Patch",
        size: p.size,
        current: true,
      });
    }
  }
  return out;
}

export type CatalogStats = {
  games: number;
  emulators: number;
  patches: number;
  projects: number;
  verifiedBuilds: number;
  totalBuilds: number;
  verifiedPatches: number;
};

export function getStats(): CatalogStats {
  const g = getCatalog();
  const e = getEmulators();
  const p = getPatches();
  const projects = new Set([
    ...g.map((x) => x.game.project.repo),
    ...e.map((x) => x.emulator.project.repo),
    ...p.map((x) => x.patch.project.repo),
  ]);
  let verified = 0;
  let total = 0;
  for (const x of [...g.map((x) => x.lock), ...e.map((x) => x.lock)]) {
    total += x?.builds.length ?? 0;
    verified += verifiedBuilds(x).length;
  }
  return {
    games: g.length,
    emulators: e.length,
    patches: p.length,
    projects: projects.size,
    verifiedBuilds: verified,
    totalBuilds: total,
    verifiedPatches: p.reduce((n, x) => n + verifiedPatches(x.lock).length, 0),
  };
}
