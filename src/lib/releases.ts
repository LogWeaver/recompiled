import type { Metadata } from "next";
import type { EntryKind, Lock } from "../../catalog/schema";
import {
  getCatalog,
  getEmulators,
  getEntry,
  getEmulator,
  getReleases,
  type CatalogEntry,
  type EmulatorEntry,
  type ReleaseRecord,
} from "./catalog";
import { fmtDate, PLATFORM_LABEL } from "./format";

/**
 * What the release pages need to know about the entry they belong to,
 * flattened so one set of components serves games and emulators.
 */
export type ReleaseSubject = {
  kind: EntryKind;
  slug: string;
  /** The game title, or the emulator name. */
  title: string;
  /** The upstream project name; equals `title` for emulators. */
  project: string;
  /** "/games/<slug>" or "/emulators/<slug>". */
  basePath: string;
  /** First breadcrumb: the catalog or the emulator index. */
  root: { label: string; href: string };
  repoUrl: string;
  homepage?: string;
  license: string | null;
  closedSource: boolean;
  lock: Lock | null;
};

export function gameSubject(entry: CatalogEntry): ReleaseSubject {
  const { game, lock } = entry;
  return {
    kind: "game",
    slug: game.slug,
    title: game.title,
    project: game.project.name,
    basePath: `/games/${game.slug}`,
    root: { label: "Catalog", href: "/" },
    repoUrl: lock?.repoUrl ?? `https://github.com/${game.project.repo}`,
    homepage: game.project.homepage,
    license: game.project.license ?? lock?.license ?? null,
    closedSource: game.project.sourceAccess === "closed",
    lock,
  };
}

export function emulatorSubject(entry: EmulatorEntry): ReleaseSubject {
  const { emulator, lock } = entry;
  return {
    kind: "emulator",
    slug: emulator.slug,
    title: emulator.name,
    project: emulator.name,
    basePath: `/emulators/${emulator.slug}`,
    root: { label: "Emulators", href: "/emulators" },
    repoUrl: lock?.repoUrl ?? `https://github.com/${emulator.project.repo}`,
    homepage: emulator.project.homepage,
    license: emulator.project.license ?? lock?.license ?? null,
    closedSource: false,
    lock,
  };
}

export function findGameSubject(slug: string): ReleaseSubject | undefined {
  const entry = getEntry(slug);
  return entry && gameSubject(entry);
}

export function findEmulatorSubject(slug: string): ReleaseSubject | undefined {
  const entry = getEmulator(slug);
  return entry && emulatorSubject(entry);
}

/** Every (slug, tag) pair with a page, for static params and the sitemap. */
export function releaseParams(kind: EntryKind): { slug: string; tag: string }[] {
  const subjects =
    kind === "game"
      ? getCatalog().map(gameSubject)
      : getEmulators().map(emulatorSubject);
  return subjects.flatMap((s) =>
    getReleases(s.lock).map((r) => ({ slug: s.slug, tag: r.release.tag })),
  );
}

/**
 * Route params arrive as they appear in the URL. Tags are plain ("v1.2.2",
 * "trx-1.11.1"), but decode defensively so an encoded one still matches.
 */
export function decodeTag(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function releasePath(subject: ReleaseSubject, tag: string): string {
  return `${subject.basePath}/releases/${encodeURIComponent(tag)}`;
}

export function operatingSystems(record: ReleaseRecord): string[] {
  return Array.from(
    new Set(record.builds.map((b) => PLATFORM_LABEL[b.platform])),
  );
}

export function releasesMetadata(subject: ReleaseSubject): Metadata {
  const releases = getReleases(subject.lock);
  const title = `${subject.project} releases · ${subject.title}`;
  const description =
    releases.length > 0
      ? `Every ${subject.project} release pinned on Recompiled, newest first, with the SHA-256 of each build: ${releases
          .slice(0, 5)
          .map((r) => r.release.tag)
          .join(", ")}${releases.length > 5 ? " and more" : ""}. Older hashes stay here so a download you kept can still be verified.`
      : `${subject.project} release history on Recompiled. No release is pinned yet.`;
  const path = `${subject.basePath}/releases`;
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title, description, url: path, type: "website" },
  };
}

export function releaseMetadata(
  subject: ReleaseSubject,
  record: ReleaseRecord,
): Metadata {
  const { release } = record;
  const os = operatingSystems(record);
  const title = `${subject.project} ${release.tag} download · ${subject.title}`;
  const description = `${subject.project} ${release.tag}${release.name && release.name !== release.tag ? ` (${release.name})` : ""}, published ${fmtDate(release.publishedAt)}${os.length ? ` for ${os.join(", ")}` : ""}, with the SHA-256 of every build pinned on Recompiled.${record.current ? "" : " Superseded by a newer release; the hashes stay valid for a file you already have."}`;
  const path = releasePath(subject, release.tag);
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title, description, url: path, type: "website" },
  };
}
