"use client";

import { useEffect, useState } from "react";
import type {
  HashAlgorithm,
  Patch,
  PatchArtifact,
  PatchLock,
} from "../../catalog/schema";
import { fmtSize, PATCH_FORMAT_LABEL } from "@/lib/format";
import { hashBytes, hashFile } from "@/lib/hash";
import { applyPatch, PatchError } from "@/lib/patch";
import { findZipEntry, listZip, readZipEntry } from "@/lib/zip";
import { Badge, CheckIcon } from "./badge";
import { Dropzone, ProgressBar } from "./dropzone";
import { HashText } from "./hash-text";

/**
 * Applies a pinned patch to the player's own ROM, entirely in the browser.
 *
 * 1. The player drops their base ROM. It is hashed locally and refused
 *    unless it matches one of the entry's base fingerprints.
 * 2. The pinned patch is fetched from the upstream release URL and its
 *    SHA-256 checked against the lockfile. GitHub does not allow cross-site
 *    fetches of release assets, so when that fails the player downloads the
 *    file from the release and drops it here; the same check runs on it.
 * 3. The patch is applied in memory and the result offered as a download,
 *    with the checksum the format expects shown next to the one we got.
 *
 * Nothing is uploaded. No patched file is stored anywhere but the player's
 * own download.
 */

type BaseState =
  | { status: "idle" }
  | { status: "hashing"; name: string; progress: number }
  | { status: "rejected"; name: string; hashes: Partial<Record<HashAlgorithm, string>> }
  | {
      status: "ok";
      name: string;
      size: number;
      revision: string;
      bytes: Uint8Array;
      hashes: Partial<Record<HashAlgorithm, string>>;
    };

type PatchState =
  | { status: "waiting" }
  | { status: "fetching"; artifact: PatchArtifact }
  | { status: "manual"; artifact: PatchArtifact; reason: string }
  | { status: "checking"; artifact: PatchArtifact; name: string }
  | { status: "rejected"; artifact: PatchArtifact; message: string }
  | { status: "ok"; artifact: PatchArtifact; bytes: Uint8Array; sha256: string };

type OutputState =
  | { status: "idle" }
  | { status: "applying" }
  | { status: "failed"; message: string }
  | {
      status: "ok";
      url: string;
      fileName: string;
      size: number;
      crc32: string;
      expectedCrc32: string | null;
      sha256: string;
    };

function pickArtifact(
  lock: PatchLock | null,
  revision: string,
): PatchArtifact | null {
  const candidates = (lock?.patches ?? []).filter(
    (p) => p.sha256 !== null && (p.base === undefined || p.base === revision),
  );
  // Prefer a patch made for this exact revision over a general one.
  return candidates.find((p) => p.base === revision) ?? candidates[0] ?? null;
}

