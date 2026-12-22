# Recompiled

**Verified, safe, one-click downloads for decompiled and recompiled games.**
Lives at [recompiled.gg](https://recompiled.gg).

The decompilation scene is producing native PC ports of classic games at a pace nobody predicted: Ship of Harkinian, 2 Ship 2 Harkinian, Zelda 64: Recompiled, Starship, Spaghetti Kart, Sonic Unleashed Recompiled, Perfect Dark, the RSDK Sonic decomps, LEGO Island, OpenGOAL, and more every month. Each one lives on its own GitHub, ships its own release format, and has its own "where do I put my ROM" ritual. Players bounce between Discord pins, wikis, and sketchy mirror sites.

This project is the layer on top: **one catalog, one trust model, one download button.**

## What this is (and is not)

Every project we list follows the same legal shape: the port code is open source and contains none of the original game's copyrighted assets. The player supplies their own legally obtained ROM or game files, and the port extracts assets from it locally. That is what keeps these projects alive while others (re3, Portal 64) were taken down.

We follow exactly that model and never cross it:

- **We distribute port binaries only**, mirrored from the upstream project's official releases, plus the patch files that ROM hack and translation authors publish as releases. Never ROMs, never ISOs, never extracted asset archives, never "pre-patched" bundles.
- **We fingerprint the player's own files locally.** The player picks their ROM; we hash it in the browser or launcher and tell them whether it is a version the port supports. The file never leaves their machine.
- **We never link to sources for game data.** Game pages say what you need and how to check it, nothing more.

## The trust model

"Verified" has a precise meaning here, not a badge:

1. **Provenance.** Every build in the catalog points at a specific upstream GitHub release asset: repo, tag, asset name, and the upstream URL.
2. **Pinned hash.** A verification job fetches each release, records the SHA-256 of every platform asset (using GitHub's asset digest, or by downloading and hashing when none is published), and writes it to a lockfile committed in this repo. The site serves hashes from the lockfile, never live.
3. **Reproducible check.** Players can drop a downloaded file onto the "Verify a download" page and the browser hashes it with Web Crypto and compares. Nothing uploads.
4. **Scan on ingest.** Every new asset hash is checked against VirusTotal before the site will link it, and the verdict is recorded next to the hash in the lockfile. A build is held in quarantine until it is known clean (details below), so a compromised upstream account cannot push malware straight to players.
5. **Change review.** Lockfile updates land as pull requests, so a new upstream release is reviewed by a human before the catalog advertises it. The pull request table shows each entry's scan verdicts, and a flagged build is called out.

### Scanning and quarantine

`scripts/scan-releases.ts` runs in the daily refresh right after `verify-releases`. For every build whose hash has no verdict yet it looks the SHA-256 up on VirusTotal (`GET /files/{hash}`); if VirusTotal has never seen the file, the script downloads the pinned asset, confirms it still hashes to the lockfile value, and uploads it. The result is stored on the build as `scan`:

| Verdict | Meaning | On the site |
| --- | --- | --- |
| `clean` | Analysis complete, no engine reported malicious or suspicious | Released: download button, "Scanned clean" badge with a link to the report |
| `pending` | Analysis queued, file too large for the key tier to upload, or the API was unreachable; `note` says which | Quarantined: shown with "Scanning, released in N hours" and no download button. Released once the scan has been pending for 72 hours with zero detections. A pending build that any engine has flagged stays held until the analysis completes |
| `suspicious` | Analysis complete, one to four engines flagged the file | Released with a warning: download button, "Flagged by N of M engines" badge, a plain-language note and a link to the report |
| `malicious` | Five or more engines flagged the file (`WITHHOLD_AT` in `scripts/virustotal.ts`) | Hidden: not listed, not in the verify index; the page says a build was withheld and why |

The 72-hour window counts from `scannedAt`, which a daily re-check leaves alone while the verdict is unchanged, so a file stuck in "pending" is not reset every morning. A scan belongs to exact bytes: `verify-releases` carries it forward while the hash is unchanged and drops it when upstream re-uploads an asset, which sends the new bytes through the scan again.

Honest limits. The VirusTotal public API takes files up to 32 MB directly and up to 650 MB through its upload-URL route, which not every key tier may use; a file the key cannot upload is recorded as `pending` with a note and is only ever looked up by hash, so for it the window is a delay, not a scan. A clean verdict is a snapshot of what today's engines say, not a proof. Builds pinned before scanning went live carry no `scan` field: they are shown as released with a "Not scanned yet" note, and the next refresh scans them.

Setup: create a VirusTotal API key (a free public key is enough; it allows 4 requests a minute and 500 a day, and the script paces itself) and add it as the repository secret `VIRUSTOTAL_API_KEY`. The refresh job fails, and opens no pull request, when the secret is missing, so no build can be promoted unscanned. Locally, `npm run scan-releases -- --dry-run` prints what would be looked up and uploaded without touching the network.
6. **Upstream attestation.** Where a project publishes its own checksums or signatures for its binaries, the verifier checks the pinned hash against them too, so the pin is confirmed by two sources: GitHub's digest and the project's own statement. A build that passes shows "Matches upstream SHA256SUMS" or "Signed by upstream" next to its hash.
7. **Mirrors.** Once a hash has been reviewed and merged, the build is copied to object storage we control and the copy is hashed again before its URL is recorded. The upstream release stays the primary link; the mirror is offered beside it, with the same hash, so a deleted release or a GitHub outage does not take the download with it.

### Mirrors

`scripts/mirror-releases.ts` walks `catalog/lock`, and for every build with
a pinned SHA-256 stores the file in an S3-compatible bucket (Cloudflare R2
or AWS S3) under `<kind>s/<slug>/<tag>/<assetName>`, then writes
`mirrorUrl` on the build. It is deliberately strict:

- The upstream bytes are hashed while downloading; anything that does not
  match the pin is never uploaded.
- After the upload the object is read back and hashed again; a mismatch
  deletes it and fails the run.
- An object already present with the right size is left alone, so re-runs
  are no-ops and old releases stay in the bucket when the pin moves on.
- A build without a pinned hash is never mirrored, nor is one the malware
  scan flagged, and a mirror URL is dropped by the verifier the moment the
  build's hash changes.

`.github/workflows/mirror-releases.yml` runs it on every push to `main` that
touches `catalog/lock`, which is to say after a lockfile pull request has
been reviewed and merged. That ordering is the point: nothing reaches the
mirror before a person has approved its hash. The recorded URLs come back
as a `bot/mirror-urls` pull request, like the refresh. Until the `MIRROR_*`
secrets exist the workflow skips with a notice; [`docs/mirrors.md`](docs/mirrors.md)
has the bucket setup and a local mock for trying it without one.

### Attestation

A project entry may declare `project.attestation`:

```json
"attestation": { "kind": "sha256sums", "assetPattern": "^SHA256SUMS\\.txt$" }
"attestation": { "kind": "minisign", "assetPattern": "\\.sig$", "publicKey": "RW..." }
```

- `sha256sums`: the named file is fetched from the pinned release and each
  build's SHA-256 must equal its line. Project Reclaimer publishes one.
- `minisign`: each build must have a signature file beside it (`<asset>.minisig`,
  or the `.sig` the Tauri updater emits, which is the same format wrapped in
  base64). The signature is verified with Node's own Ed25519 and BLAKE2b, no
  third-party code. The OpenGOAL launcher is signed this way.
- `gpg`: accepted by the schema but not verifiable yet (Node has no OpenPGP
  support and the only mature JavaScript implementation is LGPL). Declaring it
  fails the refresh with a message saying so, rather than silently passing.

The key is pinned in the entry. A release signed by any other key fails the
refresh with the new key id in the message, and nothing is written until a
human has confirmed the new key with the project and updated the entry. A
build whose hash disagrees with the upstream sums or signature is likewise a
hard failure: the lockfile is left untouched and the script exits non-zero,
so the daily pull request is never opened with a contradicted hash. An asset
upstream simply did not sign (OpenGOAL's macOS images, for example) stays
pinned but is shown without the attestation line.

Only projects that publish sums or signatures for their binaries declare an
attestation. Azahar, for instance, publishes a checksum only for its source
tarball, so it declares none.

## Architecture

```
gaming platform v1/
  src/
    app/               Next.js catalog site (App Router, TypeScript, Tailwind)
      page.tsx           Home: hero, stats, searchable catalog grid
      games/[slug]/      Game page: about, requirements + ROM check, setup, downloads, FAQ
      games/[slug]/releases/  Release history with per-build hashes; one page per tag
      patches/[slug]/    Patch page: base game fingerprints, in-browser patcher
      verify/            Hash any downloaded file locally and match it to the catalog
      how-it-works/      The trust model, in plain language
    components/        Cards, download panel, ROM checker, patch applier, dropzone, hash display
    lib/
      catalog.ts         Server-side loader for games + lockfiles (sync, so pages prerender)
      hash.ts            Browser-side MD5/SHA-1/SHA-256/CRC32 via hash-wasm, chunked, never uploads
      patch.ts           IPS, UPS and BPS patching in plain TypeScript, with CRC32 checks
      zip.ts             Minimal zip reader for authors who ship their patch inside a zip
      release-state.ts   The quarantine rule: released, quarantined or hidden per build
      format.ts          Labels and formatting helpers
      catalog.json/      The catalog as JSON (games, emulators, tools with their lockfiles) for the launcher
  catalog/
    schema.ts          Zod schema for game, emulator, patch and tool entries and their lockfiles
    games/*.json       One hand-maintained entry per port (what it is, upstream, requirements)
    emulators/*.json   One hand-maintained entry per emulator (systems, upstream, requirements)
    patches/*.json     One hand-maintained entry per ROM hack or translation (base game, author, format)
    tools/*.json       Software this project publishes itself (the launcher), pinned the same way
    lock/games/        Machine-written: per-port pinned release, asset hashes, sizes
    lock/emulators/    Same, per emulator
    lock/patches/      Same, per patch, plus the checksums the patch itself carries
    lock/tools/        Same, per tool (absent until the first launcher release is published)
  scripts/
    verify-releases.ts Pulls upstream releases and writes the lockfile
    scan-releases.ts   Scans new builds on VirusTotal and records the verdict
    virustotal.ts      API client and verdict logic, shared with the tests
  tests/               node --test suites for the patch formats, the zip reader, the scan client and the quarantine rule
  launcher/            (Phase 2) Tauri desktop app: download, verify, ROM check, extract, play
```

### Phase 1: the catalog site (this repo today)

- Browse by platform of origin (N64, PS1, PS2, Xbox 360, PC) and by project maturity.
- Game page: what it is, upstream project and license, the exact game data you need, a verified download per OS with hash and size, and plain-language setup steps.
- "Verify a download" page: hash any file locally and match it against the catalog.
- "Check your ROM" on each game page: hash your own ROM locally and see whether this port supports that revision.

### Phase 2: the launcher

A small Tauri desktop app that turns the game page into a single action: download the verified build, confirm the hash, ask for the ROM, confirm its fingerprint, run the port's extractor, launch. Also handles updates (new lockfile entry appears, launcher offers it).

It lives in [`launcher/`](launcher/README.md). It bundles the same `catalog/` files at build time and refreshes them from `/catalog.json` on startup, so a new lockfile entry reaches installed launchers without a launcher release. The launcher updates itself from signed GitHub releases (`launcher-v*` tags, built by `.github/workflows/launcher-release.yml`), and the site offers it on the home page through a `tools` catalog entry pinned exactly like a port. Run it with `cd launcher && npm run tauri dev` (needs Rust and the Tauri prerequisites); the release procedure is in its README.

### Phase 3: community and distribution

Mirrors and upstream attestation are in (see the trust model above). Still to come: reproducible builds for the projects that build cleanly in CI, mod catalogs per game (Ship of Harkinian's mod ecosystem alone justifies this) on top of the patch catalog that exists today, per-game compatibility reports, and creator pages so the upstream teams get credit and donations.

## Catalog policy

A project is listed when all of the following hold:

- It distributes no copyrighted game data and requires the player's own copy.
- It produces a playable build (not just a matching decompilation that outputs a ROM).
- Binaries are published as upstream releases we can pin, or we build them ourselves from a tagged commit in CI (planned).
- It has not been the subject of a takedown. If one happens, the entry is delisted the same day.

Open source is the norm and is part of what "safe" means. A closed-source
community launcher (for example Project Reclaimer for Halo 3) may be listed
when it meets every rule above; its entry sets `project.sourceAccess` to
`"closed"` and the site shows an **Unaudited** badge on the card, the page and
in `llms.txt`. The hash pin still applies; the badge says the code cannot be
reviewed.

**Emulators** are listed under the same rule plus one more: the emulator ships
no console firmware, BIOS images or decryption keys and does not download
them. Pages state which of those a system needs; they come from hardware the
player owns. An emulator shut down by a rights holder (Yuzu, Ryujinx) is not
listed, nor are forks of it.

**Patches and ROM hacks** (including fan translations) are listed when two
things are true: the patch is published by its author as a pinnable release
artifact (a GitHub release asset; the schema has no URL field, so nothing else
can be pinned), and the site applies it in the browser against a base ROM the
player supplies, whose fingerprint must match the base the author documents.
The patch is checked against its pinned SHA-256, applied in memory, and the
result is only ever the player's own download. No pre-patched file is created
or stored on our side. IPS, UPS and BPS are applied today; xdelta entries are
accepted by the schema but shown as "not yet supported" until a maintained,
permissively licensed WebAssembly decoder exists (the npm packages checked in
October 2026 are either unmaintained or encoder-only). Hacks shared only
through file-sharing links are not listed, whatever their popularity.

One practical note: GitHub does not send CORS headers on release asset
downloads, so a browser cannot fetch the patch directly. The patcher tries,
then falls back to asking the player to download the file from the release
and drop it in; it is verified against the pinned SHA-256 either way.

## Development

Requires Node 22. On this machine it was installed with fnm (Fast Node
Manager) and lives at `%APPDATA%\fnm\node-versions\v22.23.4\installation`.
It is not on the PATH of a fresh shell yet. To fix that permanently, add this
line to your PowerShell profile (`notepad $PROFILE`):

```powershell
fnm env --use-on-cd | Out-String | Invoke-Expression
```

Then, from the project root:

```bash
npm install
npm run verify-releases   # refresh catalog/lock from upstream GitHub releases
npm run typecheck
npm run lint
npm test                  # patch-format and zip-reader unit tests (node --test via tsx)
npm run dev               # start the catalog site on http://localhost:3000
npm run build             # production build; every page prerenders statically
```

The `verify-releases` script downloads assets that GitHub publishes without a
digest (a few hundred MB on a fresh run) so it can hash them itself. Pass
`--no-download` to skip that, or `--only <slug-prefix>` to refresh one game.
A lockfile is only rewritten when a release, asset, or hash changed (not for a
new `checkedAt` or star count), and when a pinned tag changes the script ends
with one line, `release-changes: [{"slug":"...","from":"...","to":"..."}]`.

When the pinned tag changes, the previous release and its builds are pushed
onto the lockfile's `history` array (newest first, at most 20), so the hashes
of a release that upstream has moved past stay on the site. Each entry has a
release history page at `/games/<slug>/releases` (or `/emulators/<slug>/releases`)
and one page per release under `/releases/<tag>`. History starts from the
first tag change after this was added; nothing is back-filled.

Every game and emulator page ends with a short FAQ ("Is the download safe?",
"Is it legal?", "Do I need the original game?") generated from the entry and
emitted as `FAQPage` JSON-LD. An entry can append its own questions in an
optional `faq` array of `{ "q", "a" }` objects; see
`catalog/games/ship-of-harkinian.json` for an example.

### Continuous integration

Four GitHub Actions workflows live in `.github/workflows/`. Three keep the lockfile honest:

- **`ci.yml`** runs on every push and pull request: `npm ci`, typecheck, lint,
  tests, build, then `npm run verify-releases -- --no-download`. That last step fails
  if a game entry does not parse or an asset rule no longer matches any file in
  the upstream release, so a renamed upstream asset is caught before it ships.
- **`refresh-lockfile.yml`** runs daily (and on manual dispatch) with downloads
  enabled, so assets without a GitHub digest are hashed. If `catalog/lock`
  changed, it opens or updates a single pull request on the
  `bot/lockfile-refresh` branch whose body lists each changed game with its old
  and new release tag, and flags a hash that changed under an unchanged tag.
  That pull request is the human review step from the trust model above; it is
  never merged automatically.
- **`mirror-releases.yml`** runs when a push to `main` changes `catalog/lock`,
  so only after that review. It copies every newly pinned build to the
  mirror bucket and opens a `bot/mirror-urls` pull request with the URLs.
  It needs the `MIRROR_*` secrets from `docs/mirrors.md` and skips with a
  notice until they exist.

The fourth, **`launcher-release.yml`**, builds and signs the desktop launcher
for Windows, macOS and Linux when a `launcher-v<version>` tag is pushed and
uploads it to a draft GitHub release together with the updater manifest. See
[`launcher/README.md`](launcher/README.md#releasing) for the secrets it needs
and the release procedure.

One-time repository setup: under Settings, Actions, General, allow GitHub
Actions to create pull requests. Pull requests opened with the default token do
not trigger `ci.yml`; to have CI run on them, add a `LOCKFILE_BOT_TOKEN`
secret (a PAT or app token with contents and pull-requests write) and the
workflow will use it instead.

### Hosting

The site is hosted on Vercel (project `recompiled`, team `surmount-ai`) and
served at recompiled.gg. Every push to `main` deploys to production; pull
requests get preview deployments. `.vercelignore` keeps the launcher out of
the upload. To deploy by hand from this machine, run the Vercel CLI in your
own terminal, not a sandboxed tool shell, since its login lives in your
profile.

### Search and answer engines

`docs/growth.md` holds the positioning, the query classes the site targets,
what is built (sitemap, robots, JSON-LD, `llms.txt`, Open Graph) and what
comes next. Rule one there: never chase ROM queries.

## Adding a game, emulator or patch

1. Create `catalog/games/<slug>.json` (or `catalog/emulators/<slug>.json`,
   or `catalog/patches/<slug>.json`) following `catalog/schema.ts`. Take ROM
   fingerprints only from the upstream project's own docs and record where
   they came from in `fingerprintSource`. The `release` channel is `latest`
   by default; `prerelease`, a fixed `tag`, or `tag-pattern` (newest release
   whose tag matches a regular expression, used for the launcher's
   `launcher-v*` releases in a repository that may publish other things)
   are also available.
2. Run `npm run verify-releases -- --only <slug>` and check the warnings: every
   asset rule should match at least one release asset. For a patch the script
   also downloads the file, unpacks it if the rule names an `archiveEntry`
   inside a zip, confirms the format, and records the source and target
   checksums the patch carries, so the lockfile says what base it expects.
3. Commit the new entry together with the generated lockfile under
   `catalog/lock/<kind>/`.

For a patch, the base game's fingerprints must come from the author's own
documentation (a README, the notes inside the release zip, or the release
page). When the author publishes one patch per base revision, give each
fingerprint a label and point the matching asset rule's `base` at it; the
browser picks the right patch from the player's dump.
