//! One event, `progress`, for every long-running step. The frontend filters by
//! slug and phase.

use serde::Serialize;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

#[derive(Serialize, Clone, Debug)]
pub struct Progress {
    pub slug: String,
    /// "download" | "verify" | "extract" | "fingerprint"
    pub phase: &'static str,
    pub done: u64,
    pub total: Option<u64>,
}

pub struct Reporter {
    app: AppHandle,
    slug: String,
    phase: &'static str,
    last: Instant,
}

impl Reporter {
    pub fn new(app: &AppHandle, slug: &str, phase: &'static str) -> Reporter {
        Reporter {
            app: app.clone(),
            slug: slug.to_string(),
            phase,
            last: Instant::now() - Duration::from_secs(1),
        }
    }

    /// Throttled to roughly 12 events per second, except that the final
    /// update (done == total) is always sent.
    pub fn report(&mut self, done: u64, total: Option<u64>) {
        let finished = total.is_some_and(|t| done >= t);
        if !finished && self.last.elapsed() < Duration::from_millis(80) {
            return;
        }
        self.last = Instant::now();
        let _ = self.app.emit(
            "progress",
            Progress { slug: self.slug.clone(), phase: self.phase, done, total },
        );
    }
}
