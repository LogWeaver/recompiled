//! Runtime catalog refresh.
//!
//! The launcher ships with the catalog it was built from (see
//! `src/catalog.ts`). On startup it also asks recompiled.gg for the current
//! one, so a new upstream release pinned in the lockfile reaches installed
//! launchers without a launcher update. The last good copy is kept on disk for
//! offline starts.
//!
//! Only `https://recompiled.gg` is accepted (plus loopback in debug builds, for
//! tests). Whatever a catalog says, `download.rs` still refuses anything that
//! is not an upstream GitHub release asset with a pinned SHA-256, so a bad
//! catalog can at worst point at a different upstream asset.

use crate::paths;
use futures_util::StreamExt;
use serde_json::Value;
use std::path::PathBuf;
use std::time::Duration;
use tauri::AppHandle;

/// Where the site publishes the catalog (`src/app/catalog.json/route.ts`).
pub const CATALOG_URL: &str = "https://recompiled.gg/catalog.json";
/// The whole catalog is a few hundred kilobytes; anything near this is wrong.
const MAX_BYTES: usize = 16 * 1024 * 1024;
const SCHEMA_VERSION: u64 = 1;

fn check_url(raw: &str) -> Result<url::Url, String> {
    let u = url::Url::parse(raw).map_err(|e| format!("bad catalog url: {e}"))?;
    let host = u.host_str().unwrap_or("").to_ascii_lowercase();
    if u.scheme() == "https" && (host == "recompiled.gg" || host == "www.recompiled.gg") {
        return Ok(u);
    }
    if cfg!(debug_assertions) && (host == "127.0.0.1" || host == "localhost") {
        return Ok(u);
    }
    Err(format!("refusing to load a catalog from {raw}"))
}

/// Just enough shape checking that the frontend can trust the arrays it
/// iterates. Field-level validation happens where the values are used.
fn validate(v: &Value) -> Result<(), String> {
    let obj = v.as_object().ok_or("catalog is not a JSON object")?;
    match obj.get("schemaVersion").and_then(Value::as_u64) {
        Some(SCHEMA_VERSION) => {}
        other => return Err(format!("unsupported catalog schema version {other:?}")),
    }
    let games = obj
        .get("games")
        .and_then(Value::as_array)
        .ok_or("catalog has no games array")?;
    for g in games {
        let slug = g
            .pointer("/game/slug")
            .and_then(Value::as_str)
            .ok_or("catalog has a game entry without a slug")?;
        paths::check_slug(slug)?;
        if let Some(lock) = g.get("lock").filter(|l| !l.is_null()) {
            lock.pointer("/release/tag")
                .and_then(Value::as_str)
                .ok_or_else(|| format!("{slug}: lock without a release tag"))?;
            lock.get("builds")
                .and_then(Value::as_array)
                .ok_or_else(|| format!("{slug}: lock without builds"))?;
        }
    }
    Ok(())
}

fn cache_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(paths::root(app)?.join("catalog.json"))
}

/// Download the catalog, validate it, keep it on disk and return it.
#[tauri::command]
pub async fn fetch_catalog(app: AppHandle, url: Option<String>) -> Result<Value, String> {
    let url = check_url(url.as_deref().unwrap_or(CATALOG_URL))?;
    let client = reqwest::Client::builder()
        .user_agent(concat!("recompiled-launcher/", env!("CARGO_PKG_VERSION")))
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|e| e.to_string())?;
    let res = client
        .get(url)
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|e| format!("catalog request failed: {e}"))?;
    if !res.status().is_success() {
        return Err(format!(
            "catalog request returned HTTP {}",
            res.status().as_u16()
        ));
    }

    let mut body: Vec<u8> = Vec::new();
    let mut stream = res.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|e| format!("catalog download failed: {e}"))?;
        if body.len() + chunk.len() > MAX_BYTES {
            return Err("catalog is larger than expected; ignoring it".into());
        }
        body.extend_from_slice(&chunk);
    }

    let value: Value =
        serde_json::from_slice(&body).map_err(|e| format!("catalog is not valid JSON: {e}"))?;
    validate(&value)?;

    // Keep the last good copy for offline starts. Write to a sibling and
    // rename, so a crash mid-write cannot leave a truncated catalog behind.
    let path = cache_path(&app)?;
    if let Some(dir) = path.parent() {
        tokio::fs::create_dir_all(dir)
            .await
            .map_err(|e| e.to_string())?;
    }
    let tmp = path.with_extension("json.tmp");
    tokio::fs::write(&tmp, &body)
        .await
        .map_err(|e| e.to_string())?;
    tokio::fs::rename(&tmp, &path)
        .await
        .map_err(|e| e.to_string())?;

    Ok(value)
}

/// The catalog from the last successful `fetch_catalog`, if any.
#[tauri::command]
pub async fn cached_catalog(app: AppHandle) -> Result<Option<Value>, String> {
    let path = cache_path(&app)?;
    let bytes = match tokio::fs::read(&path).await {
        Ok(b) => b,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(e.to_string()),
    };
    let value: Value = serde_json::from_slice(&bytes)
        .map_err(|e| format!("cached catalog is not valid JSON: {e}"))?;
    validate(&value)?;
    Ok(Some(value))
}
