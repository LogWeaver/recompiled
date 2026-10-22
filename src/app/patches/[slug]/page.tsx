import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Badge, CheckIcon } from "@/components/badge";
import { HashText } from "@/components/hash-text";
import { JsonLd, SITE_URL } from "@/components/json-ld";
import { PatchApplier } from "@/components/patch-applier";
import { getPatch, getPatchSlugs } from "@/lib/catalog";
import {
  fmtStars,
  PATCH_CATEGORY_LABEL,
  PATCH_FORMAT_LABEL,
} from "@/lib/format";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return getPatchSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const entry = getPatch(slug);
  if (!entry) return {};
  const { patch, lock } = entry;
  const title = `${patch.title} patch · ${PATCH_CATEGORY_LABEL[patch.category].toLowerCase()} of ${patch.baseGame.title}`;
  const description = `${patch.tagline} ${PATCH_FORMAT_LABEL[patch.format]} patch${lock ? " " + lock.release.tag : ""} pinned to the author's GitHub release with a SHA-256 and applied in your browser to your own ${patch.baseGame.title} dump. No ROMs, no pre-patched files.`;
  return {
    title,
    description,
    alternates: { canonical: `/patches/${patch.slug}` },
    openGraph: { title, description, url: `/patches/${patch.slug}`, type: "website" },
  };
}