export function PatchApplier({
  patch,
  lock,
}: {
  patch: Patch;
  lock: PatchLock | null;
}) {
  const [base, setBase] = useState<BaseState>({ status: "idle" });
  const [pat, setPat] = useState<PatchState>({ status: "waiting" });
  const [out, setOut] = useState<OutputState>({ status: "idle" });

  const algorithms = Array.from(
    new Set(patch.baseGame.fingerprints.map((f) => f.algorithm)),
  );
  const pinned = (lock?.patches ?? []).filter((p) => p.sha256 !== null);
  const supported = patch.format !== "xdelta";

  // Release the blob URL when a new output replaces it or the page unmounts.
  useEffect(() => {
    if (out.status !== "ok") return;
    const url = out.url;
    return () => URL.revokeObjectURL(url);
  }, [out]);

  async function checkBase(file: File) {
    setOut({ status: "idle" });
    setPat({ status: "waiting" });
    setBase({ status: "hashing", name: file.name, progress: 0 });
    try {
      const hashes = await hashFile(file, algorithms, (progress) =>
        setBase({ status: "hashing", name: file.name, progress }),
      );
      const match = patch.baseGame.fingerprints.find(
        (f) => hashes[f.algorithm] === f.value,
      );
      if (!match) {
        setBase({ status: "rejected", name: file.name, hashes });
        return;
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      setBase({
        status: "ok",
        name: file.name,
        size: file.size,
        revision: match.label,
        bytes,
        hashes,
      });
      const artifact = pickArtifact(lock, match.label);
      if (artifact) void acquire(artifact);
    } catch (err) {
      setBase({ status: "idle" });
      setOut({
        status: "failed",
        message: err instanceof Error ? err.message : "Could not read the file.",
      });
    }
  }

  /** Fetches the pinned patch, falling back to a manual drop on failure. */
  async function acquire(artifact: PatchArtifact) {
    setPat({ status: "fetching", artifact });
    try {
      const res = await fetch(artifact.url, { mode: "cors", redirect: "follow" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const bytes = new Uint8Array(await res.arrayBuffer());
      await accept(artifact, bytes, artifact.assetName);
    } catch {
      setPat({
        status: "manual",
        artifact,
        reason:
          "Your browser was not allowed to fetch it directly (GitHub does not permit cross-site downloads of release assets).",
      });
    }
  }

  /** Verifies the bytes against the lockfile, unpacking a zip if needed. */
  async function accept(artifact: PatchArtifact, bytes: Uint8Array, name: string) {
    setPat({ status: "checking", artifact, name });
    try {
      const { sha256 } = await hashBytes(bytes, ["sha256"]);
      if (sha256 !== artifact.sha256) {
        setPat({
          status: "rejected",
          artifact,
          message: `This file's SHA-256 (${sha256}) does not match the pinned ${artifact.assetName}. Download it again from the release linked below.`,
        });
        return;
      }
      let patchBytes = bytes;
      if (artifact.archiveEntry) {
        const rule = patch.assets.find((a) => a.label === artifact.label && a.base === artifact.base)
          ?? patch.assets.find((a) => a.archiveEntry);
        const pattern = rule?.archiveEntry ?? artifact.archiveEntry.name;
        const entry = findZipEntry(listZip(bytes), pattern);
        patchBytes = await readZipEntry(bytes, entry);
      }
      setPat({ status: "ok", artifact, bytes: patchBytes, sha256 });
    } catch (err) {
      setPat({
        status: "rejected",
        artifact,
        message: err instanceof Error ? err.message : "Could not read the patch.",
      });
    }
  }

  async function apply() {
    if (base.status !== "ok" || pat.status !== "ok") return;
    setOut({ status: "applying" });
    // Let the "applying" state paint before the synchronous patch runs.
    await new Promise((r) => setTimeout(r, 30));
    try {
      const result = applyPatch(pat.bytes, base.bytes);
      const { sha256 } = await hashBytes(result.output, ["sha256"]);
      const blob = new Blob([result.output as BlobPart], {
        type: "application/octet-stream",
      });
      const tag = lock?.release.tag ?? "";
      const fileName = `${patch.title}${tag ? " " + tag : ""}.${patch.baseGame.extension}`;
      setOut({
        status: "ok",
        url: URL.createObjectURL(blob),
        fileName,
        size: result.output.length,
        crc32: result.outputCrc32,
        expectedCrc32: result.expectedCrc32,
        sha256,
      });
    } catch (err) {
      setOut({
        status: "failed",
        message:
          err instanceof PatchError
            ? err.message
            : err instanceof Error
              ? err.message
              : "Patching failed.",
      });
    }
  }

  const artifact = pat.status === "waiting" ? null : pat.artifact;

  return (
    <div className="rounded-xl border border-line bg-panel">
      <div className="border-b border-line px-5 py-4">
        <h2 className="font-semibold">Apply in your browser</h2>
        <p className="mt-1 text-sm text-dim">
          {lock ? (
            <>
              <span className="mono text-ink">{lock.release.tag}</span>
              <span className="mx-1.5">·</span>
              {PATCH_FORMAT_LABEL[patch.format]} patch
              <span className="mx-1.5">·</span>
              {pinned.length} pinned
            </>
          ) : (
            "No release pinned yet."
          )}
        </p>
      </div>

      {!supported && (
        <p className="border-b border-line px-5 py-4 text-sm text-warn">
          xdelta patches are not yet supported in the browser. The pinned file
          and its hash are listed below so you can apply it with xdelta3 on
          your own machine.
        </p>
      )}

      {/* Step 1: base ROM */}
      <section className="border-b border-line px-5 py-4">
        <h3 className="flex items-center gap-2 text-sm font-medium">
          <Step n={1} done={base.status === "ok"} />
          Your {patch.baseGame.title} dump
        </h3>
        <div className="mt-3">
          <Dropzone
            onFile={checkBase}
            disabled={base.status === "hashing" || !supported || pinned.length === 0}
            title={base.status === "ok" ? "Drop another file to start over" : "Drop your ROM here"}
            hint="Fingerprinted in your browser. It never leaves your device."
          />
        </div>
        {base.status === "hashing" && (
          <div className="mt-3 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="truncate text-dim">Hashing {base.name}</span>
              <span className="mono text-faint">{Math.round(base.progress * 100)}%</span>
            </div>
            <div className="mt-2">
              <ProgressBar value={base.progress} />
            </div>
          </div>
        )}
        {base.status === "rejected" && (
          <div className="mt-3 rounded-lg border border-bad/30 bg-bad/10 p-3 text-sm">
            <Badge tone="bad">Not a supported base</Badge>
            <p className="mt-2 text-dim">
              {base.name} does not match any revision this patch supports.
              Make sure it is a clean, unmodified dump of the right game and
              region; a previously patched or randomised file will not work.
            </p>
            <div className="mt-2 space-y-1.5">
              {algorithms.map((a) =>
                base.hashes[a] ? <HashText key={a} label={a} value={base.hashes[a]!} /> : null,
              )}
            </div>
          </div>
        )}
        {base.status === "ok" && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <Badge tone="ok">
              <CheckIcon className="h-3 w-3" /> {base.revision}
            </Badge>
            <span className="mono truncate text-xs text-dim">
              {base.name} · {fmtSize(base.size)}
            </span>
          </div>
        )}
      </section>

      {/* Step 2: patch */}
      <section className="border-b border-line px-5 py-4">
        <h3 className="flex items-center gap-2 text-sm font-medium">
          <Step n={2} done={pat.status === "ok"} />
          The pinned patch
        </h3>
        {pat.status === "waiting" && (
          <p className="mt-2 text-sm text-dim">
            {base.status === "ok"
              ? "No pinned patch covers this revision yet."
              : "Selected once your dump is recognised, so the right patch is used for your revision."}
          </p>
        )}
        {artifact && (
          <p className="mono mt-2 truncate text-xs text-dim">
            {artifact.assetName}
            {artifact.archiveEntry ? ` › ${artifact.archiveEntry.name.split("/").pop()}` : ""}
            {" · "}
            {fmtSize(artifact.size)}
          </p>
        )}
        {pat.status === "fetching" && (
          <p className="mt-2 text-sm text-dim">Fetching from the GitHub release…</p>
        )}
        {pat.status === "checking" && (
          <p className="mt-2 text-sm text-dim">Checking {pat.name} against the pinned SHA-256…</p>
        )}
        {pat.status === "manual" && (
          <div className="mt-3 space-y-3 text-sm">
            <p className="text-dim">
              {pat.reason} Download it from the release, then drop it here.
              It is checked against the pinned SHA-256 before anything is
              applied.
            </p>
            <a
              href={pat.artifact.url}
              rel="noopener noreferrer"
              className="btn-primary"
            >
              Download {pat.artifact.assetName}
            </a>
            <Dropzone
              onFile={(file) =>
                file.arrayBuffer().then((b) =>
                  accept(pat.artifact, new Uint8Array(b), file.name),
                )
              }
              title="Drop the downloaded patch here"
              hint="Verified locally. Nothing is uploaded."
            />
          </div>
        )}
        {pat.status === "rejected" && (
          <div className="mt-3 space-y-3 rounded-lg border border-bad/30 bg-bad/10 p-3 text-sm">
            <Badge tone="bad">Rejected</Badge>
            <p className="text-dim">{pat.message}</p>
            <a href={pat.artifact.url} rel="noopener noreferrer" className="btn-ghost">
              Download {pat.artifact.assetName} again
            </a>
            <Dropzone
              onFile={(file) =>
                file.arrayBuffer().then((b) =>
                  accept(pat.artifact, new Uint8Array(b), file.name),
                )
              }
              title="Drop the patch here"
            />
          </div>
        )}
        {pat.status === "ok" && (
          <div className="mt-3 text-sm">
            <Badge tone="ok">
              <CheckIcon className="h-3 w-3" /> SHA-256 matches the lockfile
            </Badge>
            <HashText value={pat.sha256} className="mt-2" />
          </div>
        )}
      </section>

      {/* Step 3: output */}
      <section className="px-5 py-4">
        <h3 className="flex items-center gap-2 text-sm font-medium">
          <Step n={3} done={out.status === "ok"} />
          Your patched file
        </h3>
        {out.status === "idle" && (
          <button
            type="button"
            onClick={apply}
            disabled={base.status !== "ok" || pat.status !== "ok"}
            className="btn-primary mt-3 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Apply patch
          </button>
        )}
        {out.status === "applying" && (
          <p className="mt-2 text-sm text-dim">Applying in memory…</p>
        )}
        {out.status === "failed" && (
          <div className="mt-3 rounded-lg border border-bad/30 bg-bad/10 p-3 text-sm">
            <Badge tone="bad">Patching failed</Badge>
            <p className="mt-2 text-dim">{out.message}</p>
            <button type="button" onClick={apply} className="btn-ghost mt-3">
              Try again
            </button>
          </div>
        )}
        {out.status === "ok" && (
          <div className="mt-3 space-y-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              {out.expectedCrc32 === null ? (
                <Badge tone="neutral">No checksum in this format</Badge>
              ) : out.crc32 === out.expectedCrc32 ? (
                <Badge tone="ok">
                  <CheckIcon className="h-3 w-3" /> Output CRC32 matches the patch
                </Badge>
              ) : (
                <Badge tone="bad">Output CRC32 mismatch</Badge>
              )}
              <span className="mono text-xs text-dim">{fmtSize(out.size)}</span>
            </div>
            <a href={out.url} download={out.fileName} className="btn-primary">
              Save {out.fileName}
            </a>
            <div className="space-y-1.5">
              <HashText label="crc32" value={out.crc32} />
              {out.expectedCrc32 && out.expectedCrc32 !== out.crc32 && (
                <HashText label="expected" value={out.expectedCrc32} />
              )}
              <HashText label="sha256" value={out.sha256} />
            </div>
            <p className="text-xs text-faint">
              Built in your browser from your own dump and the pinned patch.
              It exists only in this tab until you save it.
            </p>
          </div>
        )}
      </section>

      {pinned.length > 0 && (
        <details className="border-t border-line px-5 py-3 text-xs text-faint">
          <summary className="cursor-pointer select-none">
            Pinned patch files and what they expect
          </summary>
          <ul className="mt-3 space-y-3">
            {pinned.map((p) => (
              <li key={p.assetName + (p.base ?? "")} className="space-y-1">
                <div className="text-dim">
                  {p.label ?? p.assetName}
                  {p.base && <span className="text-faint"> · for {p.base}</span>}
                </div>
                <div className="mono truncate">
                  <a href={p.url} rel="noopener noreferrer" className="hover:text-ink hover:underline">
                    {p.assetName}
                  </a>
                  {p.archiveEntry && ` › ${p.archiveEntry.name}`} · {fmtSize(p.size)}
                </div>
                {p.sha256 && <HashText label="sha256" value={p.sha256} />}
                {p.source && (
                  <div className="mono">
                    expects CRC32 {p.source.crc32} ({fmtSize(p.source.size)})
                    {p.target && ` → produces CRC32 ${p.target.crc32} (${fmtSize(p.target.size)})`}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Step({ n, done }: { n: number; done: boolean }) {
  return (
    <span
      className={`mono flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs ${
        done ? "border-ok/40 bg-ok/10 text-ok" : "border-line bg-canvas text-dim"
      }`}
    >
      {done ? <CheckIcon className="h-3 w-3" /> : n}
    </span>
  );
}
