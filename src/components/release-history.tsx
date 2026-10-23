import Link from "next/link";
import type { Build } from "../../catalog/schema";
import { getReleases, type ReleaseRecord } from "@/lib/catalog";
import { fmtDate, fmtSize, PLATFORM_LABEL } from "@/lib/format";
import {
  operatingSystems,
  releasePath,
  type ReleaseSubject,
} from "@/lib/releases";
import { Badge, CheckIcon } from "./badge";
import { HashText } from "./hash-text";
import { JsonLd, SITE_URL } from "./json-ld";

const sourceNote: Record<Build["hashSource"], string> = {
  "github-digest": "Digest published by GitHub, pinned in the lockfile.",
  downloaded: "Hashed by Recompiled from the upstream asset, pinned in the lockfile.",
  unavailable: "No digest was available for this asset.",
};

function softwareApplication(subject: ReleaseSubject, record: ReleaseRecord) {
  const { release } = record;
  const os = operatingSystems(record);
  return {
    "@type": "SoftwareApplication",
    name: subject.project,
    alternateName:
      subject.kind === "game" ? `${subject.title} PC port` : undefined,
    softwareVersion: release.tag,
    datePublished: release.publishedAt ?? undefined,
    releaseNotes: release.url,
    url: `${SITE_URL}${releasePath(subject, release.tag)}`,
    downloadUrl: `${SITE_URL}${releasePath(subject, release.tag)}`,
    applicationCategory: "GameApplication",
    applicationSubCategory:
      subject.kind === "emulator" ? "Emulator" : undefined,
    operatingSystem: os.join(", ") || undefined,
    license: subject.license ?? undefined,
    isAccessibleForFree: true,
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    sameAs: [subject.repoUrl, subject.homepage].filter(Boolean),
  };
}

