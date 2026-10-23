import type { Metadata } from "next";
import Link from "next/link";
import { CONTACT_EMAIL, REPO_URL } from "@/lib/site";

export const metadata: Metadata = {
  title: "Legal: what is hosted, what is not, and how takedowns work",
  description:
    "What Recompiled hosts and links to, what it never does, how rights holders and maintainers reach us, and how delisting works.",
  alternates: { canonical: "/legal" },
};

export default function LegalPage() {
  return (
    <article className="fade-up mx-auto max-w-3xl">
      <h1 className="text-3xl font-semibold tracking-tight">Legal</h1>
      <p className="mt-3 text-lg text-dim">
        Short, because the model is simple. Recompiled is a catalog of
        open-source software and a verification tool. It is not a file host
        for games.
      </p>

      <section className="mt-10">
        <h2 className="text-xl font-semibold tracking-tight">What is here</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-ink/85">
          <li>
            Links to <strong>port, emulator and launcher binaries</strong> on
            their own projects&apos; official GitHub releases, with the SHA-256
            of each file recorded in a public lockfile. Where a mirror exists,
            it holds a byte-identical copy of the same open-source binary.
          </li>
          <li>
            Links to <strong>patch files</strong> (ROM hacks and fan
            translations) on their authors&apos; GitHub releases. A patch
            contains the author&apos;s changes, not the original game, and is
            applied in the visitor&apos;s browser to a file they supply.
          </li>
          <li>
            <strong>Fingerprints</strong> (hashes) of the game files each
            project supports, copied from that project&apos;s own
            documentation, so a visitor can check a file they already have.
            A hash identifies a file; it is not the file.
          </li>
        </ul>
      </section>

      <section className="mt-10">
        <h2 className="text-xl font-semibold tracking-tight">What is not</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-ink/85">
          <li>No ROMs, disc images, ISOs, cartridge dumps or game installers.</li>
          <li>No console firmware, BIOS images or decryption keys.</li>
          <li>No extracted game assets and no pre-patched files.</li>
          <li>No links to any site that offers the above.</li>
          <li>
            Nothing uploaded by visitors. Hashing and patching happen in the
            visitor&apos;s browser; no file ever reaches a server we run.
          </li>
        </ul>
      </section>

      <section className="mt-10">
        <h2 className="text-xl font-semibold tracking-tight">Trademarks</h2>
        <p className="mt-3 text-ink/85">
          Game titles, console names and company names on this site identify
          the original works and their owners. They are the property of their
          respective rights holders. Recompiled is not affiliated with,
          endorsed by or sponsored by any game publisher, platform holder or
          upstream project, and listing a project does not imply the project
          endorses this site.
        </p>
      </section>

      <section className="mt-10">
        <h2 className="text-xl font-semibold tracking-tight">
          Rights holders and takedown requests
        </h2>
        <p className="mt-3 text-ink/85">
          If you believe something listed here infringes your rights, write to{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className="text-accent underline-offset-4 hover:underline">
            {CONTACT_EMAIL}
          </a>{" "}
          with the page URL, the work concerned and your relationship to it. A
          listing whose upstream project receives a takedown is removed the
          same day the takedown becomes known, without waiting for a request
          to us. We do not host the material that takedowns usually concern,
          so most requests will be about a link to a third-party project; we
          will act on those too and tell you what we did.
        </p>
      </section>

      <section className="mt-10">
        <h2 className="text-xl font-semibold tracking-tight">Project maintainers</h2>
        <p className="mt-3 text-ink/85">
          If you maintain a listed project and would rather not be listed,
          want a fact corrected, or want your donation or support link shown,
          open an issue on{" "}
          <a href={`${REPO_URL}/issues/new/choose`} className="text-accent underline-offset-4 hover:underline">
            the repository
          </a>{" "}
          or email the address above. Delisting on a maintainer&apos;s request
          is immediate and unconditional.
        </p>
      </section>

      <section className="mt-10">
        <h2 className="text-xl font-semibold tracking-tight">Privacy</h2>
        <p className="mt-3 text-ink/85">
          No accounts, no cookies for tracking, no uploads. The site uses
          privacy-preserving, cookie-free page analytics that record which
          pages are viewed, not who viewed them. Files you drop on the Verify
          or patch pages are read by your browser only.
        </p>
      </section>

      <section className="mt-10">
        <h2 className="text-xl font-semibold tracking-tight">No warranty</h2>
        <p className="mt-3 text-ink/85">
          Everything listed is third-party software provided by its own
          project under its own license. Recompiled verifies that a file
          matches what its project published; it does not warrant that the
          software works, is safe, or is suitable for any purpose. See{" "}
          <Link href="/how-it-works" className="text-accent underline-offset-4 hover:underline">
            How it works
          </Link>{" "}
          for exactly what verification does and does not cover.
        </p>
      </section>
    </article>
  );
}
