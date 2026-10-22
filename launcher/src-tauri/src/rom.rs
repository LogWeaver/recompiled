//! The player's own game data. We hash it where it is and compare against the
//! catalog's fingerprints. The only copy we ever make is into the game's own
//! folder, and only when that port's documented setup requires the file there.

use crate::hashing::{Algo, hash_file};
use crate::install;
use crate::paths;
use crate::progress::Reporter;
use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use tauri::AppHandle;

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct FingerprintResult {
    pub path: String,
    pub size: u64,
    /// algorithm name -> lowercase hex
    pub hashes: HashMap<String, String>,
}

#[tauri::command]
pub async fn fingerprint_file(
    app: AppHandle,
    slug: String,
    path: String,
    algorithms: Vec<String>,
) -> Result<FingerprintResult, String> {
    paths::check_slug(&slug)?;
    let algos = algorithms
        .iter()
        .map(|a| Algo::parse(a))
        .collect::<Result<Vec<_>, _>>()?;
    if algos.is_empty() {
        return Err("no fingerprint algorithms requested".into());
    }
    let file = PathBuf::from(&path);
    if !file.is_file() {
        return Err("that is not a file".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let size = fs::metadata(&file).map(|m| m.len()).unwrap_or(0);
        let mut rep = Reporter::new(&app, &slug, "fingerprint");
        let out = hash_file(&file, &algos, |d, t| rep.report(d, Some(t)))?;
        Ok(FingerprintResult {
            path: paths::display(&file),
            size,
            hashes: out
                .into_iter()
                .map(|(a, h)| (a.name().to_string(), h))
                .collect(),
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Copy a player-supplied file into the installed game's folder at the
/// relative path the port's setup documents (e.g. `data/pd.ntsc-final.z64`).
#[tauri::command]
pub async fn place_game_file(
    app: AppHandle,
    slug: String,
    source: String,
    relative_target: String,
) -> Result<String, String> {
    let dir = paths::game_dir(&app, &slug)?;
    if !dir.is_dir() {
        return Err("install the game first".into());
    }
    let rel = paths::check_relative(&relative_target)?;
    let src = PathBuf::from(&source);
    if !src.is_file() {
        return Err("source is not a file".into());
    }
    let target = dir.join(&rel);
    tauri::async_runtime::spawn_blocking(move || {
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        fs::copy(&src, &target).map_err(|e| format!("copy failed: {e}"))?;
        install::record_placed(&dir, &relative_target)?;
        Ok(paths::display(&target))
    })
    .await
    .map_err(|e| e.to_string())?
}
