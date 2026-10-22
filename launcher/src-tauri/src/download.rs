//! Download a pinned release asset, hashing it with SHA-256 as the bytes
//! arrive. The file is only kept if the hash equals the lockfile's.

use crate::hashing::{Algo, MultiHasher, file_sha256};
use crate::paths;
use crate::progress::Reporter;
use futures_util::StreamExt;
use serde::Serialize;
use std::collections::HashSet;
use std::sync::Mutex;
use tauri::{AppHandle, State};
use tokio::io::AsyncWriteExt;

/// Slugs whose in-flight download should stop.
#[derive(Default)]
pub struct Cancellations(pub Mutex<HashSet<String>>);

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DownloadResult {
    /// "ok" | "mismatch" | "cancelled"
    pub status: &'static str,
    pub path: String,
    pub bytes: u64,
    pub expected_sha256: String,
    pub actual_sha256: Option<String>,
    /// True when a previously downloaded file was found and re-verified
    /// instead of being downloaded again.
    pub reused: bool,
}

/// Only upstream GitHub release assets (and their redirect target) may be
/// fetched. Debug builds may also use a loopback server, which is how the
/// tamper test exercises the streaming check.
fn check_url(raw: &str) -> Result<url::Url, String> {
    let u = url::Url::parse(raw).map_err(|e| format!("bad url: {e}"))?;
    let host = u.host_str().unwrap_or("").to_ascii_lowercase();
    let github = host == "github.com"
        || host.ends_with(".github.com")
        || host.ends_with(".githubusercontent.com");
    if u.scheme() == "https" && github {
        return Ok(u);
    }
    if cfg!(debug_assertions) && (host == "127.0.0.1" || host == "localhost") {
        return Ok(u);
    }
    Err(format!(
        "refusing to download from {raw}: only upstream GitHub release assets are allowed"
    ))
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent(concat!("recompiled-launcher/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|e| e.to_string())
}

fn is_hex_sha256(s: &str) -> bool {
    s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit())
}

#[tauri::command]
pub async fn download_build(
    app: AppHandle,
    cancels: State<'_, Cancellations>,
    slug: String,
    url: String,
    asset_name: String,
    expected_sha256: String,
    size: u64,
) -> Result<DownloadResult, String> {
    paths::check_slug(&slug)?;
    paths::check_file_name(&asset_name)?;
    let expected = expected_sha256.to_ascii_lowercase();
    if !is_hex_sha256(&expected) {
        return Err("this build has no pinned SHA-256, so it cannot be verified".into());
    }
    let url = check_url(&url)?;

    let dir = paths::download_dir(&app, &slug)?;
    tokio::fs::create_dir_all(&dir).await.map_err(|e| e.to_string())?;
    let dest = dir.join(&asset_name);
    let part = dir.join(format!("{asset_name}.part"));

    // A finished file from an earlier run: re-verify instead of re-downloading.
    if dest.is_file() {
        let app2 = app.clone();
        let slug2 = slug.clone();
        let dest2 = dest.clone();
        let actual = tauri::async_runtime::spawn_blocking(move || {
            let mut rep = Reporter::new(&app2, &slug2, "verify");
            file_sha256(&dest2, |d, t| rep.report(d, Some(t)))
        })
        .await
        .map_err(|e| e.to_string())??;
        let bytes = tokio::fs::metadata(&dest).await.map(|m| m.len()).unwrap_or(0);
        if actual == expected {
            return Ok(DownloadResult {
                status: "ok",
                path: paths::display(&dest),
                bytes,
                expected_sha256: expected,
                actual_sha256: Some(actual),
                reused: true,
            });
        }
        // Tampered or corrupt: remove it so nothing downstream can use it.
        let _ = tokio::fs::remove_file(&dest).await;
        return Ok(DownloadResult {
            status: "mismatch",
            path: paths::display(&dest),
            bytes,
            expected_sha256: expected,
            actual_sha256: Some(actual),
            reused: true,
        });
    }

    cancels.0.lock().map_err(|e| e.to_string())?.remove(&slug);
    let _ = tokio::fs::remove_file(&part).await;

    let resp = client()?
        .get(url)
        .send()
        .await
        .map_err(|e| format!("request failed: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("upstream answered {}", resp.status()));
    }
    let total = resp.content_length().or(if size > 0 { Some(size) } else { None });

    let mut file = tokio::fs::File::create(&part).await.map_err(|e| e.to_string())?;
    let mut hasher = MultiHasher::new(&[Algo::Sha256]);
    let mut received: u64 = 0;
    let mut rep = Reporter::new(&app, &slug, "download");
    let mut stream = resp.bytes_stream();
    rep.report(0, total);

    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|e| format!("download interrupted: {e}"))?;
        if cancels.0.lock().map_err(|e| e.to_string())?.remove(&slug) {
            drop(file);
            let _ = tokio::fs::remove_file(&part).await;
            return Ok(DownloadResult {
                status: "cancelled",
                path: paths::display(&dest),
                bytes: received,
                expected_sha256: expected,
                actual_sha256: None,
                reused: false,
            });
        }
        hasher.update(&chunk);
        file.write_all(&chunk)
            .await
            .map_err(|e| format!("write failed: {e}"))?;
        received += chunk.len() as u64;
        rep.report(received, total);
    }
    file.flush().await.map_err(|e| e.to_string())?;
    drop(file);

    let actual = hasher
        .finish()
        .into_iter()
        .next()
        .map(|(_, h)| h)
        .unwrap_or_default();

    let size_ok = size == 0 || received == size;
    if actual != expected || !size_ok {
        let _ = tokio::fs::remove_file(&part).await;
        return Ok(DownloadResult {
            status: "mismatch",
            path: paths::display(&dest),
            bytes: received,
            expected_sha256: expected,
            actual_sha256: Some(actual),
            reused: false,
        });
    }

    tokio::fs::rename(&part, &dest).await.map_err(|e| e.to_string())?;
    Ok(DownloadResult {
        status: "ok",
        path: paths::display(&dest),
        bytes: received,
        expected_sha256: expected,
        actual_sha256: Some(actual),
        reused: false,
    })
}

#[tauri::command]
pub fn cancel_download(cancels: State<'_, Cancellations>, slug: String) -> Result<(), String> {
    cancels.0.lock().map_err(|e| e.to_string())?.insert(slug);
    Ok(())
}

#[tauri::command]
pub async fn delete_download(
    app: AppHandle,
    slug: String,
    asset_name: String,
) -> Result<(), String> {
    paths::check_file_name(&asset_name)?;
    let dir = paths::download_dir(&app, &slug)?;
    for name in [asset_name.clone(), format!("{asset_name}.part")] {
        let p = dir.join(name);
        if p.is_file() {
            tokio::fs::remove_file(&p).await.map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}
