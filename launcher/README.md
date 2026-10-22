# Recompiled Launcher

Phase 2 of the Recompiled roadmap: a small Tauri 2 desktop app that turns a
catalog entry into one action. Download the pinned release, verify it, extract
it, check the player's own game data, launch the port, and offer updates when
the catalog pins a newer release.

The launcher follows the same rules as the catalog site:

- It only ever downloads upstream GitHub release assets listed in
  `catalog/lock/*.json`, and only keeps a download whose SHA-256 equals the
  pinned value. The hash is computed while the bytes arrive; on a mismatch the
  partial file is deleted and nothing is extracted.
- It never downloads, links to or copies game data, except into the port's own
  install folder when that port's documented setup requires the file there
  (Perfect Dark's `data/pd.<rev>.z64`, sm64coopdx's `baserom.us.z64`,
  DevilutionX's `DIABDAT.MPQ`, Sonic Mania's `Data.rsdk`). Ports that ask for
  the ROM themselves (Ship of Harkinian, 2 Ship, Zelda 64: Recompiled, Starship,
  Spaghetti Kart) are simply launched, and the player is told which file to pick.
- ROM fingerprints (SHA-1 or MD5, whatever upstream publishes) are computed
  locally on the file where it is.

## Layout

```
launcher/
  src/                      React + TypeScript frontend (Vite)
    catalog.ts              Bundles ../../catalog/games and ../../catalog/lock at build time,
                            and loads the live catalog from recompiled.gg on startup
    ports.ts                Per-port knowledge: executable to start, how the port takes its ROM
    api.ts                  Typed wrappers around the Rust commands
    updater.ts              Self-update state machine on top of the Tauri updater plugin
    components/GameList.tsx Searchable grid with installed / update badges
    components/GameScreen.tsx  1. verified build  2. your game data  3. play
    components/UpdateBanner.tsx  "Launcher update available" prompt
  src-tauri/src/
    catalog.rs              Fetch, validate and cache https://recompiled.gg/catalog.json
    download.rs             Streaming download + SHA-256, GitHub-only URLs, cancel
    install.rs              Re-hash, extract (zip everywhere; tar.gz / tar.xz on Linux and macOS),
                            install manifest (.recompiled.json), executable discovery, uninstall
    rom.rs                  Fingerprint a file (SHA-1 / MD5 / SHA-256 in one pass), place a file
    launch.rs               Start the port, open folders, app paths
    hashing.rs, paths.rs, progress.rs
  src-tauri/tauri.conf.json Product name, version, bundle targets, updater endpoint + public key
```

Data lives under the per-user local data directory
(`%LOCALAPPDATA%\dev.recompiled.launcher` on Windows): `downloads/<slug>/` for
verified assets, `games/<slug>/` for installs, and `catalog.json` for the last
catalog fetched from the site. Updates extract over the existing folder, so
saves and already-extracted `.o2r` files survive.

## The catalog: bundled and live

The frontend inlines every `catalog/games/*.json` and
`catalog/lock/games/*.json` at build time (Vite `import.meta.glob`), so the app
works offline and the hashes it ships with are exactly the committed ones.

On startup it also calls `fetch_catalog`, which downloads
`https://recompiled.gg/catalog.json` (the site's export of the same files,
`src/app/catalog.json/route.ts`), checks the envelope (`schemaVersion: 1`,
valid slugs, locks with a release tag and a builds array), and keeps the last
good copy on disk. The UI uses, in order: the live catalog, the cached one,
the bundled one, and shows which in the top bar ("live catalog" in green,
otherwise amber with the reason in the tooltip). The effect: when the daily
lockfile refresh pins a new upstream release and the site deploys, every
installed launcher offers it on next start, without a launcher release.

What this does not loosen: the Rust side still accepts catalog data only from
`recompiled.gg` over HTTPS, and `download.rs` still refuses any build whose
URL is not an upstream GitHub release asset or that has no pinned SHA-256. A
bad catalog can at most point at a different upstream asset, which then has to
match the hash it claims.

For local testing a debug build also accepts a loopback catalog URL:

```bash
# in the repo root
npm run dev                                   # site on http://localhost:3000
# in launcher/
VITE_CATALOG_URL=http://127.0.0.1:3000/catalog.json npm run tauri dev
```

## Self-update

