import type { MetadataRoute } from "next";
import { SITE_URL } from "@/components/json-ld";
import { getCatalog, getEmulators, getPatches } from "@/lib/catalog";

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
  ];
}
