import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Build, Scan } from "../catalog/schema";
import {
  isHidden,
  isReleased,
  QUARANTINE_MS,
  releaseState,
} from "../src/lib/release-state";

const SCANNED_AT = "2026-10-20T12:00:00.000Z";
const T0 = Date.parse(SCANNED_AT);
const HOUR = 3_600_000;

const unscanned: Pick<Build, "scan"> = {};

/** A build with a scan record; defaults to a fresh pending scan. */
function build(scan: Partial<Scan> = {}): Pick<Build, "scan"> {
  return {
    scan: {
      provider: "virustotal",
      analysisId: null,
      verdict: "pending",
      detections: 0,
      engines: 0,
      scannedAt: SCANNED_AT,
      reportUrl: "https://www.virustotal.com/gui/file/" + "0".repeat(64),
      ...scan,
    },
  };
}

describe("releaseState", () => {
  it("releases a build with no scan record (pinned before scanning existed)", () => {
    assert.deepEqual(releaseState(unscanned, T0), {
      status: "released",
      reason: "unscanned",
    });
  });

  it("releases a clean build immediately", () => {
    const b = build({ verdict: "clean", engines: 70 });
    assert.deepEqual(releaseState(b, T0), {
      status: "released",
      reason: "clean",
    });
  });

  it("hides a malicious build regardless of time", () => {
    const b = build({ verdict: "malicious", detections: 9, engines: 70 });
    assert.deepEqual(releaseState(b, T0 + 365 * 24 * HOUR), {
      status: "hidden",
      reason: "malicious",
    });
    assert.equal(isHidden(b), true);
    assert.equal(isHidden(build({ verdict: "pending" })), false);
    assert.equal(isHidden(unscanned), false);
  });

  it("releases a build a few engines flagged, marked as flagged", () => {
    const b = build({ verdict: "suspicious", detections: 2, engines: 73 });
    assert.deepEqual(releaseState(b, T0), {
      status: "released",
      reason: "flagged",
    });
    assert.equal(isHidden(b), false);
    assert.equal(isReleased(b, T0), true);
  });

  it("quarantines a fresh pending scan with a 72 hour countdown", () => {
    const state = releaseState(build(), T0);
    assert.equal(state.status, "quarantined");
    assert.equal(state.status === "quarantined" && state.hoursLeft, 72);
    assert.equal(
      state.status === "quarantined" && state.releaseAt,
      new Date(T0 + QUARANTINE_MS).toISOString(),
    );
  });

  it("counts whole hours down and never shows zero", () => {
    const at = (ms: number) => {
      const s = releaseState(build(), T0 + ms);
      return s.status === "quarantined" ? s.hoursLeft : s;
    };
    assert.equal(at(1 * HOUR), 71);
    assert.equal(at(70.5 * HOUR), 2);
    assert.equal(at(71.5 * HOUR), 1);
    assert.equal(at(72 * HOUR - 1), 1);
  });

  it("holds exactly at the window and releases just after it", () => {
    assert.equal(releaseState(build(), T0 + QUARANTINE_MS).status, "quarantined");
    assert.deepEqual(releaseState(build(), T0 + QUARANTINE_MS + 1), {
      status: "released",
      reason: "window-elapsed",
    });
    assert.equal(isReleased(build(), T0 + 100 * HOUR), true);
  });

  it("keeps a pending build with detections held indefinitely", () => {
    const b = build({ verdict: "pending", detections: 1, engines: 10 });
    const state = releaseState(b, T0 + 1000 * HOUR);
    assert.deepEqual(state, {
      status: "quarantined",
      reason: "pending",
      releaseAt: null,
      hoursLeft: null,
    });
  });

  it("accepts a Date as the clock", () => {
    assert.equal(
      releaseState(build(), new Date(T0 + QUARANTINE_MS + HOUR)).status,
      "released",
    );
  });
});
