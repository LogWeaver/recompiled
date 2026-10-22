//! Start an installed port, plus small shell helpers.

use crate::paths;
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::process::Command;
use tauri::AppHandle;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Launched {
    pub pid: u32,
    pub command: String,
    pub cwd: String,
}

fn ext(path: &Path) -> String {
    path.extension()
        .map(|e| e.to_string_lossy().to_ascii_lowercase())
        .unwrap_or_default()
}

#[tauri::command]
pub fn launch_game(
    app: AppHandle,
    slug: String,
    exe_path: String,
    args: Vec<String>,
) -> Result<Launched, String> {
    let dir = paths::game_dir(&app, &slug)?;
    let exe = PathBuf::from(&exe_path);
    if !exe.exists() || !paths::is_inside(&exe, &dir) {
        return Err("that executable is not inside this game's install folder".into());
    }
    let cwd = exe.parent().map(Path::to_path_buf).unwrap_or(dir.clone());
    let e = ext(&exe);

    let mut cmd = if cfg!(windows) && e == "msi" {
        let mut c = Command::new("msiexec");
        c.arg("/i").arg(&exe);
        c
    } else if cfg!(target_os = "macos") && e == "app" {
        let mut c = Command::new("open");
        c.arg("-a").arg(&exe).arg("--args");
        c
    } else if cfg!(target_os = "macos") && e == "dmg" {
        let mut c = Command::new("open");
        c.arg(&exe);
        c
    } else {
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            if let Ok(meta) = std::fs::metadata(&exe) {
                let mut perm = meta.permissions();
                if perm.mode() & 0o111 == 0 {
                    perm.set_mode(perm.mode() | 0o755);
                    let _ = std::fs::set_permissions(&exe, perm);
                }
            }
        }
        Command::new(&exe)
    };
    cmd.args(&args).current_dir(&cwd);
    let child = cmd
        .spawn()
        .map_err(|e| format!("could not start {}: {e}", exe.display()))?;
    Ok(Launched {
        pid: child.id(),
        command: paths::display(&exe),
        cwd: paths::display(&cwd),
    })
}

/// Open a folder that belongs to the launcher in the system file manager.
#[tauri::command]
pub fn open_folder(app: AppHandle, path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    let root = paths::root(&app)?;
    if !p.is_dir() || !paths::is_inside(&p, &root) {
        return Err("not a launcher folder".into());
    }
    let spawned = if cfg!(windows) {
        Command::new("explorer").arg(&p).spawn()
    } else if cfg!(target_os = "macos") {
        Command::new("open").arg(&p).spawn()
    } else {
        Command::new("xdg-open").arg(&p).spawn()
    };
    spawned.map(|_| ()).map_err(|e| e.to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub root: String,
    pub downloads: String,
    pub games: String,
    pub os: &'static str,
    pub arch: &'static str,
    pub version: &'static str,
}

#[tauri::command]
pub fn app_info(app: AppHandle) -> Result<AppInfo, String> {
    let root = paths::root(&app)?;
    let downloads = paths::downloads_dir(&app)?;
    let games = paths::games_dir(&app)?;
    std::fs::create_dir_all(&downloads).map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&games).map_err(|e| e.to_string())?;
    Ok(AppInfo {
        root: paths::display(&root),
        downloads: paths::display(&downloads),
        games: paths::display(&games),
        os: if cfg!(windows) {
            "windows"
        } else if cfg!(target_os = "macos") {
            "macos"
        } else {
            "linux"
        },
        arch: if cfg!(target_arch = "aarch64") {
            "arm64"
        } else if cfg!(target_arch = "x86") {
            "x86"
        } else {
            "x64"
        },
        version: env!("CARGO_PKG_VERSION"),
    })
}
