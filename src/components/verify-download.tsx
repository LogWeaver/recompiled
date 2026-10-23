"use client";

import Link from "next/link";
import { useState } from "react";
import type { HashIndexEntry } from "@/lib/catalog";
import { fmtSize, PLATFORM_LABEL } from "@/lib/format";
import { hashFile } from "@/lib/hash";
import { Badge, CheckIcon } from "./badge";
import { Dropzone, ProgressBar } from "./dropzone";
import { HashText } from "./hash-text";

type State =
  | { status: "idle" }
  | { status: "hashing"; name: string; progress: number }
  | {
      status: "done";
      source: string;
      size: number | null;
      sha256: string;
      match: HashIndexEntry | null;
    }
  | { status: "error"; message: string };

function normalise(input: string): string | null {
  const hex = input.trim().toLowerCase().replace(/^sha256:/, "");
  return /^[0-9a-f]{64}$/.test(hex) ? hex : null;
}

export function VerifyDownload({ index }: { index: HashIndexEntry[] }) {
  const [state, setState] = useState<State>({ status: "idle" });
  const [pasted, setPasted] = useState("");

  const lookup = (sha256: string) =>
    index.find((e) => e.sha256 === sha256) ?? null;

  async function checkFile(file: File) {
    setState({ status: "hashing", name: file.name, progress: 0 });
    try {
      const { sha256 } = await hashFile(file, ["sha256"], (progress) =>
        setState({ status: "hashing", name: file.name, progress }),
      );
      setState({
        status: "done",
        source: file.name,
        size: file.size,
        sha256,
        match: lookup(sha256),
      });
    } catch (err) {
      setState({
        status: "error",
        message: err instanceof Error ? err.message : "Could not read the file.",
      });
    }
  }

  function checkPasted(e: React.FormEvent) {
    e.preventDefault();
    const sha256 = normalise(pasted);
    if (!sha256) {
      setState({
        status: "error",
        message: "That is not a SHA-256 hash. Expected 64 hexadecimal characters.",
      });
      return;
    }
    setState({
      status: "done",
      source: "pasted hash",
      size: null,
      sha256,
      match: lookup(sha256),
    });
  }

  return (
    <div className="space-y-5">
      <Dropzone
        onFile={checkFile}
        disabled={state.status === "hashing"}
        title="Drop a downloaded file here"
        hint="Hashed in your browser with SHA-256. Nothing is uploaded, and large files are fine."
      />

      <form onSubmit={checkPasted} className="flex gap-2">
        <input
          value={pasted}
          onChange={(e) => setPasted(e.target.value)}
          placeholder="or paste a SHA-256 hash"
          spellCheck={false}
          className="hash min-w-0 flex-1 rounded-lg border border-line bg-panel px-3 py-2 text-sm placeholder:font-sans placeholder:text-faint focus:border-accent focus:outline-none"
        />
        <button type="submit" className="btn-ghost">
          Look up
        </button>
      </form>

      {state.status === "hashing" && (
        <div className="rounded-lg border border-line bg-panel p-4 text-sm">
          <div className="flex items-center justify-between gap-3">
            <span className="truncate text-dim">Hashing {state.name}</span>
            <span className="mono text-faint">
              {Math.round(state.progress * 100)}%
            </span>
          </div>
          <div className="mt-3">
            <ProgressBar value={state.progress} />
          </div>
        </div>
      )}

      {state.status === "error" && (
        <p className="rounded-lg border border-bad/30 bg-bad/10 p-4 text-sm text-bad">
          {state.message}
        </p>
      )}

      {state.status === "done" && (
        <div
          className={`rounded-xl border p-5 ${
            state.match
              ? "border-ok/30 bg-ok/5"
              : "border-warn/30 bg-warn/5"
          }`}
        >
          {state.match ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="ok">
                  <CheckIcon className="h-3 w-3" />{" "}
                  {state.match.current ? "Verified" : "Verified, earlier release"}
                </Badge>
                <span className="text-sm text-dim">
                  {state.match.current
                    ? "matches a build pinned in the catalog"
                    : "matches a release the catalog pinned before the current one"}
                </span>
              </div>
              <h3 className="mt-3 text-lg font-semibold tracking-tight">
                {state.match.title}
              </h3>
              <p className="mt-1 text-sm text-dim">
                {state.match.project} <span className="mono">{state.match.tag}</span>
                {" · "}
                {state.match.label ??
                  (state.match.platform ? PLATFORM_LABEL[state.match.platform] : "")}
                {" · "}
                <span className="mono">{state.match.assetName}</span>
                {" · "}
                {fmtSize(state.match.size)}
              </p>
              {state.size !== null && state.size !== state.match.size && (
                <p className="mt-2 text-sm text-warn">
                  The hash matches but the size differs from the catalog entry,
                  which should not happen. Treat this file with suspicion.
                </p>
              )}
              <Link
                href={
                  state.match.kind === "tool"
                    ? "/#launcher-heading"
                    : `/${state.match.kind}s/${state.match.slug}`
                }
                className="btn-ghost mt-4"
              >
                {state.match.kind === "tool"
                  ? "Open the launcher section"
                  : `Open the ${state.match.kind} page for ${
                      state.match.kind === "patch" ? "the browser patcher" : "setup steps"
                    }`}
              </Link>
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="warn">No match</Badge>
                <span className="text-sm text-dim">
                  this hash is not in the catalog
                </span>
              </div>
              <p className="mt-3 text-sm text-dim">
                Either the file is a release we have not pinned yet, it was
                downloaded from somewhere other than the upstream release, or
                it did not download completely. Do not run it until you have
                confirmed where it came from. Compare the hash below against the
                one on the game page.
              </p>
            </>
          )}

          <div className="mt-4">
            <HashText label="sha256" value={state.sha256} />
            <p className="mono mt-2 text-xs text-faint">
              {state.source}
              {state.size !== null ? ` · ${fmtSize(state.size)}` : ""}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
