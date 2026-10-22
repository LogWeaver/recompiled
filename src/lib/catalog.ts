import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  Emulator,
  Game,
  Lock,
  type Build,
  type Emulator as EmulatorT,
  type EntryKind,
  type Game as GameT,
  type Lock as LockT,
  type Platform,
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

const ROOT = process.cwd();
const GAMES_DIR = path.join(ROOT, "catalog", "games");
const EMULATORS_DIR = path.join(ROOT, "catalog", "emulators");
const LOCK_DIR = path.join(ROOT, "catalog", "lock");

function readJsonDir(dir: string): unknown[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => JSON.parse(readFileSync(path.join(dir, f), "utf8")));
}

function readLock(kind: EntryKind, slug: string): LockT | null {
  const p = path.join(LOCK_DIR, `${kind}s`, `${slug}.json`);
  return existsSync(p) ? Lock.parse(JSON.parse(readFileSync(p, "utf8"))) : null;
}

let games: CatalogEntry[] | null = null;
let emulators: EmulatorEntry[] | null = null;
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

export function getEntry(slug: string): CatalogEntry | undefined {
  return getCatalog().find((e) => e.game.slug === slug);
}

export function getEmulator(slug: string): EmulatorEntry | undefined {
  return getEmulators().find((e) => e.emulator.slug === slug);
}

export function getSlugs(): string[] {
  return getCatalog().map((e) => e.game.slug);
}

export function getEmulatorSlugs(): string[] {
  return getEmulators().map((e) => e.emulator.slug);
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
  platform: Platform;
  label?: string;
  size: number;
};

export function getHashIndex(): HashIndexEntry[] {
  const out: HashIndexEntry[] = [];
  const push = (
    kind: EntryKind,
    slug: string,
    title: string,
    project: string,
    lock: LockT | null,
  ) => {
    if (!lock) return;
    for (const b of lock.builds) {
      // A flagged build must not be reported as "matches the catalog".
      if (!b.sha256 || isHidden(b)) continue;
      out.push({
        sha256: b.sha256,
        kind,
        slug,
        title,
        project,
        tag: lock.release.tag,
        assetName: b.assetName,
        platform: b.platform,
        label: b.label,
        size: b.size,
      });
    }
  };
  for (const { game, lock } of getCatalog()) {
    push("game", game.slug, game.title, game.project.name, lock);
  }
  for (const { emulator, lock } of getEmulators()) {
    push("emulator", emulator.slug, emulator.name, emulator.name, lock);
  }
  return out;
}

export type CatalogStats = {
  games: number;
  emulators: number;
  projects: number;
  verifiedBuilds: number;
  totalBuilds: number;
};

export function getStats(): CatalogStats {
  const g = getCatalog();
  const e = getEmulators();
  const projects = new Set([
    ...g.map((x) => x.game.project.repo),
    ...e.map((x) => x.emulator.project.repo),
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
    projects: projects.size,
    verifiedBuilds: verified,
    totalBuilds: total,
  };
}
