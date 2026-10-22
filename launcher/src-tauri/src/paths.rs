//! Where the launcher keeps things. Everything lives under the per-user local
//! data directory (`%LOCALAPPDATA%\dev.recompiled.launcher` on Windows):
//!
//! ```text
//! downloads/<slug>/<asset>   verified release assets, exactly as upstream published them
//! games/<slug>/              extracted port, plus .recompiled.json describing what is installed
//! ```

use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

pub fn root(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_local_data_dir()
        .map_err(|e| format!("cannot resolve app data dir: {e}"))
}

pub fn downloads_dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(root(app)?.join("downloads"))
}

pub fn games_dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(root(app)?.join("games"))
}

/// Slugs come from the catalog schema: `^[a-z0-9]+(-[a-z0-9]+)*$`.
pub fn check_slug(slug: &str) -> Result<(), String> {
    let ok = !slug.is_empty()
        && !slug.starts_with('-')
        && !slug.ends_with('-')
        && !slug.contains("--")
        && slug
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-');
    if ok {
        Ok(())
    } else {
        Err(format!("invalid game slug {slug:?}"))
    }
}

/// A file name that must stay inside its directory: no separators, no `..`.
pub fn check_file_name(name: &str) -> Result<(), String> {
    let bad = name.is_empty()
        || name == "."
        || name == ".."
        || name.contains('/')
        || name.contains('\\')
        || name.contains('\0')
        || name.contains(':');
    if bad {
        Err(format!("invalid file name {name:?}"))
    } else {
        Ok(())
    }
}

/// A relative path made of safe components only (used for ROM placement such
/// as `data/pd.ntsc-final.z64`).
pub fn check_relative(rel: &str) -> Result<PathBuf, String> {
    let mut out = PathBuf::new();
    for part in rel.split(['/', '\\']) {
        check_file_name(part)?;
        out.push(part);
    }
    Ok(out)
}

pub fn game_dir(app: &AppHandle, slug: &str) -> Result<PathBuf, String> {
    check_slug(slug)?;
    Ok(games_dir(app)?.join(slug))
}

pub fn download_dir(app: &AppHandle, slug: &str) -> Result<PathBuf, String> {
    check_slug(slug)?;
    Ok(downloads_dir(app)?.join(slug))
}

/// True when `path` resolves to somewhere inside `parent` (both must exist).
pub fn is_inside(path: &Path, parent: &Path) -> bool {
    match (path.canonicalize(), parent.canonicalize()) {
        (Ok(p), Ok(q)) => p.starts_with(q),
        _ => false,
    }
}

/// Path as a plain string, without the `\\?\` verbatim prefix Windows
/// canonicalisation adds.
pub fn display(path: &Path) -> String {
    let s = path.to_string_lossy().to_string();
    s.strip_prefix(r"\\?\").map(str::to_owned).unwrap_or(s)
}
