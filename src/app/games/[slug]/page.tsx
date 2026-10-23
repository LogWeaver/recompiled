import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Badge, CheckIcon } from "@/components/badge";
import { DownloadPanel } from "@/components/download-panel";
import { Faq } from "@/components/faq";
import { HashText } from "@/components/hash-text";
import { RomChecker } from "@/components/rom-checker";
import { JsonLd, SITE_URL } from "@/components/json-ld";
import { getEntry, getSlugs } from "@/lib/catalog";
import { gameFaq } from "@/lib/faq";
import {
  fmtStars,
  KIND_LABEL,
  MATURITY_LABEL,
  ORIGIN_LABEL,
  PLATFORM_LABEL,
} from "@/lib/format";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return getSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const entry = getEntry(slug);
  if (!entry) return {};
  const { game, lock } = entry;
  const platforms = Array.from(
    new Set((lock?.builds ?? []).map((b) => PLATFORM_LABEL[b.platform])),
  );
  const title = `${game.project.name} download · ${game.title}`;
  const description = `${game.tagline} Verified ${lock ? lock.release.tag + " " : ""}build${platforms.length ? " for " + platforms.join(", ") : ""} with a pinned SHA-256. You bring your own copy of the game.`;
  return {
    title,
    description,
    alternates: { canonical: `/games/${game.slug}` },
    openGraph: { title, description, url: `/games/${game.slug}`, type: "website" },
  };
}

const maturityTone = {
  stable: "ok",
  beta: "warn",
  "in-development": "neutral",
} as const;

export default function GamePage({ params }: Props) {
  return (
    <Suspense fallback={<GameSkeleton />}>
      <GameContent params={params} />
    </Suspense>
  );
}

function GameSkeleton() {
  return (
    <div className="animate-pulse" aria-hidden>
      <div className="h-4 w-48 rounded bg-panel-2" />
      <div className="mt-8 h-5 w-64 rounded bg-panel-2" />
      <div className="mt-4 h-10 w-3/4 rounded bg-panel-2" />
      <div className="mt-3 h-5 w-1/2 rounded bg-panel-2" />
      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="space-y-3">
          <div className="h-4 rounded bg-panel-2" />
          <div className="h-4 w-11/12 rounded bg-panel-2" />
          <div className="h-4 w-4/5 rounded bg-panel-2" />
        </div>
        <div className="h-64 rounded-xl border border-line bg-panel" />
      </div>
    </div>
  );
}

