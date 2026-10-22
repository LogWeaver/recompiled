//! Turn a verified download into an installed game folder, and describe what
//! is installed so the frontend can offer updates.

use crate::hashing::file_sha256;
use crate::paths;
use crate::progress::Reporter;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::AppHandle;

const MANIFEST: &str = ".recompiled.json";
const PLACED: &str = ".recompiled-placed.json";

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Manifest {
    pub slug: String,
    pub tag: String,
    pub asset_name: String,
    pub sha256: String,
    pub platform: String,
    pub installed_at: u64,
    /// "archive" when extracted, "file" when the asset was copied as-is.
    pub kind: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Executable {
    pub path: String,
    pub name: String,
    pub relative: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct InstallInfo {
    pub dir: String,
    pub manifest: Manifest,
    pub executables: Vec<Executable>,
    /// Relative paths of player files the ROM step placed in the folder.
    pub placed_files: Vec<String>,
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn lower(name: &str) -> String {
    name.to_ascii_lowercase()
}

fn archive_kind(name: &str) -> Option<&'static str> {
    let n = lower(name);
    if n.ends_with(".zip") {
        Some("zip")
    } else if n.ends_with(".tar.gz") || n.ends_with(".tgz") {
        Some("tar.gz")
    } else if n.ends_with(".tar.xz") || n.ends_with(".txz") {
        Some("tar.xz")
    } else {
        None
    }
}

fn extract_zip(archive: &Path, dest: &Path, rep: &mut Reporter) -> Result<(), String> {
    let file = fs::File::open(archive).map_err(|e| e.to_string())?;
    let mut zip = zip::ZipArchive::new(file).map_err(|e| format!("not a readable zip: {e}"))?;
    let total = zip.len() as u64;
    for i in 0..zip.len() {
        let mut entry = zip.by_index(i).map_err(|e| e.to_string())?;
        // enclosed_name() refuses absolute paths and `..` components (zip-slip).
        let Some(rel) = entry.enclosed_name() else {
            return Err(format!(
                "archive entry {:?} escapes the install folder",
                entry.name()
            ));
        };
        let out = dest.join(rel);
        if entry.is_dir() {
            fs::create_dir_all(&out).map_err(|e| e.to_string())?;
        } else {
            if let Some(parent) = out.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            let mut f = fs::File::create(&out)
                .map_err(|e| format!("cannot write {}: {e}", out.display()))?;
            std::io::copy(&mut entry, &mut f).map_err(|e| e.to_string())?;
            #[cfg(unix)]
            if let Some(mode) = entry.unix_mode() {
                use std::os::unix::fs::PermissionsExt;
                let _ = fs::set_permissions(&out, fs::Permissions::from_mode(mode));
            }
        }
        rep.report(i as u64 + 1, Some(total));
    }
    Ok(())
}

#[cfg(unix)]
fn extract_tar(archive: &Path, dest: &Path, kind: &str, rep: &mut Reporter) -> Result<(), String> {
    let file = fs::File::open(archive).map_err(|e| e.to_string())?;
    let reader: Box<dyn std::io::Read> = match kind {
        "tar.gz" => Box::new(flate2::read::GzDecoder::new(file)),
        "tar.xz" => Box::new(liblzma::read::XzDecoder::new(file)),
        _ => return Err("unknown tar flavour".into()),
    };
    let mut tar = tar::Archive::new(reader);
    tar.set_preserve_permissions(true);
    let mut n = 0u64;
    for entry in tar.entries().map_err(|e| e.to_string())? {
        let mut entry = entry.map_err(|e| e.to_string())?;
        // unpack_in refuses paths that leave `dest`.
        entry.unpack_in(dest).map_err(|e| e.to_string())?;
        n += 1;
        rep.report(n, None);
    }
    Ok(())
}

#[cfg(not(unix))]
fn extract_tar(_: &Path, _: &Path, kind: &str, _: &mut Reporter) -> Result<(), String> {
    Err(format!("{kind} archives are only extracted on Linux and macOS"))
}

fn write_manifest(dir: &Path, m: &Manifest) -> Result<(), String> {
    let json = serde_json::to_string_pretty(m).map_err(|e| e.to_string())?;
    fs::write(dir.join(MANIFEST), json).map_err(|e| e.to_string())
}

fn read_manifest(dir: &Path) -> Option<Manifest> {
    let text = fs::read_to_string(dir.join(MANIFEST)).ok()?;
    serde_json::from_str(&text).ok()
}

fn looks_launchable(name: &str) -> bool {
    let n = lower(name);
    let skip = [
        "unins",
        "vc_redist",
        "vcredist",
        "crashpad",
        "crash_handler",
        "dxwebsetup",
        "updater",
    ];
    if skip.iter().any(|s| n.contains(s)) {
        return false;
    }
    if cfg!(windows) {
        n.ends_with(".exe") || n.ends_with(".msi")
    } else if cfg!(target_os = "macos") {
        n.ends_with(".app") || n.ends_with(".dmg") || !n.contains('.')
    } else {
        n.ends_with(".appimage") || !n.contains('.')
    }
}

#[cfg(unix)]
fn has_exec_bit(path: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;
    fs::metadata(path)
        .map(|m| m.permissions().mode() & 0o111 != 0)
        .unwrap_or(false)
}

fn scan_executables(root: &Path, dir: &Path, depth: u32, out: &mut Vec<Executable>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        let is_dir = path.is_dir();
        let is_app_bundle = cfg!(target_os = "macos") && is_dir && lower(&name).ends_with(".app");
        if is_dir && !is_app_bundle {
            if depth < 4 && !name.starts_with('.') {
                scan_executables(root, &path, depth + 1, out);
            }
            continue;
        }
        if !looks_launchable(&name) {
            continue;
        }
        #[cfg(unix)]
        if !is_app_bundle && !lower(&name).ends_with(".dmg") && !has_exec_bit(&path) {
            continue;
        }
        let relative = path
            .strip_prefix(root)
            .map(|p| p.to_string_lossy().replace('\\', "/"))
            .unwrap_or_else(|_| name.clone());
        out.push(Executable {
            path: paths::display(&path),
            name,
            relative,
        });
    }
}

pub fn describe(app: &AppHandle, slug: &str) -> Result<Option<InstallInfo>, String> {
    let dir = paths::game_dir(app, slug)?;
    let Some(manifest) = read_manifest(&dir) else {
        return Ok(None);
    };
    let mut executables = Vec::new();
    scan_executables(&dir, &dir, 0, &mut executables);
    executables.sort_by(|a, b| {
        let depth = |e: &Executable| e.relative.matches('/').count();
        depth(a).cmp(&depth(b)).then(a.name.cmp(&b.name))
    });
    let placed_files = fs::read_to_string(dir.join(PLACED))
        .ok()
        .and_then(|t| serde_json::from_str::<Vec<String>>(&t).ok())
        .unwrap_or_default()
        .into_iter()
        .filter(|rel| dir.join(rel).is_file())
        .collect();
    Ok(Some(InstallInfo {
        dir: paths::display(&dir),
        manifest,
        executables,
        placed_files,
    }))
}

pub fn record_placed(dir: &Path, rel: &str) -> Result<(), String> {
    let p = dir.join(PLACED);
    let mut list: Vec<String> = fs::read_to_string(&p)
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default();
    if !list.iter().any(|x| x == rel) {
        list.push(rel.to_string());
    }
    let json = serde_json::to_string(&list).map_err(|e| e.to_string())?;
    fs::write(&p, json).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn get_install_state(app: AppHandle, slug: String) -> Result<Option<InstallInfo>, String> {
    tauri::async_runtime::spawn_blocking(move || describe(&app, &slug))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn list_installed(app: AppHandle) -> Result<Vec<InstallInfo>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let games = paths::games_dir(&app)?;
        let mut out = Vec::new();
        if let Ok(entries) = fs::read_dir(&games) {
            for e in entries.flatten() {
                let slug = e.file_name().to_string_lossy().to_string();
                if paths::check_slug(&slug).is_ok() {
                    if let Some(info) = describe(&app, &slug)? {
                        out.push(info);
                    }
                }
            }
        }
        Ok(out)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Extract (or copy) a verified asset into the game's folder. The asset is
/// hashed again right before extraction, so a file swapped on disk between
/// the download and this step is still caught. Existing files are
/// overwritten but nothing else in the folder is removed, so saves and
/// already-extracted assets survive an update.
#[tauri::command]
pub async fn install_build(
    app: AppHandle,
    slug: String,
    archive_path: String,
    tag: String,
    asset_name: String,
    sha256: String,
    platform: String,
) -> Result<InstallInfo, String> {
    paths::check_slug(&slug)?;
    paths::check_file_name(&asset_name)?;
    let expected = sha256.to_ascii_lowercase();
    let archive = PathBuf::from(&archive_path);
    let downloads = paths::downloads_dir(&app)?;
    if !archive.is_file() || !paths::is_inside(&archive, &downloads) {
        return Err("the archive is not a verified download of this launcher".into());
    }
    let dir = paths::game_dir(&app, &slug)?;

    tauri::async_runtime::spawn_blocking(move || {
        let mut rep = Reporter::new(&app, &slug, "verify");
        let actual = file_sha256(&archive, |d, t| rep.report(d, Some(t)))?;
        if actual != expected {
            let _ = fs::remove_file(&archive);
            return Err(format!(
                "refusing to install: the file on disk hashes to {actual} but the catalog pins {expected}. It has been deleted; download it again."
            ));
        }

        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let mut rep = Reporter::new(&app, &slug, "extract");
        let kind = match archive_kind(&asset_name) {
            Some("zip") => {
                extract_zip(&archive, &dir, &mut rep)?;
                "archive"
            }
            Some(k) => {
                extract_tar(&archive, &dir, k, &mut rep)?;
                "archive"
            }
            None => {
                let target = dir.join(&asset_name);
                fs::copy(&archive, &target).map_err(|e| e.to_string())?;
                #[cfg(unix)]
                {
                    use std::os::unix::fs::PermissionsExt;
                    let _ = fs::set_permissions(&target, fs::Permissions::from_mode(0o755));
                }
                rep.report(1, Some(1));
                "file"
            }
        };

        write_manifest(
            &dir,
            &Manifest {
                slug: slug.clone(),
                tag,
                asset_name,
                sha256: expected,
                platform,
                installed_at: now(),
                kind: kind.to_string(),
            },
        )?;
        describe(&app, &slug)?.ok_or_else(|| "install folder vanished".to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn uninstall_game(app: AppHandle, slug: String) -> Result<(), String> {
    let dir = paths::game_dir(&app, &slug)?;
    let games = paths::games_dir(&app)?;
    if dir.is_dir() && paths::is_inside(&dir, &games) && read_manifest(&dir).is_some() {
        tokio::fs::remove_dir_all(&dir)
            .await
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}
