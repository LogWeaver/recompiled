import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "How it works",
  description:
    "What verified means on Recompiled, what we distribute, what we never touch, and where the project is going.",
};

const steps = [
  {
    title: "Provenance",
    body: "Every build points at a specific upstream GitHub release asset: repository, tag, file name and the original URL. Downloads are served from that release, not from a re-upload.",
  },
  {
    title: "Pinned hash",
    body: "A verification job reads each release and records the SHA-256 of every platform asset. GitHub publishes a digest for most assets; when it does not, the job downloads the file and hashes it. The result is committed to a lockfile in the open-source repository, and the site only ever shows hashes from that lockfile.",
  },
  {
    title: "Local check",
    body: "Drop a downloaded file on the Verify page and your browser hashes it with WebAssembly and looks it up in the pinned index. Nothing is uploaded. The same mechanism checks your own ROM against the revisions a port supports.",
  },
  {
    title: "Human review",
    body: "A new upstream release does not appear here automatically. The lockfile change lands as a pull request, so a compromised or mistaken release is caught before anyone is told it is safe.",
  },
  {
    title: "Scan on ingest (planned)",
    body: "Before a hash is promoted to the published lockfile, the asset will be scanned and held for a short quarantine window, so a compromised upstream account cannot push malware straight to players.",
  },
];

export default function HowItWorks() {
  return (
    <div className="fade-up mx-auto max-w-3xl">
      <h1 className="text-3xl font-semibold tracking-tight">How it works</h1>
      <p className="mt-3 text-lg text-dim">
        Recompiled is a catalog and a trust layer, not a file host. This page
        says precisely what &quot;verified&quot; means and what we will never do.
      </p>

      <section className="mt-12">
        <h2 className="text-xl font-semibold tracking-tight">
          The model every listed project follows
        </h2>
        <p className="mt-3 text-ink/85">
          Decompilations, static recompilations and reimplementations share one
          shape: the port is open-source code that contains none of the original
          game. The player supplies a copy they already own, and the port
          extracts or reads the assets from it locally. That separation is what
          these projects rely on, and it is the only thing we distribute.
        </p>
        <ul className="mt-5 space-y-2 text-ink/85">
          <li className="flex gap-3">
            <span className="text-ok">+</span>
            Port binaries mirrored from the upstream project&apos;s official
            releases, with their license and source linked.
          </li>
          <li className="flex gap-3">
            <span className="text-ok">+</span>
            Fingerprints of the game data each port supports, so you can check
            your own dump.
          </li>
          <li className="flex gap-3">
            <span className="text-bad">−</span>
            Never ROMs, disc images, extracted asset archives or
            &quot;pre-patched&quot; bundles, and never links to places that
            offer them.
          </li>
          <li className="flex gap-3">
            <span className="text-bad">−</span>
            Never a project that ships copyrighted game data or has been taken
            down. If a listed project receives a takedown it is delisted the
            same day.
          </li>
        </ul>
      </section>

      <section className="mt-12">
        <h2 className="text-xl font-semibold tracking-tight">
          What verified means
        </h2>
        <ol className="mt-5 space-y-5">
          {steps.map((s, i) => (
            <li key={s.title} className="flex gap-4">
              <span className="mono flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-panel text-sm text-dim">
                {i + 1}
              </span>
              <div>
                <h3 className="font-medium">{s.title}</h3>
                <p className="mt-1 text-sm text-dim">{s.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-12">
        <h2 className="text-xl font-semibold tracking-tight">
          Listing policy
        </h2>
        <p className="mt-3 text-ink/85">A port is listed when all of these hold:</p>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-ink/85">
          <li>Its source is public under an open license and it distributes no copyrighted game data.</li>
          <li>It produces a playable build, not only a matching decompilation that outputs a ROM.</li>
          <li>It publishes binaries as upstream releases we can pin, or we can build it from a tagged commit.</li>
          <li>It is not the subject of a takedown.</li>
        </ul>

        <h3 className="mt-8 font-medium">Emulators</h3>
        <p className="mt-2 text-ink/85">
          An emulator is listed under the same rule, with one addition: it must
          ship no console firmware, BIOS images or decryption keys, and must
          not download them. Where a system needs those, the page says so and
          they come from hardware you own. An emulator whose project has been
          shut down by a rights holder is not listed, whatever its forks claim.
        </p>

        <h3 className="mt-8 font-medium">Patches and ROM hacks</h3>
        <p className="mt-2 text-ink/85">
          Not listed yet. Hacks such as the Pokémon difficulty mods are shared
          as patches you apply to your own ROM, which fits the bring-your-own
          model well, but two things have to be true before any appear here:
          the patch must be published by its author as a pinnable release, and
          the site must apply it in your browser against a fingerprinted ROM so
          no pre-patched file ever exists on our side. Until both are built,
          none are listed.
        </p>
      </section>

      <section className="mt-12">
        <h2 className="text-xl font-semibold tracking-tight">What is next</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-line bg-panel p-5">
            <h3 className="font-medium">The launcher</h3>
            <p className="mt-1 text-sm text-dim">
              One desktop app that downloads the verified build, confirms the
              hash, asks for your ROM, confirms its fingerprint, runs the
              extractor and launches. Updates included.
            </p>
          </div>
          <div className="rounded-xl border border-line bg-panel p-5">
            <h3 className="font-medium">Mirrors and signing</h3>
            <p className="mt-1 text-sm text-dim">
              Signed manifests and fast mirrors so downloads do not depend on a
              single GitHub release surviving.
            </p>
          </div>
          <div className="rounded-xl border border-line bg-panel p-5">
            <h3 className="font-medium">Mods and patches</h3>
            <p className="mt-1 text-sm text-dim">
              Per-game catalogs of mods, texture packs and randomizer presets
              with the same pinned-hash treatment.
            </p>
          </div>
          <div className="rounded-xl border border-line bg-panel p-5">
            <h3 className="font-medium">Credit where it is due</h3>
            <p className="mt-1 text-sm text-dim">
              Creator pages and donation links for the upstream teams whose work
              this entire catalog is built on.
            </p>
          </div>
        </div>
      </section>

      <p className="mt-12 text-sm text-dim">
        Ready to check something?{" "}
        <Link href="/verify" className="text-accent underline-offset-4 hover:underline">
          Verify a download
        </Link>
        .
      </p>
    </div>
  );
}