The Tauri updater plugin is enabled (`plugins.updater` in `tauri.conf.json`).
On startup, a second after the window opens, the launcher fetches
`https://github.com/LogWeaver/recompiled/releases/latest/download/latest.json`
and compares the manifest version with its own. A newer version shows the
banner "Launcher update available" with the release notes and two buttons:
**Install and restart** downloads the package, verifies its minisign signature
against the public key compiled into the app (`plugins.updater.pubkey`), runs
the installer (Windows: NSIS in passive mode; macOS: replaces the `.app`;
Linux: replaces the AppImage) and restarts; **Later** hides it until the next
start. **Check for updates** in the top bar runs the same check by hand and
also reports "up to date" or the failure.

An automatic check that fails (offline, or no release published yet, in which
case the endpoint is a 404) stays silent.

The Windows portable zip and the `.deb` do not self-update: the updater only
replaces what an installer or AppImage put in place. Portable users fetch new
versions from the site.

### Demonstrating the prompt against a local manifest

Updates must come from HTTPS, so point a *debug* build at a loopback server
with a config override, which is the only place the insecure flag is allowed:

```bash
# serve a manifest claiming a newer version
mkdir demo && cd demo
cat > latest.json <<'EOF'
{ "version": "0.2.0", "notes": "demo", "pub_date": "2026-10-22T12:00:00Z",
  "platforms": { "windows-x86_64": { "signature": "cGxhY2Vob2xkZXI=",
    "url": "http://127.0.0.1:8765/Recompiled-Launcher_0.2.0_x64-setup.exe" } } }
EOF
cat > demo.conf.json <<'EOF'
{ "plugins": { "updater": { "endpoints": ["http://127.0.0.1:8765/latest.json"],
  "dangerousInsecureTransportProtocol": true } } }
EOF
python -m http.server 8765 &
cd ../launcher && npm run tauri dev -- --config ../demo/demo.conf.json
```

The banner appears on start. Pressing **Install and restart** fetches the
URL and rejects the placeholder signature, which is the point: nothing
unsigned ever installs.

## Building and running

Requirements: Node 22, Rust (stable, MSVC target on Windows), and the platform
prerequisites from <https://tauri.app/start/prerequisites/>. On this machine
Rust was installed with rustup into `%USERPROFILE%\.cargo` and the Visual
Studio 2022 Build Tools (C++ workload) with winget; both are on the user PATH
for new shells.

```bash
cd launcher
npm install
npm run tauri dev      # dev build with hot reload
npm run tauri build    # installer / bundle under src-tauri/target/release/bundle
```

`tauri build` signs the updater artifacts, so it needs the private key:

```bash
export TAURI_SIGNING_PRIVATE_KEY=~/.tauri/recompiled-launcher.key   # path or key text
export TAURI_SIGNING_PRIVATE_KEY_PASSWORD=""                        # the key's password
npm run tauri build -- --bundles nsis                               # Windows
```

Bundle targets in `tauri.conf.json` are `nsis`, `app`, `dmg`, `appimage`,
`deb`; each platform builds the ones it can and the release workflow passes
`--bundles` explicitly. On Windows the output is
`src-tauri/target/release/bundle/nsis/Recompiled Launcher_<version>_x64-setup.exe`
plus its `.sig`.

## Releasing

Releases are built by `.github/workflows/launcher-release.yml` and published as
a **draft** GitHub release; the owner publishes it. Nothing reaches installed
launchers before that, because the updater reads
`releases/latest/download/latest.json`, which only resolves published,
non-prerelease releases.

One-time setup:

1. Generate the updater keypair (minisign) and keep the private key out of the
   repository:

   ```bash
   cd launcher
   npm run tauri signer generate -- -w ~/.tauri/recompiled-launcher.key
   ```

   Put the contents of `recompiled-launcher.key.pub` in
   `plugins.updater.pubkey` in `src-tauri/tauri.conf.json` (the file already
   holds the key generated on 2026-10-22 on this machine, whose private half
   is `C:\Users\coolr\.tauri\recompiled-launcher.key` with no password; it can
   be replaced freely until the first release is published, after which the
   private key must never change or installed launchers stop accepting
   updates). Losing the private key means a fresh keypair and a manual
   reinstall for every user.
