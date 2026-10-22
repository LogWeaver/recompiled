// The launcher bundles the same catalog the website is built from. Vite
// inlines every game entry and lockfile at build time, so the app works
// offline and the hashes it checks against are exactly the committed ones.
//
// On startup `loadCatalog` also asks recompiled.gg for the current catalog
// (the site's /catalog.json export of the same files), so a new upstream
// release pinned in the lockfile reaches installed launchers without a
// launcher update. The last good download is cached on disk by the Rust side;
// the bundled copy is the fallback when neither is usable.

import { cachedCatalog, fetchCatalog } from "./api";
import { errorText } from "./format";
import type {
  Arch,
  Build,
  CatalogEntry,
  Game,
  LoadedCatalog,
  Lock,
  Platform,
  RemoteCatalog,
} from "./types";

const gameFiles = import.meta.glob("../../catalog/games/*.json", {
  eager: true,
  import: "default",
}) as Record<string, Game>;

const lockFiles = import.meta.glob("../../catalog/lock/games/*.json", {
  eager: true,
  import: "default",
}) as Record<string, Lock>;

const locksBySlug = new Map<string, Lock>();
for (const lock of Object.values(lockFiles)) locksBySlug.set(lock.slug, lock);

function sorted(entries: CatalogEntry[]): CatalogEntry[] {
  return [...entries].sort((a, b) => a.game.title.localeCompare(b.game.title));
}

export const bundledCatalog: CatalogEntry[] = sorted(
  Object.values(gameFiles).map((game) => ({ game, lock: locksBySlug.get(game.slug) ?? null })),
);

/**
 * Entries from a downloaded catalog. The Rust side has already checked the
 * envelope (schema version, slugs, lock shape); this keeps an entry whose
 * lock is unusable rather than dropping the game.
 */
function entriesFrom(remote: RemoteCatalog): CatalogEntry[] {
  const out: CatalogEntry[] = [];
  for (const e of remote.games) {
    if (!e?.game || typeof e.game.slug !== "string" || typeof e.game.title !== "string") continue;
    const lock =
      e.lock && Array.isArray(e.lock.builds) && typeof e.lock.release?.tag === "string"
        ? e.lock
        : null;
    out.push({ game: e.game, lock });
  }
  return sorted(out);
}

/**
 * Where to fetch the live catalog. Unset means the Rust default
 * (https://recompiled.gg/catalog.json). A debug build also accepts a
 * loopback URL, so `VITE_CATALOG_URL=http://127.0.0.1:3000/catalog.json`
 * tests the refresh against a local `npm run dev` of the site.
 */
const CATALOG_URL: string | undefined = import.meta.env.VITE_CATALOG_URL || undefined;

export async function loadCatalog(): Promise<LoadedCatalog> {
  let problem: string;
  try {
    const remote = await fetchCatalog(CATALOG_URL);
    return {
      entries: entriesFrom(remote),
      source: "remote",
      updatedAt: remote.catalogUpdatedAt ?? null,
      problem: null,
    };
  } catch (e) {
    problem = errorText(e);
  }
  try {
    const cached = await cachedCatalog();
    if (cached) {
      return {
        entries: entriesFrom(cached),
        source: "cached",
        updatedAt: cached.catalogUpdatedAt ?? null,
        problem,
      };
    }
  } catch {
    // An unreadable cache is no worse than no cache.
  }
  return { entries: bundledCatalog, source: "bundled", updatedAt: null, problem };
}

function isArchive(name: string): boolean {
  return /\.(zip|tar\.gz|tgz|tar\.xz|txz)$/i.test(name);
}

function archScore(build: Build, arch: Arch): number {
  if (!build.arch || build.arch === "universal") return 1;
  if (build.arch === arch) return 0;
  // 64-bit Windows runs x86 builds; everything else is a poor fit.
  if (arch === "x64" && build.arch === "x86") return 2;
  return 3;
}

/**
 * Builds for this machine, best first: matching architecture, then plain
 * archives before installers (an archive we extract ourselves stays inside
 * the launcher's folder; an installer runs upstream's own setup).
 */
export function buildsFor(lock: Lock | null, os: Platform, arch: Arch): Build[] {
  if (!lock) return [];
  return lock.builds
    .filter((b) => b.platform === os)
    .map((b, i) => ({ b, i }))
    .sort((x, y) => {
      const a = archScore(x.b, arch) - archScore(y.b, arch);
      if (a !== 0) return a;
      const z = Number(!isArchive(x.b.assetName)) - Number(!isArchive(y.b.assetName));
      if (z !== 0) return z;
      return x.i - y.i;
    })
    .map((x) => x.b);
}

export function platformLabel(p: string): string {
  const names: Record<string, string> = {
    n64: "Nintendo 64",
    ps1: "PlayStation",
    ps2: "PlayStation 2",
    xbox360: "Xbox 360",
    pc: "PC",
    genesis: "Genesis",
    gba: "Game Boy Advance",
  };
  return names[p] ?? p;
}
