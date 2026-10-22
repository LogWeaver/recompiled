import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd, SITE_URL } from "@/components/json-ld";
import { getEmulator, getPatches } from "@/lib/catalog";

export const metadata: Metadata = {
  title: "How to play Pokémon on PC from your own cartridges",
  description:
    "Every Pokémon generation mapped to the open-source emulator that runs it, what you need from your own console, which ROM hacks you can patch in your browser here, and why Radical Red, Unbound and Renegade Platinum are still missing.",
  alternates: { canonical: "/guides/pokemon" },
};

const generations = [
  {
    label: "Generations 1 and 2",
    games: "Red, Blue, Yellow, Gold, Silver, Crystal",
    system: "Game Boy and Game Boy Color",
    slugs: ["mgba", "mesen"],
    needs: "A dump of your own cartridge. No BIOS needed.",
  },
  {
    label: "Generation 3",
    games: "Ruby, Sapphire, Emerald, FireRed, LeafGreen",
    system: "Game Boy Advance",
    slugs: ["mgba", "mesen"],
    needs: "A dump of your own cartridge. A GBA BIOS from your own console is optional.",
  },
  {
    label: "Generations 4 and 5",
    games: "Diamond, Pearl, Platinum, HeartGold, SoulSilver, Black, White, Black 2, White 2",
    system: "Nintendo DS",
    slugs: ["melonds"],
    needs: "A dump of your own cartridge. DS mode runs on the built-in free firmware.",
  },
  {
    label: "Generations 6 and 7",
    games: "X, Y, Omega Ruby, Alpha Sapphire, Sun, Moon, Ultra Sun, Ultra Moon",
    system: "Nintendo 3DS",
    slugs: ["azahar"],
    needs: "A dump made with your own 3DS. Encrypted dumps need the keys from that console.",
  },
];

const faq = [
  {
    q: "Is it legal to play Pokémon on an emulator?",
    a: "Emulators themselves are legal software, and every one listed here is open source and contains no Nintendo code. What you run in them matters: a dump you made from a cartridge you own is the only basis this site supports. Downloading a ROM you do not own is not, and Recompiled never links to ROM sources.",
  },
  {
    q: "Which emulator should I use for Pokémon?",
    a: "mGBA for Game Boy, Game Boy Color and Game Boy Advance games (generations 1 to 3). melonDS for Nintendo DS games (generations 4 and 5). Azahar for Nintendo 3DS games (generations 6 and 7). All three are pinned to their upstream releases on this site with published hashes.",
  },
  {
    q: "Can I download Pokémon Radical Red, Unbound or Renegade Platinum here?",
    a: "No. These are ROM hacks distributed as patches you apply to your own copy of the base game, which fits the bring-your-own model, but their authors publish them through file-sharing links rather than release artifacts we can pin. Hacks whose authors do publish GitHub releases, such as the Yellow, Crystal and Emerald Legacy series, are in the Patches section and are applied in your browser against your own cartridge dump. Pre-patched ROMs will never be offered.",
  },
  {
    q: "What about Pokémon decompilations like pokeemerald?",
    a: "The pret decompilation projects are complete and remarkable, but they produce a ROM for the original hardware rather than a native PC port, so they fall outside the listing rule. They are the foundation most modern ROM hacks are built on.",
  },
  {
    q: "What about Pokémon Sword, Shield, Scarlet, Violet or the Let's Go games?",
    a: "Those are Nintendo Switch games. The major Switch emulators were shut down by Nintendo in 2024, and the listing policy excludes projects that have been shut down by a rights holder, along with their forks. There is no supported way to play them here.",
  },
];

