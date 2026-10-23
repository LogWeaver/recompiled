# What this is missing

An honest inventory, grouped by how much it matters. Written after the first
two days: catalog live, emulators added, hosting done, three build tasks in
flight (scan on ingest, patch support, launcher releases).

## Trust gaps: things the site implies but cannot yet prove

1. **The upstream account is the single point of failure.** A pinned hash
   proves the file matches what GitHub served at refresh time. If a
   maintainer's account is compromised and a malicious release is published,
   the daily refresh pins the malicious hash, and the only defence is the
   human reviewing the pull request. Scan on ingest (in flight) narrows this.
   **Partly closed:** where a project publishes sums or signatures for its
   binaries the verifier now checks them with a pinned key (Project
   Reclaimer's `SHA256SUMS.txt`, OpenGOAL's Tauri minisign signatures) and
   a release signed by a new key is held. Only two of 28 listed projects
   publish anything to check, so the gap is now mostly upstream's: ask the
   larger projects (Ship of Harkinian, PCSX2, DuckStation) to sign releases.
   GPG is declared in the schema but has no verifier yet.
2. **No reproducible builds.** The strongest claim possible is "we built this
   from the tagged source and got the same bytes". Not done for anything.
   Start with one project that builds cleanly in CI (sm64coopdx or
   DevilutionX) and show the badge.
3. **Downloads come from GitHub.** If GitHub rate-limits, a release is
   deleted, or a project is taken down, the catalog entry goes dead with no
   warning. **Closed in code, open in operations:** `mirror-releases.ts` and
   its workflow copy every reviewed build to an S3-compatible bucket with
   a read-back hash check and show a Mirror link beside each download. The
   bucket is not provisioned yet (`docs/mirrors.md`); until the `MIRROR_*`
   secrets exist the workflow skips, and the launcher still knows only
   GitHub.
4. **Rolling tags go stale by design.** Perfect Dark, LEGO Island, OpenJK and
   DuckStation republish under one tag, so between refreshes the live file
   can differ from the pinned hash and the verify page says "no match". The
   page should say "this project uses rolling builds; the pin is from
   <date>" rather than looking like a failure.

## Product gaps: things a player needs that are not there

5. **No way to tell which of two ports to use.** Majora's Mask has two
   entries. Nothing compares them.
6. **No compatibility or "worked for me" signal.** A static site cannot
   collect it, but it can link to each project's compatibility list and show
   the upstream issue count as a proxy.
7. **No Steam Deck or handheld guidance**, which is where a large share of
   these ports are actually played. Several projects ship SteamOS builds
   already (sm64coopdx, Zelda64Recomp). A guide and a card badge.
8. **No Android.** Many listed projects have Android builds (PPSSPP,
   DevilutionX, Fallout 2 CE, melonDS, Azahar). The schema only knows three
   platforms. Adding Android is a schema enum change and an asset rule per
   entry, and it opens an audience the site currently ignores.
9. **Release history: built, not yet populated.** The lockfile keeps the
   last 20 superseded releases in `history` and every entry has
   `/releases` and `/releases/<tag>` pages with per-build hashes. History
   starts from the next tag change, so until projects ship a release the
   pages show only the current one. Still open: the Verify page does not
   match a file against historical hashes, only current ones.
10. **Nothing for mods**, which for Ship of Harkinian and sm64coopdx is half
    the point. The same pinned-hash treatment for mod archives from GitHub
    releases is a natural extension of patch support.
11. **No "report a problem" path.** A bad hash, a dead link or a takedown
    has no inbox. A GitHub issue template per entry, linked from each page,
    costs nothing.

## Catalog gaps

12. **Thin outside N64 and Sonic.** `docs/candidates.md` has the list.
13. **Non-GitHub releases are unsupported.** Dolphin, DXX-Rebirth and OpenXcom
    all publish elsewhere. The verifier needs a second source type: a URL
    plus a published checksum file.
14. **Fingerprints are hand-copied.** They cite the source, but a change
    upstream (a newly supported revision) is invisible until someone looks.
    The refresh job could diff the cited source file and flag changes.

## Operational gaps

15. **No monitoring of takedowns.** The policy promises same-day delisting
    but nothing watches for a repo going 404 or a DMCA notice. The daily
    refresh already fails on a missing repo; turn that failure into an alert
    and a draft delisting pull request.
16. **No analytics at all.** There is no way to know which pages or builds
    anyone uses. Vercel Analytics or a privacy-preserving alternative, with
    download-button events.
17. **Only one person can merge.** The lockfile pull requests need a second
    reviewer eventually, or at least a documented review checklist, which the
    PR body now carries.
18. **No status page.** Players cannot tell "the site is fine, GitHub is
    down" from "the site is broken".

## Legal and community gaps

19. **No legal page.** A short page stating what is hosted, what is not, how
    takedown requests are handled, and the delisting policy. This protects the
    project and is itself a trust signal.
20. **No credit flowing upstream.** Every page links the project, but there
    is no donate link, no maintainer names, no "support this project". These
    teams are the entire supply chain.
21. **No contribution path.** Adding an entry is documented in the README,
    but there is no issue template, pull request template or entry checklist.
    The catalog will only scale if other people can add to it.
22. **No presence where the players are.** The Harbour Masters, Zelda64Recomp
    and sm64coopdx Discords and the r/emulation style subreddits are where
    "is this download safe" gets asked daily. One pinned message in each,
    pointing at the verify page, is worth more than any amount of SEO.

## Ordering

If only three things get done next: provision the mirror bucket and ask
upstream projects to sign releases (1 and 3), release pages (9), and the
Tier 1 catalog expansion (12). Those are the ones that change what the site can honestly claim and how
many people find it.
