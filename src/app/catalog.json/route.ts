import { getCatalog, getEmulators, getTools } from "@/lib/catalog";

/**
 * The catalog as JSON, for the desktop launcher and anyone else who wants the
 * same data the pages are built from. Shapes are exactly `catalog/schema.ts`:
 * each entry is `{ game | emulator | tool, lock }` with the lock as committed
 * in `catalog/lock`, so the hashes here are the pinned ones and nothing else.
 *
 * The launcher bundles a copy of this at build time and fetches this route on
 * startup, so a new upstream release in the lockfile reaches installed
 * launchers without a launcher release. It only accepts `schemaVersion: 1`;
 * bump the number if a field changes meaning or goes away, not when one is
 * added.
 *
 * Reads only committed files, so the response is prerendered at build time.
 */
const SCHEMA_VERSION = 1;

export function GET() {
  const games = getCatalog();
  const emulators = getEmulators();
  const tools = getTools();

  const catalogUpdatedAt =
    [...games, ...emulators, ...tools]
      .map((e) => e.lock?.checkedAt)
      .filter((d): d is string => !!d)
      .sort()
      .at(-1) ?? null;

  const body = {
    schemaVersion: SCHEMA_VERSION,
    site: "https://recompiled.gg",
    catalogUpdatedAt,
    games,
    emulators,
    tools,
  };

  return Response.json(body, {
    headers: {
      // Vercel's edge cache keeps it for an hour and serves stale while a
      // new deployment replaces it; clients re-check every five minutes.
      "Cache-Control":
        "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
      // The launcher fetches from Rust (no CORS), but a browser tool may too.
      "Access-Control-Allow-Origin": "*",
    },
  });
}
