//! Streaming hashes. ROM fingerprints are SHA-1 or MD5 (whatever the upstream
//! project publishes); release assets are always SHA-256.

use digest::DynDigest;
use std::fs::File;
use std::io::Read;
use std::path::Path;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Algo {
    Sha1,
    Sha256,
    Md5,
}

impl Algo {
    pub fn parse(s: &str) -> Result<Algo, String> {
        match s {
            "sha1" => Ok(Algo::Sha1),
            "sha256" => Ok(Algo::Sha256),
            "md5" => Ok(Algo::Md5),
            other => Err(format!("unsupported hash algorithm {other:?}")),
        }
    }

    pub fn name(self) -> &'static str {
        match self {
            Algo::Sha1 => "sha1",
            Algo::Sha256 => "sha256",
            Algo::Md5 => "md5",
        }
    }

    pub fn hasher(self) -> Box<dyn DynDigest + Send> {
        match self {
            Algo::Sha1 => Box::new(sha1::Sha1::default()),
            Algo::Sha256 => Box::new(sha2::Sha256::default()),
            Algo::Md5 => Box::new(md5::Md5::default()),
        }
    }
}

pub struct MultiHasher {
    parts: Vec<(Algo, Box<dyn DynDigest + Send>)>,
}

impl MultiHasher {
    pub fn new(algos: &[Algo]) -> MultiHasher {
        let mut seen: Vec<Algo> = Vec::new();
        let mut parts = Vec::new();
        for &a in algos {
            if !seen.contains(&a) {
                seen.push(a);
                parts.push((a, a.hasher()));
            }
        }
        MultiHasher { parts }
    }

    pub fn update(&mut self, chunk: &[u8]) {
        for (_, h) in &mut self.parts {
            h.update(chunk);
        }
    }

    /// Lowercase hex per algorithm, in the order requested.
    pub fn finish(self) -> Vec<(Algo, String)> {
        self.parts
            .into_iter()
            .map(|(a, h)| (a, hex::encode(h.finalize())))
            .collect()
    }
}

/// Hash a file in 1 MiB chunks, reporting bytes read so far.
pub fn hash_file(
    path: &Path,
    algos: &[Algo],
    mut on_progress: impl FnMut(u64, u64),
) -> Result<Vec<(Algo, String)>, String> {
    let mut file = File::open(path).map_err(|e| format!("cannot open {}: {e}", path.display()))?;
    let total = file.metadata().map(|m| m.len()).unwrap_or(0);
    let mut hasher = MultiHasher::new(algos);
    let mut buf = vec![0u8; 1024 * 1024];
    let mut done: u64 = 0;
    loop {
        let n = file.read(&mut buf).map_err(|e| format!("read error: {e}"))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
        done += n as u64;
        on_progress(done, total);
    }
    Ok(hasher.finish())
}

pub fn file_sha256(path: &Path, on_progress: impl FnMut(u64, u64)) -> Result<String, String> {
    let out = hash_file(path, &[Algo::Sha256], on_progress)?;
    Ok(out.into_iter().next().map(|(_, h)| h).unwrap_or_default())
}