export default function PokemonGuide() {
  const hacks = getPatches().filter((p) => p.patch.tags.includes("pokemon"));
  const rows = generations.map((g) => ({
    ...g,
    emulators: g.slugs
      .map((s) => getEmulator(s))
      .filter((e): e is NonNullable<typeof e> => !!e),
  }));

  return (
    <article className="fade-up mx-auto max-w-3xl">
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
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Guides", item: `${SITE_URL}/guides` },
            { "@type": "ListItem", position: 2, name: "Pokémon on PC", item: `${SITE_URL}/guides/pokemon` },
          ],
        }}
      />

      <nav className="text-sm text-dim">
        <Link href="/guides" className="hover:text-ink">
          Guides
        </Link>
        <span className="mx-2 text-faint">/</span>
        <span className="text-ink">Pokémon on PC</span>
      </nav>

      <h1 className="mt-6 text-3xl font-semibold tracking-tight sm:text-4xl">
        How to play Pokémon on PC from your own cartridges
      </h1>
      <p className="mt-4 text-lg text-dim">
        There is no native PC port of any Pokémon game, so the answer is an
        emulator, and the right one depends on the generation. Every emulator
        below is open source, contains no Nintendo code, and is pinned here to
        its upstream release with a published hash. The game itself comes from
        a cartridge you own.
      </p>

      <section className="mt-10">
        <h2 className="text-xl font-semibold tracking-tight">By generation</h2>
        <div className="mt-4 space-y-4">
          {rows.map((g) => (
            <div key={g.label} className="rounded-xl border border-line bg-panel p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-semibold">{g.label}</h3>
                <span className="text-xs text-faint">{g.system}</span>
              </div>
              <p className="mt-1 text-sm text-dim">{g.games}</p>
              <p className="mt-3 text-sm text-ink/85">{g.needs}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {g.emulators.map(({ emulator, lock }) => (
                  <Link
                    key={emulator.slug}
                    href={`/emulators/${emulator.slug}`}
                    className="btn-ghost"
                  >
                    {emulator.name}
                    {lock && (
                      <span className="mono text-xs text-faint">{lock.release.tag}</span>
                    )}
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-12">
        <h2 className="text-xl font-semibold tracking-tight">Dumping your own cartridges</h2>
        <p className="mt-3 text-ink/85">
          Game Boy, Game Boy Color and Game Boy Advance cartridges can be dumped
          with inexpensive USB cartridge readers. DS cartridges are dumped from
          a DS or 3DS running homebrew. 3DS games are dumped on the console
          itself with homebrew tools, which also export the keys an emulator
          needs for encrypted dumps. The emulator pages linked above say exactly
          which files each one expects. Recompiled does not host or link to
          ROMs, and a dump you did not make from your own cartridge is not
          something this site can help with.
        </p>
      </section>

      <section className="mt-12">
        <h2 className="text-xl font-semibold tracking-tight">
          ROM hacks: which are here, and why Radical Red is not
        </h2>
        <p className="mt-3 text-ink/85">
          Most of what people mean by &quot;popular Pokémon games on PC&quot;
          are fan-made hacks of the official games, distributed as patch files
          that you apply to your own dump of the base game. That shape fits
          this site: the patch contains the author&apos;s work, you supply the
          Nintendo part, and nothing pre-patched ever changes hands.
        </p>
        <p className="mt-3 text-ink/85">
          A hack is listed when its author publishes the patch as a release
          artifact we can pin, and the site can apply it in your browser
          against your own dump, which is fingerprinted first. The patch is
          checked against its pinned SHA-256, applied in memory, and the result
          is yours to save; no pre-patched ROM ever exists here. These Pokémon
          hacks and translations qualify today:
        </p>
        {hacks.length > 0 && (
          <ul className="mt-4 space-y-3">
            {hacks.map(({ patch, lock }) => (
              <li key={patch.slug} className="rounded-xl border border-line bg-panel p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <Link href={`/patches/${patch.slug}`} className="font-semibold hover:text-accent">
                    {patch.title}
                  </Link>
                  <span className="text-xs text-faint">
                    {patch.baseGame.title}
                    {lock && <span className="mono"> · {lock.release.tag}</span>}
                  </span>
                </div>
                <p className="mt-1 text-sm text-dim">{patch.tagline}</p>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 text-ink/85">
          Radical Red, Unbound and Renegade Platinum are still missing for one
          concrete reason: their authors publish through file-sharing links
          rather than release artifacts with stable URLs, so there is nothing
          to pin a hash against with any provenance. If that changes they will
          appear with the same treatment. Until then this page will not point
          you at a download for them, and pre-patched ROMs are never offered.
        </p>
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
    </article>
  );
}
