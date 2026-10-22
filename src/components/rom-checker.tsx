"use client";

import { useState } from "react";
import type { HashAlgorithm, RequiredFile } from "../../catalog/schema";
import { fmtSize } from "@/lib/format";
import { hashFile } from "@/lib/hash";
import { Badge, CheckIcon } from "./badge";
import { Dropzone, ProgressBar } from "./dropzone";
import { HashText } from "./hash-text";

type Match = { requirement: string; revision: string };

type State =
  | { status: "idle" }
  | { status: "hashing"; name: string; progress: number }
  | {
      status: "done";
      name: string;
      size: number;
      hashes: Partial<Record<HashAlgorithm, string>>;
      match: Match | null;
    }
  | { status: "error"; message: string };

export function RomChecker({ requirements }: { requirements: RequiredFile[] }) {
  const [state, setState] = useState<State>({ status: "idle" });

  const algorithms = Array.from(
    new Set(
      requirements.flatMap((r) => r.fingerprints.map((f) => f.algorithm)),
    ),
  );
  if (algorithms.length === 0) return null;

  async function check(file: File) {
    setState({ status: "hashing", name: file.name, progress: 0 });
    try {
      const hashes = await hashFile(file, algorithms, (progress) =>
        setState({ status: "hashing", name: file.name, progress }),
      );
      let match: Match | null = null;
      outer: for (const r of requirements) {
        for (const f of r.fingerprints) {
          if (hashes[f.algorithm] === f.value) {
            match = { requirement: r.label, revision: f.label };
            break outer;
          }
        }
      }
      setState({ status: "done", name: file.name, size: file.size, hashes, match });
    } catch (err) {
      setState({
        status: "error",
        message: err instanceof Error ? err.message : "Could not read the file.",
      });
    }
  }

  return (
    <div className="space-y-4">
      <Dropzone
        onFile={check}
        disabled={state.status === "hashing"}
        title="Drop your file here to check it"
        hint="Hashed in your browser. Nothing is uploaded."
      />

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
        <div className="rounded-lg border border-line bg-panel p-4">
          <div className="flex flex-wrap items-center gap-2">
            {state.match ? (
              <Badge tone="ok">
                <CheckIcon className="h-3 w-3" /> Supported: {state.match.revision}
              </Badge>
            ) : (
              <Badge tone="warn">Not a supported revision</Badge>
            )}
            <span className="mono truncate text-xs text-dim">
              {state.name} · {fmtSize(state.size)}
            </span>
          </div>

          {state.match ? (
            <p className="mt-3 text-sm text-dim">
              This file matches the {state.match.revision} fingerprint for{" "}
              {state.match.requirement.toLowerCase()}. You are good to go.
            </p>
          ) : (
            <p className="mt-3 text-sm text-dim">
              The hash does not match any revision this port lists. Make sure
              the dump is complete and in the expected byte order (.z64 for
              N64; .n64 and .v64 dumps hash differently), and that it is the
              right region.
            </p>
          )}

          <div className="mt-3 space-y-2">
            {algorithms.map((a) =>
              state.hashes[a] ? (
                <HashText key={a} label={a} value={state.hashes[a]!} />
              ) : null,
            )}
          </div>
        </div>
      )}
    </div>
  );
}