2. Add repository secrets `TAURI_SIGNING_PRIVATE_KEY` (the private key file's
   contents) and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` (empty string if the key
   has none; the secret must still exist).
3. The release assets and `latest.json` must be publicly downloadable. The
   repository is private today, so either make it public before the first
   release or publish launcher releases to a separate public repository: set
   tauri-action's `owner` / `repo` inputs, pass a token with `contents: write`
   on that repository as `GITHUB_TOKEN`, and change the updater endpoint and
   `catalog/tools/recompiled-launcher.json` to that repository.

Each release:

1. Bump `version` in `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` and
   `package.json` (keep them equal; the workflow refuses a tag that does not
   match), commit, and merge to `main`.
2. Tag and push:

   ```bash
   git tag launcher-v0.1.0
   git push origin launcher-v0.1.0
   ```

3. The workflow builds Windows (NSIS installer plus a portable zip), macOS
   (universal `.dmg`, plus the `.app.tar.gz` the updater installs) and Linux
   (AppImage and `.deb`), signs the updater artifacts, writes `latest.json`
   and uploads everything to a draft release named "Recompiled Launcher
   v0.1.0". Review the draft's asset list and publish it.
4. The daily lockfile refresh (or `npm run verify-releases -- --only
   recompiled-launcher`) now finds the release through the `tag-pattern`
   channel in `catalog/tools/recompiled-launcher.json`, pins each asset's
   SHA-256 in `catalog/lock/tools/recompiled-launcher.json` and opens the
   usual review pull request. Merging it makes the "Download the launcher"
   panel on the home page live and lets "Verify a download" recognise the
   installer. Until then the panel says the launcher is not released yet.

A dry run that builds every platform without touching releases: run the
workflow by hand (workflow_dispatch); bundles land as workflow artifacts.

Launcher releases should be the only GitHub releases in this repository, or
`releases/latest` stops meaning "latest launcher".

### OS code signing (not wired)

The updater's minisign signature proves an update came from us; it does not
stop the operating system from warning about an unsigned installer. Hooks are
marked in the workflow (`env` block of the tauri-action step). What it would
take:

- **Windows (Authenticode).** A code-signing certificate (an EV or OV
  certificate from a CA, or Azure Trusted Signing). Import the `.pfx` in a
  step before the build, then set `bundle.windows.certificateThumbprint`,
  `digestAlgorithm: "sha256"` and `timestampUrl` in `tauri.conf.json`, or
  `bundle.windows.signCommand` for a cloud signer; the Tauri CLI signs the
  executable and the NSIS installer. Without it SmartScreen shows "Windows
  protected your PC" until the installer has built reputation.
- **macOS (Developer ID + notarization).** An Apple Developer account, a
  "Developer ID Application" certificate exported as a base64 `.p12`, and an
  app-specific password. Set `APPLE_CERTIFICATE`,
  `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`,
  `APPLE_PASSWORD` and `APPLE_TEAM_ID` as secrets and uncomment them in the
  workflow; the Tauri CLI signs, submits for notarization and staples the
  ticket. Without it Gatekeeper refuses to open the app until the user
  right-clicks and chooses Open (macOS 15 requires a trip to System Settings).
- **Linux.** No OS-level signing; distribution trust comes from the pinned
  SHA-256 and the updater signature. A `.deb` repository with a GPG key would
  be the next step if apt installs are wanted.

## Manual test, Ship of Harkinian

1. Open the game, press **Download, verify and install**. The progress bar
   shows bytes and percent; the result panel shows the computed SHA-256 next to
   the pinned one and the install folder with `soh.exe`.
2. Tamper check: append a byte to
   `%LOCALAPPDATA%\dev.recompiled.launcher\downloads\ship-of-harkinian\SoH-*.zip`
   and press **Verify cached download**. The launcher reports *Rejected*, shows
   both hashes and deletes the file. The same check runs on the streaming path:
   in a debug build a loopback URL is allowed, so serving a modified zip from
   `http://127.0.0.1` and calling `download_build` with it yields `status:
   "mismatch"` and no file on disk.
3. Update check: edit `games/ship-of-harkinian/.recompiled.json` and change
   `tag` to an older value; the card shows an *Update* badge and the game
   screen a banner with a **Download update** button.
4. **Launch soh.exe** starts the port from its install folder; the port's own
   ROM picker appears.

Not covered on this machine: macOS and Linux paths (`.app` bundles, AppImage,
tar extraction) compile behind `cfg` but were not run.
