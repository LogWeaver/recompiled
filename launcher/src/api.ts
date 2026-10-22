import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  AppInfo,
  Build,
  DownloadResult,
  FingerprintResult,
  InstallInfo,
  Launched,
  Progress,
  RemoteCatalog,
} from "./types";

export const appInfo = () => invoke<AppInfo>("app_info");

/** Download https://recompiled.gg/catalog.json (validated and cached by the Rust side). */
export const fetchCatalog = (url?: string) => invoke<RemoteCatalog>("fetch_catalog", { url });

/** The catalog from the last successful fetch, or null. */
export const cachedCatalog = () => invoke<RemoteCatalog | null>("cached_catalog");

export const listInstalled = () => invoke<InstallInfo[]>("list_installed");

export const getInstallState = (slug: string) =>
  invoke<InstallInfo | null>("get_install_state", { slug });

export function downloadBuild(slug: string, build: Build) {
  return invoke<DownloadResult>("download_build", {
    slug,
    url: build.url,
    assetName: build.assetName,
    expectedSha256: build.sha256 ?? "",
    size: build.size,
  });
}

export const cancelDownload = (slug: string) => invoke<void>("cancel_download", { slug });

export const deleteDownload = (slug: string, assetName: string) =>
  invoke<void>("delete_download", { slug, assetName });

export function installBuild(slug: string, archivePath: string, tag: string, build: Build) {
  return invoke<InstallInfo>("install_build", {
    slug,
    archivePath,
    tag,
    assetName: build.assetName,
    sha256: build.sha256 ?? "",
    platform: build.platform,
  });
}

export const uninstallGame = (slug: string) => invoke<void>("uninstall_game", { slug });

export const fingerprintFile = (slug: string, path: string, algorithms: string[]) =>
  invoke<FingerprintResult>("fingerprint_file", { slug, path, algorithms });

export const placeGameFile = (slug: string, source: string, relativeTarget: string) =>
  invoke<string>("place_game_file", { slug, source, relativeTarget });

export const launchGame = (slug: string, exePath: string, args: string[] = []) =>
  invoke<Launched>("launch_game", { slug, exePath, args });

export const openFolder = (path: string) => invoke<void>("open_folder", { path });

export function onProgress(slug: string, cb: (p: Progress) => void): Promise<UnlistenFn> {
  return listen<Progress>("progress", (e) => {
    if (e.payload.slug === slug) cb(e.payload);
  });
}
