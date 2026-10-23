# Launch checklist

What has to be true before recompiled.gg is announced anywhere, and the
announcement itself. Items marked **you** need an account only the owner has.

## Gate: must be done before announcing

1. **Make the repository public** (**you**). The How it works page, the
   README and `llms.txt` all say the lockfile lives in an open-source
   repository, and the Verify page's whole argument is that anyone can audit
   the hashes. While `LogWeaver/recompiled` is private that is untrue, and
   the "Report a problem" and "Source" links in the footer lead to a 404 for
   everyone but you. Settings, General, Danger Zone, Change visibility.
2. **Set `VIRUSTOTAL_API_KEY`** (**you**). Without it the daily refresh fails
   by design and no new release ever reaches the catalog. Free key from a
   virustotal.com account; Settings, Secrets and variables, Actions. Then
   run the "Refresh lockfile" workflow once by hand and confirm it opens a
   pull request or reports no changes.
3. **Create the `legal@recompiled.gg` mailbox** (**you**). The legal page
   names it as the takedown contact. Namecheap offers free email forwarding
   for the domain: Domain List, Manage, Redirect Email. Forward it to an
   inbox you read.
4. **Provision the mirror bucket** (**you**, strongly recommended). Without
   it every download depends on GitHub serving the release forever. Any
   S3-compatible bucket works; Cloudflare R2 has no egress fees. Set the
   `MIRROR_*` secrets the README describes and run the mirror workflow once.
5. **Register the site with search engines** (**you**). Google Search
   Console and Bing Webmaster Tools, verified through a DNS record at
   Namecheap, then submit `https://recompiled.gg/sitemap.xml`. Nothing ranks
   until this is done.
6. **Enable Vercel Web Analytics** (**you**). The site already includes the
   script; it records nothing until the toggle is on in the Vercel project
   (Analytics tab). This is the only way to know what people download.

## Done on the site side

- Every sitemap URL returns 200 (128 at last crawl), no console errors on
  the home, game, patch and How it works pages.
- Legal page at `/legal`: what is hosted, what is not, trademarks, takedown
  contact, maintainer delisting, privacy, no warranty. Linked in the footer.
- Report-a-problem path: GitHub issue forms for a hash mismatch, a wrong
  page, and a new entry suggestion, plus a pull request template. Linked in
  the footer.
- Verify page recognises hashes from earlier releases kept in the lockfile
  history and labels them as such.
- Cookie-free analytics script in place.
- Brand mark, favicon, share image, structured data, `llms.txt`, sitemap.

## Decide before launch

- **The launcher.** The home page has a download panel that says "not yet
  tagged". Either push `launcher-v0.1.0` so a Windows build exists (macOS
  and Linux builds are untested) or leave the panel as is; it is honest
  either way. A launch without the launcher is simpler to support.
- **Unaudited entries.** Project Reclaimer is the only closed-source
  listing. Expect it to be the first thing a skeptical reader points at; the
  badge and callout are the answer.

## Where to announce, in order

1. **The upstream projects' Discords and forums**, as a courtesy before
   anything public: one message per project saying their project is listed,
   linking the page and the Verify page, and asking them to tell you if
   anything on it is wrong. This is the cheapest goodwill available and some
   will pin it.
2. **r/emulation, r/EmuDev, r/Games (self-post), r/pcgaming**, and the game
   subreddits with active decomp communities (r/zelda, r/SonicTheHedgehog,
   r/n64). Lead with the problem, not the site.
3. **Hacker News** as a Show HN. The audience will read the How it works
   page first and argue about the trust model; that is the point.
4. **Twitter/X, Bluesky, Mastodon** with the share image.

## Announcement draft

**Title:** Recompiled: verified downloads for decompiled and recompiled games

Every month another classic gets a native PC port through decompilation or
static recompilation: Ocarina of Time, Majora's Mask, Perfect Dark, Sonic
Unleashed, Mario Kart 64, Star Fox 64. Each lives on its own GitHub, with its
own release format and its own "where do I put my ROM" ritual, and the first
Google result for "<project> download" is usually a mirror nobody vouches
for.

Recompiled is one catalog for all of them, with one rule and one trust
model. Every download is the project's own GitHub release, pinned to a
SHA-256 in a public lockfile. Drop the file you downloaded on the Verify
page and your browser hashes it locally and tells you exactly which project,
version and platform it is, or that it is not something we recognise. Each
game page says precisely which ROM revisions the port supports, with
fingerprints taken from the project's own docs, and can check your dump
without uploading it.

It hosts no ROMs, no disc images, no firmware, no keys, and links to none.
You bring your own copy of the game; that is the whole model, and it is the
same model that keeps the upstream projects alive.

27 ports, 12 emulators and a handful of browser-applied ROM hacks today.
The catalog, the lockfile and the verification script are open source, and
new upstream releases land as reviewed pull requests, never automatically.

https://recompiled.gg

## After launch, first week

- Watch the hash-mismatch issues. The first real one is the whole story.
- Read Search Console for the "project + download" queries and fix titles
  that do not match how people actually search.
- Reply to every maintainer who responds; add donate links where they give
  them.
