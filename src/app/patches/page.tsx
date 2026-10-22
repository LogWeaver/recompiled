import type { Metadata } from "next";
import Link from "next/link";
import { PatchCard } from "@/components/patch-card";
import { getPatches } from "@/lib/catalog";

export const metadata: Metadata = {
  title: "ROM hacks and fan translations, applied in your browser",
  description:
    "ROM hacks and fan translations published by their authors as pinnable GitHub releases, applied in your browser to your own cartridge dump. No ROMs, no pre-patched files, ever.",
  alternates: { canonical: "/patches" },
};

export default function PatchesPage() {
  const entries = getPatches();
  const pinned = entries.reduce(
    (n, e) => n + (e.lock?.patches.filter((p) => p.sha256).length ?? 0),
    0,
  );

  return (
    <div className="fade-up">
      <p className="text-sm font-medium text-accent">Patches</p>
      <h1 className="mt-3 max-w-3xl text-3xl font-semibold tracking-tight sm:text-4xl">
        ROM hacks and fan translations, applied to your own dump in your browser.
      </h1>
      <p className="mt-4 max-w-2xl text-dim">
        A patch is the author&apos;s work; the game underneath it is yours.
        Every patch here is published by its author as a GitHub release
        artifact, pinned to a SHA-256 in our lockfile, and applied on this
        site in your browser against a dump whose fingerprint we check first.
        No ROM is ever hosted or linked, and no pre-patched file exists
        anywhere but your own download.
      </p>
      <p className="mt-2 text-sm text-faint">
        {entries.length} {entries.length === 1 ? "patch" : "patches"} · {pinned}{" "}
        pinned patch {pinned === 1 ? "file" : "files"} ·{" "}
        <Link href="/how-it-works#patches" className="underline-offset-4 hover:text-ink hover:underline">
          listing rule
        </Link>
      </p>

      <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {entries.map((e) => (
          <li key={e.patch.slug} className="flex">
            <PatchCard {...e} />
          </li>
        ))}
      </ul>

      <section className="mt-16 max-w-3xl">
        <h2 className="text-xl font-semibold tracking-tight">
          Why a hack you are looking for may be missing
        </h2>
        <p className="mt-3 text-ink/85">
          Two things must be true before a patch is listed. Its author must
          publish it as a release artifact with a stable URL we can pin a hash
          against, and its format must be one this site can apply in the
          browser (IPS, UPS and BPS today; xdelta is recognised but not yet
          applied). Hacks shared only through file-sharing links or Discord
          attachments have no provenance to pin, so they stay out, however
          popular. Pre-patched ROMs are never offered under any circumstances.
        </p>
      </section>
    </div>
  );
}