export default function PatchPage({ params }: Props) {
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
  const entry = getPatch(slug);
  if (!entry) notFound();
  const { patch, lock } = entry;

  const license = patch.project.license ?? lock?.license ?? null;
  const repoUrl = lock?.repoUrl ?? `https://github.com/${patch.project.repo}`;
  const pageUrl = `${SITE_URL}/patches/${patch.slug}`;
  const category = PATCH_CATEGORY_LABEL[patch.category];

  // Group fingerprints by revision label so each revision is one row.
  const revisions = new Map<string, typeof patch.baseGame.fingerprints>();
  for (const f of patch.baseGame.fingerprints) {
    revisions.set(f.label, [...(revisions.get(f.label) ?? []), f]);
  }

  const faq = [
    {
      q: `Is it legal to download the ${patch.title} patch?`,
      a: `The patch contains only the author's changes, not the game. You apply it to a dump of a ${patch.baseGame.title} cartridge you own, and that dump never leaves your device. Recompiled does not host or link to ROMs, and never offers pre-patched files.`,
    },
    {
      q: `Do I need a ${patch.baseGame.title} ROM?`,
      a: `Yes, a clean dump of your own cartridge (${Array.from(revisions.keys()).join(" or ")}). The page checks its fingerprint in your browser and refuses anything else before the patch is applied.`,
    },
    {
      q: "Where does the patch file come from?",
      a: `From the author's own GitHub release${lock ? ` (${lock.release.tag})` : ""}. Its SHA-256 is pinned in a public lockfile and checked before use, so you get exactly what the author published.`,
    },
  ];

  const steps = [
    `Drop your ${patch.baseGame.title} dump on the panel. It is hashed in your browser and matched against the fingerprints below; a wrong region, revision or an already-modified file is refused.`,
    `The pinned ${PATCH_FORMAT_LABEL[patch.format]} patch${patch.assets.some((a) => a.archiveEntry) ? ", inside the author's release zip," : ""} is fetched from the GitHub release and its SHA-256 compared with the lockfile. If your browser cannot fetch it directly, download it from the release and drop it in; the same check runs.`,
    "The patch is applied in memory. The format's own checksum of the result is compared with what we got, and the patched file is offered as a download. Nothing is uploaded and nothing is kept.",
    `Load the saved .${patch.baseGame.extension} in an emulator for the ${patch.baseGame.system}.`,
  ];

  return (
    <article className="fade-up">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "SoftwareApplication",
              name: patch.title,
              alternateName: `${patch.title} ${category.toLowerCase()} patch`,
              description: patch.tagline,
              url: pageUrl,
              applicationCategory: "GameApplication",
              applicationSubCategory: category,
              softwareVersion: lock?.release.tag,
              license: license ?? undefined,
              isAccessibleForFree: true,
              offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
              author: { "@type": "Person", name: patch.project.author },
              isBasedOn: { "@type": "VideoGame", name: patch.baseGame.title, gamePlatform: patch.baseGame.system },
              sameAs: [repoUrl, patch.project.homepage].filter(Boolean),
            },
            {
              "@type": "FAQPage",
              mainEntity: faq.map((f) => ({
                "@type": "Question",
                name: f.q,
                acceptedAnswer: { "@type": "Answer", text: f.a },
              })),
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "Patches", item: `${SITE_URL}/patches` },
                { "@type": "ListItem", position: 2, name: patch.title, item: pageUrl },
              ],
            },
          ],
        }}
      />
      <nav className="text-sm text-dim">
        <Link href="/patches" className="hover:text-ink">
          Patches
        </Link>
        <span className="mx-2 text-faint">/</span>
        <span className="text-ink">{patch.title}</span>
      </nav>

      <header className="mt-6">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="accent">{category}</Badge>
          <Badge>{patch.baseGame.system}</Badge>
          <Badge>{PATCH_FORMAT_LABEL[patch.format]}</Badge>
        </div>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
          {patch.title}
        </h1>
        <p className="mt-4 max-w-3xl text-base text-ink/85">{patch.tagline}</p>

        <dl className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-dim">
          <div className="flex gap-1.5">
            <dt className="text-faint">Author</dt>
            <dd className="text-ink">{patch.project.author}</dd>
          </div>
          <div className="flex gap-1.5">
            <dt className="text-faint">Source</dt>
            <dd>
              <a
                href={repoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mono text-ink underline-offset-4 hover:underline"
              >
                {lock?.repo ?? patch.project.repo}
              </a>
            </dd>
          </div>
          {patch.project.homepage && (
            <div className="flex gap-1.5">
              <dt className="text-faint">Site</dt>
              <dd>
                <a
                  href={patch.project.homepage}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-ink underline-offset-4 hover:underline"
                >
                  {new URL(patch.project.homepage).host}
                </a>
              </dd>
            </div>
          )}
          <div className="flex gap-1.5">
            <dt className="text-faint">License</dt>
            <dd className="text-ink">{license ?? "not stated"}</dd>
          </div>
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
              {patch.description.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
            {patch.highlights.length > 0 && (
              <ul className="mt-5 grid gap-2 sm:grid-cols-2">
                {patch.highlights.map((h) => (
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

          <section id="base">
            <h2 className="text-xl font-semibold tracking-tight">What you need</h2>
            <p className="mt-2 text-sm text-dim">
              The patch contains none of this. It comes from a cartridge you
              own and stays on your machine.
            </p>
            <div className="mt-4 rounded-xl border border-line bg-panel p-5">
              <h3 className="font-medium">
                {patch.baseGame.title}{" "}
                <span className="text-sm font-normal text-dim">({patch.baseGame.system})</span>
              </h3>
              <p className="mt-1 text-sm text-dim">{patch.baseGame.description}</p>
              <ul className="mt-4 space-y-3">
                {Array.from(revisions.entries()).map(([label, fps]) => (
                  <li key={label}>
                    <div className="text-sm font-medium">{label}</div>
                    <div className="mt-1.5 space-y-1.5">
                      {fps.map((f) => (
                        <HashText key={f.algorithm + f.value} label={f.algorithm} value={f.value} />
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
              {patch.baseGame.note && (
                <p className="mt-4 text-xs text-faint">{patch.baseGame.note}</p>
              )}
              <p className="mt-2 text-xs text-faint">
                Fingerprints from{" "}
                <a
                  href={patch.baseGame.fingerprintSource}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline-offset-4 hover:text-dim hover:underline"
                >
                  the project&apos;s own documentation
                </a>
                .
              </p>
            </div>
          </section>

          <section>
            <h2 className="text-xl font-semibold tracking-tight">How patching works here</h2>
            <ol className="mt-4 space-y-3">
              {steps.map((step, i) => (
                <li key={i} className="flex gap-4">
                  <span className="mono flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line bg-panel text-xs text-dim">
                    {i + 1}
                  </span>
                  <p className="pt-0.5 text-ink/85">{step}</p>
                </li>
              ))}
            </ol>
          </section>

          <section>
            <h2 className="text-xl font-semibold tracking-tight">Questions people ask</h2>
            <dl className="mt-4 space-y-5">
              {faq.map((f) => (
                <div key={f.q}>
                  <dt className="font-medium">{f.q}</dt>
                  <dd className="mt-1 text-sm text-dim">{f.a}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>

        <aside className="order-first lg:order-none">
          <div className="lg:sticky lg:top-20">
            <PatchApplier patch={patch} lock={lock} />
            {lock && (
              <p className="mt-3 px-1 text-xs text-faint">
                Pinned from{" "}
                <a
                  href={lock.release.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline-offset-4 hover:text-dim hover:underline"
                >
                  release {lock.release.tag}
                </a>
                . Lockfile checked{" "}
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
