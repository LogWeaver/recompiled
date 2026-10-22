import { SITE_URL } from "@/components/json-ld";
import { getCatalog, getEmulators, getStats } from "@/lib/catalog";
import { KIND_LABEL, ORIGIN_LABEL, PLATFORM_LABEL } from "@/lib/format";

/**
 * llms.txt: a plain-text description of the site for AI assistants and
 * answer engines, following the llmstxt.org convention. Generated from the
 * catalog so it never drifts from the pages.
 */
export function GET() {
  const games = getCatalog();
  const emulators = getEmulators();
  const stats = getStats();

  const lines: string[] = [
    "# Recompiled",
    "",
    "> Verified, safe, one-click downloads for decompiled and recompiled games, plus open-source emulators. Port and emulator binaries only, mirrored from each project's official GitHub release and pinned to a SHA-256 in a public lockfile. No ROMs, disc images, firmware or keys are hosted or linked; players supply their own copy, which is only ever hashed locally in the browser.",
    "",
    "Site: " + SITE_URL,
    `Catalog: ${stats.games} games, ${stats.emulators} emulators, ${stats.verifiedBuilds} verified builds.`,
    "",
    "## How verification works",
    "",
    "- Every download points at a specific upstream GitHub release asset (repository, tag, file name).",
    "- A verification job records the SHA-256 of each asset (GitHub's published digest, or downloaded and hashed) into a committed lockfile. The site serves hashes only from the lockfile.",
    "- Players can hash any downloaded file in the browser on /verify and match it against the catalog; nothing is uploaded.",
    "- Each game page lists the ROM revisions the port supports, with fingerprints taken from the upstream project's own documentation, and can check a player's own dump locally.",
    "- New upstream releases land as reviewed pull requests, never automatically.",
    "",
    "## Games (native PC ports)",
    "",
  ];

  for (const { game, lock } of games) {
    const platforms = Array.from(new Set((lock?.builds ?? []).map((b) => PLATFORM_LABEL[b.platform]))).join(", ");
    const audit =
      game.project.sourceAccess === "closed"
        ? " Closed source: listed with an Unaudited badge; the hash pin applies but the code cannot be reviewed."
        : "";
    lines.push(
      `- [${game.title} via ${game.project.name}](${SITE_URL}/games/${game.slug}): ${KIND_LABEL[game.project.kind]} of the ${game.originalYear} ${ORIGIN_LABEL[game.originalPlatform]} game. ${game.tagline} Platforms: ${platforms || "pending"}. Requires: ${game.requirements.map((r) => r.label).join("; ")}.${audit}`,
    );
  }

  lines.push("", "## Emulators", "");
  for (const { emulator, lock } of emulators) {
    const platforms = Array.from(new Set((lock?.builds ?? []).map((b) => PLATFORM_LABEL[b.platform]))).join(", ");
    lines.push(
      `- [${emulator.name}](${SITE_URL}/emulators/${emulator.slug}): ${emulator.systems.join(", ")}. ${emulator.tagline} Platforms: ${platforms || "pending"}.`,
    );
  }

  lines.push(
    "",
    "## Other pages",
    "",
    `- [Verify a download](${SITE_URL}/verify): hash a file locally and match it to the catalog.`,
    `- [How it works](${SITE_URL}/how-it-works): the trust model and listing policy.`,
    `- [Pokémon on PC guide](${SITE_URL}/guides/pokemon): which emulator runs each generation from your own cartridges, and why ROM hacks are not listed yet.`,
    "",
    "## Policy",
    "",
    "Listed projects ship no copyrighted game data, firmware or keys, require the player's own copy, publish releases that can be pinned, and are not subject to a takedown. Open source is the norm; a closed-source community launcher may be listed with an Unaudited badge, meaning the hash pin applies but the code cannot be reviewed. Patches and ROM hacks are not listed until patch-only, in-browser application against a fingerprinted ROM exists.",
    "",
  );

  return new Response(lines.join("\n"), {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
