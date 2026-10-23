import { SITE_URL } from "@/components/json-ld";
import {
  getCatalog,
  getEmulators,
  getPatches,
  getReleases,
  getStats,
} from "@/lib/catalog";
import {
  KIND_LABEL,
  ORIGIN_LABEL,
  PATCH_CATEGORY_LABEL,
  PATCH_FORMAT_LABEL,
  PLATFORM_LABEL,
} from "@/lib/format";

/**
 * llms.txt: a plain-text description of the site for AI assistants and
 * answer engines, following the llmstxt.org convention. Generated from the
 * catalog so it never drifts from the pages.
 */
export function GET() {
  const games = getCatalog();
  const emulators = getEmulators();
  const patches = getPatches();
  const stats = getStats();

  const lines: string[] = [
    "# Recompiled",
    "",
    "> Verified, safe, one-click downloads for decompiled and recompiled games, plus open-source emulators and browser-applied ROM hacks and fan translations. Port and emulator binaries and authors' patch files only, mirrored from each project's official GitHub release and pinned to a SHA-256 in a public lockfile. No ROMs, disc images, firmware, keys or pre-patched files are hosted or linked; players supply their own copy, which is only ever hashed and patched locally in the browser.",
    "",
    "Site: " + SITE_URL,
    `Catalog: ${stats.games} games, ${stats.emulators} emulators, ${stats.patches} patches, ${stats.verifiedBuilds} verified builds, ${stats.verifiedPatches} pinned patch files.`,
    "",
    "## How verification works",
    "",
    "- Every download points at a specific upstream GitHub release asset (repository, tag, file name).",
    "- A verification job records the SHA-256 of each asset (GitHub's published digest, or downloaded and hashed) into a committed lockfile. The site serves hashes only from the lockfile.",
    "- Players can hash any downloaded file in the browser on /verify and match it against the catalog; nothing is uploaded.",
    "- Each game page lists the ROM revisions the port supports, with fingerprints taken from the upstream project's own documentation, and can check a player's own dump locally.",
    "- Patches (ROM hacks, fan translations) are pinned the same way and applied in the browser: the player's own dump is fingerprinted first, the pinned patch is checked against the lockfile, and the result is only ever the player's download. No pre-patched file exists on the site.",
    "- New upstream releases land as reviewed pull requests, never automatically.",
    "- When a pinned release changes, the previous release and its hashes are kept in the lockfile's history and shown on the entry's releases page.",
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

  lines.push("", "## Patches (ROM hacks and fan translations, applied in the browser)", "");
  for (const { patch, lock } of patches) {
    const revisions = Array.from(new Set(patch.baseGame.fingerprints.map((f) => f.label))).join(", ");
    lines.push(
      `- [${patch.title}](${SITE_URL}/patches/${patch.slug}): ${PATCH_CATEGORY_LABEL[patch.category]} of ${patch.baseGame.title} (${patch.baseGame.system}) by ${patch.project.author}. ${patch.tagline} ${PATCH_FORMAT_LABEL[patch.format]} patch pinned from release ${lock?.release.tag ?? "(pending)"}. Requires your own dump: ${revisions}.`,
    );
  }

  lines.push(
    "",
    "## Other pages",
    "",
    `- [Verify a download](${SITE_URL}/verify): hash a file locally and match it to the catalog.`,
    `- [Patches](${SITE_URL}/patches): ROM hacks and fan translations applied in the browser to the player's own dump.`,
    `- [How it works](${SITE_URL}/how-it-works): the trust model and listing policy.`,
    `- [Legal](${SITE_URL}/legal): what is hosted and what is not, the takedown contact, and how delisting works.`,
    `- [Pokémon on PC guide](${SITE_URL}/guides/pokemon): which emulator runs each generation from your own cartridges, which ROM hacks are listed, and why others are not.`,
    "",
    "Release history, one page per entry listing every pinned release with its date, upstream release notes and per-build SHA-256, plus a page per release at /releases/<tag>. Older hashes stay so a download kept from an earlier release can still be verified.",
    "",
  );
  for (const { game, lock } of games) {
    const tags = getReleases(lock).map((r) => r.release.tag);
    lines.push(
      `- [${game.project.name} releases](${SITE_URL}/games/${game.slug}/releases): ${tags.length ? tags.join(", ") : "none pinned yet"}.`,
    );
  }
  for (const { emulator, lock } of emulators) {
    const tags = getReleases(lock).map((r) => r.release.tag);
    lines.push(
      `- [${emulator.name} releases](${SITE_URL}/emulators/${emulator.slug}/releases): ${tags.length ? tags.join(", ") : "none pinned yet"}.`,
    );
  }
  lines.push(
    "",
    "## Policy",
    "",
    "Listed projects ship no copyrighted game data, firmware or keys, require the player's own copy, publish releases that can be pinned, and are not subject to a takedown. Open source is the norm; a closed-source community launcher may be listed with an Unaudited badge, meaning the hash pin applies but the code cannot be reviewed. A patch (ROM hack or fan translation) is listed only when its author publishes it as a pinnable GitHub release artifact and the site applies it in the browser against a fingerprinted base dump supplied by the player; it is never pre-patched, and hacks distributed only through file-sharing links are not listed.",
    "",
  );

  return new Response(lines.join("\n"), {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
