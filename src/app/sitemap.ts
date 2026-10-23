import type { MetadataRoute } from "next";
import { SITE_URL } from "@/components/json-ld";
import {
  getCatalog,
  getEmulators,
  getPatches,
  getReleases,
} from "@/lib/catalog";
import {
  emulatorSubject,
  gameSubject,
  releasePath,
  type ReleaseSubject,
} from "@/lib/releases";

/** The /releases index and one page per known release for an entry. */
function releasePages(subject: ReleaseSubject): MetadataRoute.Sitemap {
  const releases = getReleases(subject.lock);
  return [
    {
      url: `${SITE_URL}${subject.basePath}/releases`,
      lastModified: subject.lock?.checkedAt,
      changeFrequency: "weekly" as const,
      priority: 0.6,
    },
    ...releases.map((r) => ({
      url: `${SITE_URL}${releasePath(subject, r.release.tag)}`,
      lastModified: r.release.publishedAt ?? r.checkedAt,
      changeFrequency: r.current ? ("weekly" as const) : ("yearly" as const),
      priority: r.current ? 0.6 : 0.4,
    })),
  ];
}

export default function sitemap(): MetadataRoute.Sitemap {
  const games = getCatalog();
  const emulators = getEmulators();
  const patches = getPatches();
  const latest = [...games, ...emulators, ...patches]
    .map((e) => e.lock?.checkedAt)
    .filter((d): d is string => !!d)
    .sort()
    .at(-1);

  const statics: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, lastModified: latest, changeFrequency: "daily", priority: 1 },
    { url: `${SITE_URL}/emulators`, lastModified: latest, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE_URL}/patches`, lastModified: latest, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE_URL}/verify`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${SITE_URL}/how-it-works`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${SITE_URL}/legal`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/guides`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${SITE_URL}/guides/pokemon`, changeFrequency: "monthly", priority: 0.7 },
  ];

  return [
    ...statics,
    ...games.map((e) => ({
      url: `${SITE_URL}/games/${e.game.slug}`,
      lastModified: e.lock?.checkedAt,
      changeFrequency: "weekly" as const,
      priority: 0.9,
    })),
    ...emulators.map((e) => ({
      url: `${SITE_URL}/emulators/${e.emulator.slug}`,
      lastModified: e.lock?.checkedAt,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
    ...patches.map((e) => ({
      url: `${SITE_URL}/patches/${e.patch.slug}`,
      lastModified: e.lock?.checkedAt,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
    ...games.flatMap((e) => releasePages(gameSubject(e))),
    ...emulators.flatMap((e) => releasePages(emulatorSubject(e))),
  ];
}
