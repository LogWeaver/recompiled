import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Badge, CheckIcon } from "@/components/badge";
import { DownloadPanel } from "@/components/download-panel";
import { Faq } from "@/components/faq";
import { JsonLd, SITE_URL } from "@/components/json-ld";
import { getEmulator, getEmulatorSlugs } from "@/lib/catalog";
import { emulatorFaq } from "@/lib/faq";
import { fmtStars, PLATFORM_LABEL } from "@/lib/format";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return getEmulatorSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const entry = getEmulator(slug);
  if (!entry) return {};
  const { emulator, lock } = entry;
  const title = `${emulator.name} download · ${emulator.systems[0]} emulator`;
  const description = `${emulator.tagline} Verified ${lock ? lock.release.tag + " " : ""}build pinned to the upstream release with a SHA-256. Your own dumps only.`;
  return {
    title,
    description,
    alternates: { canonical: `/emulators/${emulator.slug}` },
    openGraph: { title, description, url: `/emulators/${emulator.slug}`, type: "website" },
  };
}

export default function EmulatorPage({ params }: Props) {
  return (
    <Suspense fallback={<Skeleton />}>
      <Content params={params} />
    </Suspense>
  );
}

function Skeleton() {
  return (
    <div className="animate-pulse" aria-hidden>
      <div className="h-4 w-48 rounded bg-panel-2" />
      <div className="mt-8 h-5 w-64 rounded bg-panel-2" />
      <div className="mt-4 h-10 w-3/4 rounded bg-panel-2" />
      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="space-y-3">
          <div className="h-4 rounded bg-panel-2" />
          <div className="h-4 w-11/12 rounded bg-panel-2" />
        </div>
        <div className="h-64 rounded-xl border border-line bg-panel" />
      </div>
    </div>
  );
}

async function Content({ params }: Props) {
  const { slug } = await params;
  const entry = getEmulator(slug);
  if (!entry) notFound();
  const { emulator, lock } = entry;

  const license = emulator.project.license ?? lock?.license ?? null;
  const repoUrl =
    lock?.repoUrl ?? `https://github.com/${emulator.project.repo}`;

  const pageUrl = `${SITE_URL}/emulators/${emulator.slug}`;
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
              name: emulator.name,
              alternateName: `${emulator.systems[0]} emulator`,
              description: emulator.tagline,
              url: pageUrl,
              applicationCategory: "GameApplication",
              applicationSubCategory: "Emulator",
              operatingSystem: operatingSystems.join(", ") || undefined,
              softwareVersion: lock?.release.tag,
              license: license ?? undefined,
              isAccessibleForFree: true,
              offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
              downloadUrl: pageUrl,
              sameAs: [repoUrl, emulator.project.homepage].filter(Boolean),
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "Emulators", item: `${SITE_URL}/emulators` },
                { "@type": "ListItem", position: 2, name: emulator.name, item: pageUrl },
              ],
            },
          ],
        }}
      />
      <nav className="text-sm text-dim">
        <Link href="/emulators" className="hover:text-ink">
          Emulators
        </Link>
        <span className="mx-2 text-faint">/</span>
        <span className="text-ink">{emulator.name}</span>
      </nav>

      <header className="mt-6">
        <div className="flex flex-wrap items-center gap-2">
          {emulator.systems.map((s) => (
            <Badge key={s}>{s}</Badge>
          ))}
        </div>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
          {emulator.name}
        </h1>
        <p className="mt-4 max-w-3xl text-base text-ink/85">
          {emulator.tagline}
        </p>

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
                {lock?.repo ?? emulator.project.repo}
              </a>
            </dd>
          </div>
          {emulator.project.homepage && (
            <div className="flex gap-1.5">
              <dt className="text-faint">Site</dt>
              <dd>
                <a
                  href={emulator.project.homepage}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-ink underline-offset-4 hover:underline"
                >
                  {new URL(emulator.project.homepage).host}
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
              {emulator.description.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
            {emulator.highlights.length > 0 && (
              <ul className="mt-5 grid gap-2 sm:grid-cols-2">
                {emulator.highlights.map((h) => (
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

          {emulator.requirements.length > 0 && (
            <section>
              <h2 className="text-xl font-semibold tracking-tight">
                What you need
              </h2>
              <p className="mt-2 text-sm text-dim">
                The emulator contains none of this. It comes from hardware you
                own and stays on your machine.
              </p>
              <ul className="mt-4 space-y-4">
                {emulator.requirements.map((r) => (
                  <li
                    key={r.label}
                    className="rounded-xl border border-line bg-panel p-5"
                  >
                    <h3 className="font-medium">{r.label}</h3>
                    <p className="mt-1 text-sm text-dim">{r.description}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section>
            <h2 className="text-xl font-semibold tracking-tight">Setup</h2>
            <ol className="mt-4 space-y-3">
              {emulator.setup.map((step, i) => (
                <li key={i} className="flex gap-4">
                  <span className="mono flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line bg-panel text-xs text-dim">
                    {i + 1}
                  </span>
                  <p className="pt-0.5 text-ink/85">{step}</p>
                </li>
              ))}
            </ol>
          </section>

          <Faq items={emulatorFaq(emulator, lock)} />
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
              projectName={emulator.name}
              releasesHref={`/emulators/${emulator.slug}/releases`}
            />
            {lock && (
              <p className="mt-3 px-1 text-xs text-faint">
                Lockfile checked{" "}
                {new Date(lock.checkedAt).toLocaleString("en-US", {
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
