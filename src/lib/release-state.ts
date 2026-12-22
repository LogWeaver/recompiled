import type { Build, Scan } from "../../catalog/schema";

/**
 * The quarantine rule. Pure, so it runs in the browser (the download panel
 * counts down live) and under `node --test`.
 *
 * A build is one of:
 *
 * - released:    shown with a download button. Either its scan came back
 *                clean, a few engines flagged it but fewer than the
 *                withholding threshold (shown with a warning), its scan has
 *                been pending for longer than the quarantine window with no
 *                engine flagging it, or it was pinned before scanning
 *                existed and carries no scan record.
 * - quarantined: shown, but with no download button, while the scan is
 *                pending. A pending scan with zero detections is released
 *                when the window elapses; one with detections stays held
 *                until a re-scan reaches a verdict.
 * - hidden:      not shown at all. Enough engines flagged it to cross the
 *                withholding threshold (see WITHHOLD_AT in
 *                scripts/virustotal.ts).
 */

export const QUARANTINE_HOURS = 72;
export const QUARANTINE_MS = QUARANTINE_HOURS * 60 * 60 * 1000;

export type ReleaseState =
  | {
      status: "released";
      reason: "clean" | "flagged" | "unscanned" | "window-elapsed";
    }
  | {
      status: "quarantined";
      reason: "pending";
      /** ISO time the window closes, or null when detections hold it open. */
      releaseAt: string | null;
      /** Whole hours until releaseAt, at least 1; null when releaseAt is. */
      hoursLeft: number | null;
    }
  | { status: "hidden"; reason: "malicious" };

export function releaseState(
  build: Pick<Build, "scan">,
  now: number | Date,
): ReleaseState {
  const scan = build.scan;
  if (!scan) return { status: "released", reason: "unscanned" };
  return scanState(scan, typeof now === "number" ? now : now.getTime());
}

function scanState(scan: Scan, now: number): ReleaseState {
  switch (scan.verdict) {
    case "clean":
      return { status: "released", reason: "clean" };
    case "malicious":
      return { status: "hidden", reason: "malicious" };
    case "suspicious":
      return { status: "released", reason: "flagged" };
    case "pending": {
      if (scan.detections > 0) {
        return {
          status: "quarantined",
          reason: "pending",
          releaseAt: null,
          hoursLeft: null,
        };
      }
      const releaseAt = Date.parse(scan.scannedAt) + QUARANTINE_MS;
      if (now > releaseAt) {
        return { status: "released", reason: "window-elapsed" };
      }
      return {
        status: "quarantined",
        reason: "pending",
        releaseAt: new Date(releaseAt).toISOString(),
        hoursLeft: Math.max(1, Math.ceil((releaseAt - now) / 3_600_000)),
      };
    }
  }
}

export function isReleased(build: Pick<Build, "scan">, now: number | Date) {
  return releaseState(build, now).status === "released";
}

/** True for builds the site must not show or index at all. Needs no clock. */
export function isHidden(build: Pick<Build, "scan">): boolean {
  return build.scan?.verdict === "malicious";
}