async function GameContent({ params }: Props) {
  const { slug } = await params;
  const entry = getEntry(slug);
  if (!entry) notFound();
  const { game, lock } = entry;

  const license = game.project.license ?? lock?.license ?? null;
  const repoUrl = lock?.repoUrl ?? `https://github.com/${game.project.repo}`;
  const hasFingerprints = game.requirements.some(
    (r) => r.fingerprints.length > 0,
  );

  const pageUrl = `${SITE_URL}/games/${game.slug}`;
  const closedSource = game.project.sourceAccess === "closed";
  const operatingSystems = Array.from(
    new Set((lock?.builds ?? []).map((b) => PLATFORM_LABEL[b.platform])),
  );

  return (
    <article className="fade-up">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "SoftwareApplication",
              name: game.project.name,
              alternateName: `${game.title} PC port`,
              description: game.tagline,
              url: pageUrl,
              applicationCategory: "GameApplication",
              operatingSystem: operatingSystems.join(", ") || undefined,
              softwareVersion: lock?.release.tag,
              license: license ?? undefined,
              isAccessibleForFree: true,
              offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
              downloadUrl: pageUrl,
              sameAs: [repoUrl, game.project.homepage].filter(Boolean),
              about: {
                "@type": "VideoGame",
                name: game.title,
                gamePlatform: ORIGIN_LABEL[game.originalPlatform],
                datePublished: String(game.originalYear),
                author: { "@type": "Organization", name: game.originalDeveloper },
              },
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "Games", item: `${SITE_URL}/` },
                { "@type": "ListItem", position: 2, name: game.title, item: pageUrl },
              ],
            },
          ],
        }}
      />
      <nav className="text-sm text-dim">
        <Link href="/" className="hover:text-ink">
          Catalog
        </Link>
        <span className="mx-2 text-faint">/</span>
        <span className="text-ink">{game.title}</span>
      </nav>

      <header className="mt-6">
        <div className="flex flex-wrap items-center gap-2">
          <Badge>{ORIGIN_LABEL[game.originalPlatform]}</Badge>
          <Badge>{game.originalYear}</Badge>
          <Badge tone="accent">{KIND_LABEL[game.project.kind]}</Badge>
          <Badge tone={maturityTone[game.project.maturity]}>
            {MATURITY_LABEL[game.project.maturity]}
          </Badge>
          {closedSource && <Badge tone="warn">Unaudited: closed source</Badge>}
        </div>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
          {game.title}
        </h1>
        {closedSource && (
          <div className="mt-4 max-w-3xl rounded-xl border border-warn/30 bg-warn/5 p-4 text-sm">
            <p className="font-medium text-warn">
              This project does not publish its source code.
            </p>
            <p className="mt-1 text-dim">
              The download below is still the project&apos;s own release, pinned
              to a SHA-256 you can check, so you can be sure you have the file
              they published. What nobody outside the project can do is read
              what that file does. Treat it the way you would any closed-source
              program from a community you trust, and keep your own backups of
              anything it touches.
            </p>
          </div>
        )}
        <p className="mt-2 text-lg text-dim">
          <span className="text-ink">{game.project.name}</span>
          {" · "}originally by {game.originalDeveloper}
        </p>
        <p className="mt-4 max-w-3xl text-base text-ink/85">{game.tagline}</p>

        <dl className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-dim">
          <div className="flex gap-1.5">
            <dt className="text-faint">Source</dt>
            <dd>
              <a
                href={repoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mono text-ink underline-offset-4 hover:underline"
              >
                {lock?.repo ?? game.project.repo}
              </a>
            </dd>
          </div>
          {game.project.homepage && (
            <div className="flex gap-1.5">
              <dt className="text-faint">Site</dt>
              <dd>
                <a
                  href={game.project.homepage}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-ink underline-offset-4 hover:underline"
                >
                  {new URL(game.project.homepage).host}
                </a>
              </dd>
            </div>
          )}
          {license && (
            <div className="flex gap-1.5">
              <dt className="text-faint">License</dt>
              <dd className="text-ink">{license}</dd>
            </div>
          )}
          {lock && (
            <div className="flex gap-1.5">
              <dt className="text-faint">Stars</dt>
              <dd className="mono text-ink">{fmtStars(lock.stars)}</dd>
            </div>
          )}
        </dl>
      </header>

      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="space-y-12">
          <section>
            <h2 className="text-xl font-semibold tracking-tight">About</h2>
            <div className="mt-3 space-y-3 text-ink/85">
              {game.description.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
            {game.highlights.length > 0 && (
              <ul className="mt-5 grid gap-2 sm:grid-cols-2">
                {game.highlights.map((h) => (
                  <li
                    key={h}
                    className="flex items-start gap-2 rounded-lg border border-line bg-panel px-3 py-2 text-sm"
                  >
                    <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-ok" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section id="requirements">
            <h2 className="text-xl font-semibold tracking-tight">
              What you need
            </h2>
            <p className="mt-2 text-sm text-dim">
              The port contains none of the game. These come from your own copy
              and stay on your machine.
            </p>
            <ul className="mt-4 space-y-4">
              {game.requirements.map((r) => (
                <li
                  key={r.label}
                  className="rounded-xl border border-line bg-panel p-5"
                >
                  <h3 className="font-medium">{r.label}</h3>
                  <p className="mt-1 text-sm text-dim">{r.description}</p>
                  {r.fingerprints.length > 0 && (
                    <details className="mt-3 group">
                      <summary className="cursor-pointer text-sm text-accent">
                        {r.fingerprints.length} supported{" "}
                        {r.fingerprints.length === 1 ? "revision" : "revisions"}
                        <span className="ml-1 text-faint group-open:hidden">
                          (show fingerprints)
                        </span>
                      </summary>
                      <ul className="mt-3 space-y-2">
                        {r.fingerprints.map((f) => (
                          <li key={f.value}>
                            <HashText
                              label={`${f.algorithm} · ${f.label}`}
                              value={f.value}
                            />
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                  {(r.note || r.fingerprintSource) && (
                    <p className="mt-3 text-xs text-faint">
                      {r.note}{" "}
                      {r.fingerprintSource && (
                        <a
                          href={r.fingerprintSource}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline-offset-4 hover:text-dim hover:underline"
                        >
                          Source of these fingerprints
                        </a>
                      )}
                    </p>
                  )}
                </li>
              ))}
            </ul>

            {hasFingerprints && (
              <div className="mt-6">
                <h3 className="font-medium">Check your file</h3>
                <p className="mt-1 mb-3 text-sm text-dim">
                  Drop your dump below to see whether it is a revision this port
                  supports.
                </p>
                <RomChecker requirements={game.requirements} />
              </div>
            )}
          </section>

          <section>
            <h2 className="text-xl font-semibold tracking-tight">Setup</h2>
            <ol className="mt-4 space-y-3">
              {game.setup.map((step, i) => (
                <li key={i} className="flex gap-4">
                  <span className="mono flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line bg-panel text-xs text-dim">
                    {i + 1}
                  </span>
                  <p className="pt-0.5 text-ink/85">{step}</p>
                </li>
              ))}
            </ol>
          </section>

          <Faq items={gameFaq(game, lock)} />
        </div>

        <aside className="order-first lg:order-none">
          <div className="lg:sticky lg:top-20">
            <DownloadPanel
              builds={lock?.builds ?? []}
              release={
                lock?.release ?? {
                  tag: "unpinned",
                  url: `${repoUrl}/releases`,
                  publishedAt: null,
                  prerelease: false,
                }
              }
              projectName={game.project.name}
              releasesHref={`/games/${game.slug}/releases`}
            />
            {lock && (
              <p className="mt-3 px-1 text-xs text-faint">
                Lockfile checked {new Date(lock.checkedAt).toLocaleString("en-US", {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
                .
              </p>
            )}
          </div>
        </aside>
      </div>
    </article>
  );
}
