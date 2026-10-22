import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  Game,
  Lock,
  type Build,
  type Game as GameT,
  type Lock as LockT,
  type Platform,
} from "../../catalog/schema";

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

const ROOT = process.cwd();
const GAMES_DIR = path.join(ROOT, "catalog", "games");
const LOCK_DIR = path.join(ROOT, "catalog", "lock");

let cached: CatalogEntry[] | null = null;

function load(): CatalogEntry[] {
  const files = readdirSync(GAMES_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort();

  const entries = files.map((file): CatalogEntry => {
    const game = Game.parse(
      JSON.parse(readFileSync(path.join(GAMES_DIR, file), "utf8")),
    );
    const lockPath = path.join(LOCK_DIR, `${game.slug}.json`);
    const lock = existsSync(lockPath)
      ? Lock.parse(JSON.parse(readFileSync(lockPath, "utf8")))
      : null;
    return { game, lock };
  });

  return entries.sort((a, b) => a.game.title.localeCompare(b.game.title));
}

export function getCatalog(): CatalogEntry[] {
  if (cached && process.env.NODE_ENV === "production") return cached;
  cached = load();
  return cached;
}

export function getEntry(slug: string): CatalogEntry | undefined {
  return getCatalog().find((e) => e.game.slug === slug);
}

export function getSlugs(): string[] {
  return getCatalog().map((e) => e.game.slug);
}

/** Builds whose SHA-256 is pinned in the lockfile. */
export function verifiedBuilds(lock: LockT | null): Build[] {
  return lock?.builds.filter((b) => b.sha256 !== null) ?? [];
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
  for (const { game, lock } of getCatalog()) {
    if (!lock) continue;
    for (const b of lock.builds) {
      if (!b.sha256) continue;
      out.push({
        sha256: b.sha256,
        slug: game.slug,
        title: game.title,
        project: game.project.name,
        tag: lock.release.tag,
        assetName: b.assetName,
        platform: b.platform,
        label: b.label,
        size: b.size,
      });
    }
  }
  return out;
}

export type CatalogStats = {
  games: number;
  projects: number;
  verifiedBuilds: number;
  totalBuilds: number;
};

export function getStats(): CatalogStats {
  const entries = getCatalog();
  const projects = new Set(entries.map((e) => e.game.project.repo));
  let verified = 0;
  let total = 0;
  for (const e of entries) {
    total += e.lock?.builds.length ?? 0;
    verified += verifiedBuilds(e.lock).length;
  }
  return {
    games: entries.length,
    projects: projects.size,
    verifiedBuilds: verified,
    totalBuilds: total,
  };
}
