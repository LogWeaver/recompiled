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
    catalog.ts              Bundles ../../catalog/games and ../../catalog/lock at build time
    ports.ts                Per-port knowledge: executable to start, how the port takes its ROM
    api.ts                  Typed wrappers around the Rust commands
    components/GameList.tsx Searchable grid with installed / update badges
    components/GameScreen.tsx  1. verified build  2. your game data  3. play
  src-tauri/src/
    download.rs             Streaming download + SHA-256, GitHub-only URLs, cancel
    install.rs              Re-hash, extract (zip everywhere; tar.gz / tar.xz on Linux and macOS),
                            install manifest (.recompiled.json), executable discovery, uninstall
    rom.rs                  Fingerprint a file (SHA-1 / MD5 / SHA-256 in one pass), place a file
    launch.rs               Start the port, open folders, app paths
    hashing.rs, paths.rs, progress.rs
```

Data lives under the per-user local data directory
(`%LOCALAPPDATA%\dev.recompiled.launcher` on Windows): `downloads/<slug>/` for
verified assets and `games/<slug>/` for installs. Updates extract over the
existing folder, so saves and already-extracted `.o2r` files survive.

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

The catalog is read from `../catalog` at build time (Vite `import.meta.glob`),
so a lockfile change needs a frontend rebuild (or a dev-server reload) to show up.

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
