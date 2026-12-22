import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/json-ld";

export const metadata: Metadata = {
  title: "How it works: is it safe, is it legal, what verified means",
  description:
    "What verified means on Recompiled, why the ports it lists are legal to distribute, what we never touch, and where the project is going.",
  alternates: { canonical: "/how-it-works" },
};

const faq = [
  {
    q: "Are the downloads on Recompiled safe?",
    a: "Every download is the upstream project's own GitHub release asset, pinned to a SHA-256 recorded in a public lockfile. You can hash the file you received in your browser on the Verify page and confirm it is byte for byte what the project published. That proves provenance and integrity. Each new build is also checked against VirusTotal and held for 72 hours unless it comes back clean; a build any engine flags is not linked at all.",
  },
  {
    q: "Is it legal to download these ports?",
    a: "The ports are open-source code that contains none of the original game. That is why the projects exist in the open. What is not legal is obtaining a ROM or disc image you do not own, and Recompiled never hosts or links to one. You supply your own copy, and it is only ever hashed on your machine.",
  },
  {
    q: "Do I need the original game?",
    a: "Yes, always. Every port and emulator here reads the game from a copy you supply: a cartridge dump, a disc image or an existing installation. The game page says exactly which file and which revisions are supported, and can check your file locally.",
  },
  {
    q: "What does verified mean here?",
    a: "Provenance (a specific upstream release asset), a pinned SHA-256 in a committed lockfile, a local browser check against that hash, and human review of every lockfile change. It is a precise claim, not a badge.",
  },
  {
    q: "Why is a project missing?",
    a: "Either it has not been added yet, it produces a ROM rather than a playable build, it ships copyrighted data, or it has been taken down. Closed-source community launchers can be listed, but carry an Unaudited badge. The listing policy on this page is the full rule.",
  },
];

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
    body: "Drop a downloaded file on the Verify page and your browser hashes it with WebAssembly and looks it up in the pinned index. Nothing is uploaded. The same mechanism checks your own ROM against the revisions a port supports, and applies a pinned patch to it for the hacks and translations in the patch catalog.",
  },
  {
    title: "Human review",
    body: "A new upstream release does not appear here automatically. The lockfile change lands as a pull request, so a compromised or mistaken release is caught before anyone is told it is safe.",
  },
  {
    title: "Upstream attestation",
    body: "Where a project publishes its own checksums or signatures for its binaries (a SHA256SUMS file, or minisign signatures such as those the Tauri updater emits), the verification job checks the pinned hash against them with the project's pinned signing key. A build that passes says so next to its hash; a release signed by a different key, or whose hash the project contradicts, is held until a person has looked.",
  },
  {
    title: "Mirror",
    body: "Once a hash has been reviewed and merged, the build is copied to storage Recompiled controls and hashed again on the way back. The upstream release stays the main download; the mirror is the second link beside it, with the same hash, so a deleted release or a GitHub outage does not take the download with it. Builds pinned before a mirror existed show the upstream link only until the next refresh copies them.",
  },
  {
    title: "Scan on ingest",
    body: "Before a new build gets a download button, its exact bytes are checked against VirusTotal and the verdict is recorded next to the hash. A clean result releases it; an unfinished scan holds it in quarantine for 72 hours, with the countdown shown on the page. A file that five or more antivirus engines flag is withheld entirely. A file that one to four engines flag stays available with a visible warning and a link to the full report, because unsigned game programs routinely trip a stray engine or two and hiding them would punish honest projects for antivirus noise. A compromised upstream account cannot push malware straight to players. Builds pinned before scanning went live carry no verdict and are shown as they were; everything pinned since is scanned.",
  },
];

export default function HowItWorks() {
  return (
    <div className="fade-up mx-auto max-w-3xl">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: faq.map((f) => ({
            "@type": "Question",
            name: f.q,
            acceptedAnswer: { "@type": "Answer", text: f.a },
          })),
        }}
      />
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
          <li>It distributes no copyrighted game data and requires the player&apos;s own copy.</li>
          <li>It produces a playable build, not only a matching decompilation that outputs a ROM.</li>
          <li>It publishes binaries as upstream releases we can pin, or we can build it from a tagged commit.</li>
          <li>It is not the subject of a takedown.</li>
        </ul>

        <h3 className="mt-8 font-medium">Open source, and the Unaudited badge</h3>
        <p className="mt-2 text-ink/85">
          Nearly everything here is open source, and that is part of what
          &quot;safe&quot; means: anyone can read what the program does. A
          small number of community launchers publish only binaries. They can
          be listed when they meet every rule above, and they carry an{" "}
          <span className="rounded-full border border-warn/30 bg-warn/10 px-2 py-0.5 text-xs font-medium text-warn">
            Unaudited
          </span>{" "}
          badge wherever they appear. The hash pin still proves you have the
          file the project published. The badge is there because nobody
          outside the project can review it.
        </p>

        <h3 className="mt-8 font-medium">Emulators</h3>
        <p className="mt-2 text-ink/85">
          An emulator is listed under the same rule, with one addition: it must
          ship no console firmware, BIOS images or decryption keys, and must
          not download them. Where a system needs those, the page says so and
          they come from hardware you own. An emulator whose project has been
          shut down by a rights holder is not listed, whatever its forks claim.
        </p>

        <h3 id="patches" className="mt-8 scroll-mt-20 font-medium">
          Patches and ROM hacks
        </h3>
        <p className="mt-2 text-ink/85">
          A ROM hack or fan translation is listed when two things are true.
          Its author publishes the patch as a release artifact we can pin (a
          GitHub release today), and this site applies it in your browser
          against a dump whose fingerprint matches the base the author
          documents. The patch is fetched from the release, checked against
          its pinned SHA-256, applied in memory, and the result is offered to
          you as a download. No pre-patched file is ever created or stored on
          our side, and the base ROM always comes from you.
        </p>
        <p className="mt-2 text-ink/85">
          IPS, UPS and BPS patches are applied today; xdelta is recognised and
          can be listed but is not yet applied here. Hacks shared only through
          file-sharing links or chat attachments have nothing to pin a hash
          against and are not listed, however popular. See the{" "}
          <Link href="/patches" className="text-accent underline-offset-4 hover:underline">
            patch catalog
          </Link>
          .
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
            <h3 className="font-medium">Reproducible builds</h3>
            <p className="mt-1 text-sm text-dim">
              Building a port from its tagged source in the open and getting
              the same bytes the project published, starting with the projects
              that build cleanly.
            </p>
          </div>
          <div className="rounded-xl border border-line bg-panel p-5">
            <h3 className="font-medium">Mods and more patches</h3>
            <p className="mt-1 text-sm text-dim">
              Per-game catalogs of mods, texture packs and randomizer presets
              with the pinned-hash treatment the patch catalog already has,
              plus xdelta support in the browser patcher.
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

      <section className="mt-12">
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