function Crumbs({
  subject,
  trail,
}: {
  subject: ReleaseSubject;
  trail: { label: string; href?: string }[];
}) {
  return (
    <nav className="text-sm text-dim">
      <Link href={subject.root.href} className="hover:text-ink">
        {subject.root.label}
      </Link>
      <span className="mx-2 text-faint">/</span>
      <Link href={subject.basePath} className="hover:text-ink">
        {subject.title}
      </Link>
      {trail.map((t) => (
        <span key={t.label}>
          <span className="mx-2 text-faint">/</span>
          {t.href ? (
            <Link href={t.href} className="hover:text-ink">
              {t.label}
            </Link>
          ) : (
            <span className="text-ink">{t.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}

function breadcrumbList(
  subject: ReleaseSubject,
  trail: { name: string; item: string }[],
) {
  const items = [
    { name: subject.root.label, item: `${SITE_URL}${subject.root.href}` },
    { name: subject.title, item: `${SITE_URL}${subject.basePath}` },
    ...trail,
  ];
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      item: it.item,
    })),
  };
}

function ReleaseBadges({ record }: { record: ReleaseRecord }) {
  return (
    <>
      {record.current ? (
        <Badge tone="ok">
          <CheckIcon className="h-3 w-3" /> Current
        </Badge>
      ) : (
        <Badge>Superseded</Badge>
      )}
      {record.release.prerelease && <Badge tone="warn">pre-release</Badge>}
    </>
  );
}

function BuildList({ builds }: { builds: Build[] }) {
  if (builds.length === 0) {
    return (
      <p className="px-5 py-4 text-sm text-dim">
        No build matched this release&apos;s assets.
      </p>
    );
  }
  return (
    <ul className="divide-y divide-line">
      {builds.map((b) => (
        <li key={b.assetName} className="px-5 py-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="font-medium">
                {b.label ?? PLATFORM_LABEL[b.platform]}
              </div>
              <div className="mono mt-0.5 truncate text-xs text-dim">
                {b.assetName} · {fmtSize(b.size)}
              </div>
            </div>
            <a
              href={b.url}
              rel="noopener noreferrer"
              className="shrink-0 text-xs text-dim underline-offset-4 hover:text-ink hover:underline"
            >
              Upstream asset
            </a>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            {b.sha256 ? (
              <Badge tone="ok">
                <CheckIcon className="h-3 w-3" /> SHA-256 pinned
              </Badge>
            ) : (
              <Badge tone="warn">Unverified</Badge>
            )}
            <span className="text-faint">{sourceNote[b.hashSource]}</span>
          </div>
          {b.sha256 && <HashText value={b.sha256} className="mt-2" />}
        </li>
      ))}
    </ul>
  );
}

function ReleaseCard({
  subject,
  record,
}: {
  subject: ReleaseSubject;
  record: ReleaseRecord;
}) {
  const { release } = record;
  return (
    <li
      id={`release-${release.tag}`}
      className="rounded-xl border border-line bg-panel"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line px-5 py-4">
        <div>
          <h2 className="flex flex-wrap items-center gap-2 font-semibold">
            <Link
              href={releasePath(subject, release.tag)}
              className="mono underline-offset-4 hover:underline"
            >
              {release.tag}
            </Link>
            <ReleaseBadges record={record} />
          </h2>
          <p className="mt-1 text-sm text-dim">
            {release.name && release.name !== release.tag && (
              <>
                {release.name}
                <span className="mx-1.5">·</span>
              </>
            )}
            {fmtDate(release.publishedAt)}
          </p>
        </div>
        <a
          href={release.url}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 text-xs text-dim underline-offset-4 hover:text-ink hover:underline"
        >
          Release notes
        </a>
      </div>
      <BuildList builds={record.builds} />
    </li>
  );
}

/** Suspense fallback shared by the four release routes. */
export function ReleasesSkeleton() {
  return (
    <div className="mx-auto max-w-3xl animate-pulse" aria-hidden>
      <div className="h-4 w-64 rounded bg-panel-2" />
      <div className="mt-8 h-10 w-2/3 rounded bg-panel-2" />
      <div className="mt-4 h-5 w-full rounded bg-panel-2" />
      <div className="mt-10 h-56 rounded-xl border border-line bg-panel" />
      <div className="mt-6 h-56 rounded-xl border border-line bg-panel" />
    </div>
  );
}

/** The /releases index: every known release, newest first. */
export function ReleaseList({ subject }: { subject: ReleaseSubject }) {
  const releases = getReleases(subject.lock);
  const pageUrl = `${SITE_URL}${subject.basePath}/releases`;
  return (
    <article className="fade-up mx-auto max-w-3xl">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "ItemList",
              name: `${subject.project} releases`,
              url: pageUrl,
              itemListOrder: "https://schema.org/ItemListOrderDescending",
              numberOfItems: releases.length,
              itemListElement: releases.map((r, i) => ({
                "@type": "ListItem",
                position: i + 1,
                item: softwareApplication(subject, r),
              })),
            },
            breadcrumbList(subject, [{ name: "Releases", item: pageUrl }]),
          ],
        }}
      />
      <Crumbs subject={subject} trail={[{ label: "Releases" }]} />

      <header className="mt-6">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          {subject.project} releases
        </h1>
        <p className="mt-3 text-lg text-dim">
          Every {subject.project} release Recompiled has pinned for{" "}
          {subject.title}, newest first, with the SHA-256 of each build.
          Older releases stay here so a download you kept can still be
          verified.
        </p>
        {subject.closedSource && (
          <p className="mt-3 text-sm text-warn">
            {subject.project} is closed source: these hashes prove each file
            is what the project published, not what it does.
          </p>
        )}
      </header>

      {releases.length === 0 ? (
        <p className="mt-10 rounded-xl border border-line bg-panel p-5 text-sm text-dim">
          No release is pinned for {subject.project} yet. The upstream{" "}
          <a
            href={`${subject.repoUrl}/releases`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-ink underline-offset-4 hover:underline"
          >
            releases page
          </a>{" "}
          is the place to look in the meantime.
        </p>
      ) : (
        <ol className="mt-10 space-y-6">
          {releases.map((r) => (
            <ReleaseCard key={r.release.tag} subject={subject} record={r} />
          ))}
        </ol>
      )}

      <p className="mt-10 text-sm text-dim">
        History is recorded from the first release change after a project is
        listed; earlier releases are on the{" "}
        <a
          href={`${subject.repoUrl}/releases`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-ink underline-offset-4 hover:underline"
        >
          upstream releases page
        </a>
        . To check a file against any hash here, drop it on{" "}
        <Link
          href="/verify"
          className="text-accent underline-offset-4 hover:underline"
        >
          Verify a download
        </Link>
        .
      </p>
    </article>
  );
}

/** One release: /releases/<tag>. */
export function ReleaseDetail({
  subject,
  record,
}: {
  subject: ReleaseSubject;
  record: ReleaseRecord;
}) {
  const { release } = record;
  const pageUrl = `${SITE_URL}${releasePath(subject, release.tag)}`;
  const listUrl = `${subject.basePath}/releases`;
  const verified = record.builds.filter((b) => b.sha256).length;
  return (
    <article className="fade-up mx-auto max-w-3xl">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            softwareApplication(subject, record),
            breadcrumbList(subject, [
              { name: "Releases", item: `${SITE_URL}${listUrl}` },
              { name: release.tag, item: pageUrl },
            ]),
          ],
        }}
      />
      <Crumbs
        subject={subject}
        trail={[
          { label: "Releases", href: listUrl },
          { label: release.tag },
        ]}
      />

      <header className="mt-6">
        <div className="flex flex-wrap items-center gap-2">
          <ReleaseBadges record={record} />
        </div>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
          {subject.project} <span className="mono">{release.tag}</span>
        </h1>
        <p className="mt-2 text-lg text-dim">
          {release.name && release.name !== release.tag && (
            <>
              <span className="text-ink">{release.name}</span>
              {" · "}
            </>
          )}
          published {fmtDate(release.publishedAt)}
        </p>
        <p className="mt-4 max-w-3xl text-base text-ink/85">
          {record.current ? (
            <>
              This is the release the{" "}
              <Link
                href={subject.basePath}
                className="text-accent underline-offset-4 hover:underline"
              >
                catalog page for {subject.title}
              </Link>{" "}
              downloads today.
            </>
          ) : (
            <>
              A newer release has replaced this one. The hashes below are
              kept so a file you downloaded at the time can still be checked;
              the{" "}
              <Link
                href={subject.basePath}
                className="text-accent underline-offset-4 hover:underline"
              >
                catalog page for {subject.title}
              </Link>{" "}
              has the current build.
            </>
          )}
        </p>

        <dl className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-dim">
          <div className="flex gap-1.5">
            <dt className="text-faint">Upstream</dt>
            <dd>
              <a
                href={release.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-ink underline-offset-4 hover:underline"
              >
                Release notes
              </a>
            </dd>
          </div>
          <div className="flex gap-1.5">
            <dt className="text-faint">Builds</dt>
            <dd className="text-ink">
              {record.builds.length}, {verified} with SHA-256
            </dd>
          </div>
          <div className="flex gap-1.5">
            <dt className="text-faint">Last verified</dt>
            <dd className="text-ink">{fmtDate(record.checkedAt)}</dd>
          </div>
        </dl>
      </header>

      <div className="mt-10 rounded-xl border border-line bg-panel">
        <div className="border-b border-line px-5 py-4">
          <h2 className="font-semibold">Builds and hashes</h2>
          <p className="mt-1 text-sm text-dim">
            Files are served from the {subject.project} GitHub release. Hash
            yours on{" "}
            <Link
              href="/verify"
              className="text-dim underline-offset-4 hover:text-ink hover:underline"
            >
              Verify a download
            </Link>{" "}
            or compare by eye.
          </p>
        </div>
        <BuildList builds={record.builds} />
      </div>

      <p className="mt-10 text-sm text-dim">
        <Link
          href={listUrl}
          className="text-accent underline-offset-4 hover:underline"
        >
          All {subject.project} releases
        </Link>
      </p>
    </article>
  );
}
