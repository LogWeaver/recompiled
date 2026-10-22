# Positioning for search and answer engines

How Recompiled gets found, by people typing into Google and by people asking
an AI assistant. The two overlap more than they differ: both reward pages
that answer one specific question directly, state checkable facts, and are
the canonical place for those facts.

## The position

**Recompiled is the verified download for every decompiled, recompiled and
emulated classic.** Not a news site, not a wiki, not a mirror. The thing
nobody else offers is the pinned hash and the local check, so every page leads
with it. The positioning sentence, usable anywhere:

> The safe way to download native PC ports of the games you already own.

## Queries that matter, in order

1. **Project name + download.** "ship of harkinian download", "zelda 64
   recompiled download", "unleashed recomp download", "sm64coopdx download".
   Highest intent, the exact moment someone decides where to get the file.
   Game page titles now follow the pattern `<Project> download · <Game>`.
2. **Game + pc port.** "ocarina of time pc port", "majoras mask pc port",
   "perfect dark pc port". Same page answers it; the tagline and first
   paragraph carry these words naturally.
3. **Is it safe / is it legal.** "is ship of harkinian safe", "is sm64 pc port
   legal". The How it works page and the FAQ blocks answer this; each game
   page should get a two-question FAQ ("Is this safe?", "Is this legal?")
   with a direct first sentence.
4. **How to play X on PC.** "how to play pokemon emerald on pc", "how to play
   ps2 games on pc". Guides. The Pokémon guide is the first; each franchise
   or system with no native port gets one.
5. **Emulator + download.** "pcsx2 download", "melonds download". Hard to win
   against the project's own site and should not be fought for. The emulator
   pages exist to catch long-tail queries ("pcsx2 download verified hash")
   and to make the guides complete.

## What is built now

- `sitemap.xml` and `robots.txt` generated from the catalog.
- JSON-LD on every page: `WebSite` and `Organization` on the root,
  `SoftwareApplication` plus `BreadcrumbList` on game and emulator pages,
  `FAQPage` on How it works and the guides.
- `llms.txt` generated from the catalog, so an assistant that reads it gets
  the whole catalog, the policy and the verification model in one request.
- Canonical URLs and Open Graph on every page, with a generated share image.
- Titles that match query 1 and descriptions that match queries 2 and 3.

## What to do next, in priority order

1. **A FAQ block on every game page** with "Is it safe?", "Is it legal?",
   "Do I need the ROM?" answered in one sentence each, rendered visibly and
   as `FAQPage` JSON-LD. Answer engines quote these verbatim.
2. **Release pages.** `/games/<slug>/releases/<tag>` with the changelog
   summary and hashes. Each upstream release becomes a new indexable page
   with a date, which is what "recompiled zelda 1.2.2" style queries hit and
   what gives the site freshness signals without writing news.
3. **Guides for the systems people search for most:** PlayStation 2, Game
   Boy Advance, Nintendo 64, Wii U, Xbox. Each maps the question "how do I
   play X on PC" to the pinned emulator or port.
4. **Upstream backlinks.** Ask each project to list recompiled.gg as a
   verified mirror in their README or Discord pinned links. One sentence
   about why ("pinned hashes, bring your own ROM, no re-uploads") is the
   pitch, and the verify page is the proof.
5. **Community answers.** The Reddit threads that currently answer "where do
   I download X safely" are the long-term distribution. A link to the verify
   page, not the home page, converts there.

## Rules

- Never chase ROM queries. "pokemon emerald rom download" traffic is not
  wanted and the site must never rank for it; it would attract exactly the
  attention that kills these projects.
- Every claim a page makes must be checkable on that page: a hash, a link to
  the upstream release, a link to the source of a fingerprint.
- No thin pages. A guide exists only when it says something the emulator or
  game pages do not already say.

## Measuring

Search Console on recompiled.gg from day one. Track impressions and clicks
for the query classes above, and treat "project + download" clicks as the
north star. Vercel Analytics, or a privacy-respecting alternative, for
download-button clicks per build so the catalog's own popularity is known.
