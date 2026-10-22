import { bytes, percent } from "../format";
import type { Progress } from "../types";

const labels: Record<Progress["phase"], string> = {
  download: "Downloading and hashing",
  verify: "Verifying SHA-256",
  extract: "Extracting",
  fingerprint: "Fingerprinting your file",
};

export function ProgressBar({ progress, fallback }: { progress: Progress | null; fallback: string }) {
  const pct = progress ? percent(progress.done, progress.total) : null;
  const isBytes = progress?.phase !== "extract";
  let detail = "";
  if (progress) {
    if (isBytes) {
      detail = progress.total
        ? `${bytes(progress.done)} of ${bytes(progress.total)}`
        : bytes(progress.done);
    } else {
      detail = progress.total
        ? `${progress.done} of ${progress.total} files`
        : `${progress.done} files`;
    }
  }
  return (
    <div className="progress" role="progressbar" aria-valuenow={pct ?? undefined}>
      <div className="progress-head">
        <span>{progress ? labels[progress.phase] : fallback}</span>
        <span className="muted">
          {detail}
          {pct !== null ? ` · ${pct.toFixed(pct < 10 ? 1 : 0)}%` : ""}
        </span>
      </div>
      <div className="progress-track">
        <div
          className={pct === null ? "progress-fill indeterminate" : "progress-fill"}
          style={pct === null ? undefined : { width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
