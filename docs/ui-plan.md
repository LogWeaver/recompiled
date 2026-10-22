# UI improvement plan

Proposed changes to the site, in priority order. Nothing here is built on
`main`; each item gets a branch and a preview deployment for approval.

## 0. Fix first: the header on phones

The nav now has five links (Games, Emulators, Guides, Verify a download, How
it works). At 375px it no longer fits beside the wordmark. Proposed: below
640px, collapse to the wordmark plus a single menu button that opens a
full-width sheet; keep the inline links on wider screens. This is the only
item that is a defect rather than an improvement, and it should ship first.

## 1. Cards that say more at a glance

Today a card shows origin platform, year, maturity, title, project, tagline,
tag and OS chips. Add:

- **Freshness.** "Updated 3 days ago" from the lockfile's release date, so a
  living project reads differently from one last touched in 2022.
- **OS glyphs** instead of text chips (Windows, Apple, Linux icons), which
  scan faster in a grid.
- **Project kind as a quiet label** rather than part of the subtitle, so
  "Static recompilation" does not compete with the project name.
- **Hover preview** of the first two highlights.

No game artwork. Screenshots and box art are the publishers' copyright and
the one visual that would invite the wrong attention. The identity comes from
typography, the mark, and a per-origin-platform accent (N64 teal, PlayStation
slate, Xbox 360 green, PC neutral) used as a thin top border on the card.

## 2. Sort and filter that match how people choose

- Sort by **recently updated**, **most popular** (upstream stars) and
  **A to Z**; default to recently updated once freshness is visible.
- Filter chips get counts ("Nintendo 64 · 7").
- The search box also matches the original developer and the upstream repo
  name, and supports `/` to focus.
- Remember the last sort and filter in `localStorage`.

## 3. "Which one should I use?"

Majora's Mask has two listings (2 Ship 2 Harkinian and Zelda 64: Recompiled)
and more games will. When a title has more than one project, the game pages
link to each other with a short comparison block: approach, maturity, what
each does better (enhancement menu versus accuracy, in this case). This is
the question every Reddit thread asks and nobody answers in one place.

## 4. Download panel polish

- A **copy-to-verify command** under each hash: `Get-FileHash` for Windows,
  `shasum -a 256` for macOS and Linux, pre-filled with the file name.
- A **file type hint** (portable zip versus installer) where both exist, and
  the portable build first.
- **Size and version in the button** on the detected OS so the primary action
  is one glance.
- Collapse secondary builds (32-bit, ARM) behind "Other builds".

## 5. Game page structure

- A sticky in-page table of contents on wide screens: About, What you need,
  Check your file, Setup, Download.
- The "What you need" section leads with a one-line verdict ("You need one
  file: an Ocarina of Time ROM in .z64 format") before the detail.
- Setup steps gain OS tabs where they differ, instead of parenthetical
  "(soh.app on macOS)" asides.
- An FAQ block per game (is it safe, is it legal, do I need the ROM) rendered
  visibly and as structured data, fed from a shared template plus per-game
  overrides in the entry.

## 6. Verify page as a tool

- Accept several files at once and show a results table.
- Accept a folder drop and hash every file in it.
- Show which game pages a matched build belongs to and a one-click
  "I downloaded this, what next" link into the setup steps.
- A shareable result URL (`/verify?sha256=...`) so people can paste proof
  into a thread.

## 7. Light theme

The site is dark only. Add a light theme driven by `prefers-color-scheme`
with a manual toggle in the footer. All colors already come from tokens in
`globals.css`, so this is mostly a second token set and a test pass.

## 8. Motion and feedback

- Replace the one-shot fade-up with no animation on navigation between
  catalog pages (it fires on every page and gets old).
- Toast on copy instead of the inline "Copied" label.
- A progress state on the Download button while the browser starts the
  download, since large zips take a beat to begin.

## Out of scope

User accounts, comments, ratings, download counts and anything that needs a
database. The site stays static.

## Process

Each numbered item is one branch and one pull request with a Vercel preview
link. Item 0 first; then 1 and 2 together since they share the card and
filter code; then 3 and 5 together since they share the game page; the rest
as approved.
