import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import type { Build, Scan } from "../catalog/schema";
import {
  DIRECT_UPLOAD_LIMIT,
  UPLOAD_URL_LIMIT,
  VirusTotalClient,
  VirusTotalError,
  scanBuild,
  settleAnalyses,
  summarise,
  type ClientDeps,
} from "../scripts/virustotal";

const FIXTURES = path.join(import.meta.dirname, "fixtures", "virustotal");
const SHA = "6cdd4fe06f3f9b095e99c86fef70b9265cc921fb6faa7ba1e18e94e90ed0b345";
const ANALYSIS_ID =
  "NmNkZDRmZTA2ZjNmOWIwOTVlOTljODZmZWY3MGIyNjVjYzkyMWZiNmZhYTdiYTFlMTg5NGU5MGVkMGIzNDU6MTc2MTEwMDAwMA==";
const T0 = Date.parse("2026-10-22T06:00:00.000Z");

function fixture(name: string): unknown {
  return JSON.parse(readFileSync(path.join(FIXTURES, `${name}.json`), "utf8"));
}

type Reply = { status: number; body: string };
const reply = (status: number, name: string): Reply => ({
  status,
  body: JSON.stringify(fixture(name)),
});

/**
 * A recorded VirusTotal: each route holds a queue of replies, consumed in
 * order, the last one repeating. Every request is logged for assertions.
 */
function recordedApi(routes: Record<string, Reply[]>) {
  const calls: { method: string; url: string; init: RequestInit }[] = [];
  const queues = new Map(Object.entries(routes).map(([k, v]) => [k, [...v]]));
  const fetch: typeof globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    const method = (init.method ?? "GET").toUpperCase();
    calls.push({ method, url, init });
    const { pathname } = new URL(url);
    const key = `${method} ${pathname}`;
    const queue = queues.get(key);
    if (!queue || queue.length === 0) {
      throw new Error(`unexpected request ${key}`);
    }
    const r = queue.length > 1 ? queue.shift()! : queue[0];
    return new Response(r.body, {
      status: r.status,
      headers: { "content-type": "application/json" },
    });
  };
  return { fetch, calls };
}

function clock() {
  let t = T0;
  const sleeps: number[] = [];
  const deps: ClientDeps = {
    fetch: () => {
      throw new Error("fetch not wired");
    },
    now: () => t,
    sleep: async (ms) => {
      sleeps.push(ms);
      t += ms;
    },
    log: () => {},
  };
  return { deps, sleeps, advance: (ms: number) => void (t += ms) };
}

function client(
  routes: Record<string, Reply[]>,
  opts: { backoffMs?: number[] } = {},
) {
  const api = recordedApi(routes);
  const { deps: base, sleeps, advance } = clock();
  const deps: ClientDeps = { ...base, fetch: api.fetch };
  const vt = new VirusTotalClient({ apiKey: "test-key", ...opts }, deps);
  return { vt, deps, sleeps, advance, calls: api.calls };
}

function build(over: Partial<Build> = {}): Build {
  return {
    platform: "linux",
    arch: "x64",
    label: "Linux (x64)",
    assetName: "2Ship-Battler-Bravo-Linux.zip",
    url: "https://github.com/2ship2harkinian/2ship2harkinian/releases/download/5.0.1/2Ship-Battler-Bravo-Linux.zip",
    size: 16262941,
    sha256: SHA,
    hashSource: "github-digest",
    ...over,
  };
}

const priorPending: Scan = {
  provider: "virustotal",
  analysisId: null,
  verdict: "pending",
  detections: 0,
  engines: 0,
  scannedAt: "2026-10-21T06:00:00.000Z",
  reportUrl: `https://www.virustotal.com/gui/file/${SHA}`,
  note: "Larger than VirusTotal's 650 MB upload limit; looked up by hash only.",
};

const smallBlob = () => new Blob([new Uint8Array(16)]);

describe("summarise", () => {
  it("is clean only for a completed analysis with engines reporting", () => {
    assert.equal(summarise({ undetected: 60 }, "completed").verdict, "clean");
    assert.equal(summarise({ undetected: 60 }, "in-progress").verdict, "pending");
    assert.equal(summarise({ undetected: 60 }, null).verdict, "pending");
    assert.equal(summarise({}, "completed").verdict, "pending");
    assert.equal(summarise(undefined, "completed").verdict, "pending");
  });

  it("withholds at five flags, warns below that, and waits mid-analysis", () => {
    // Five or more engines agree: malicious, even before the analysis ends.
    assert.equal(
      summarise({ malicious: 5, undetected: 60 }, "completed").verdict,
      "malicious",
    );
    assert.equal(
      summarise({ malicious: 3, suspicious: 2, undetected: 5 }, "in-progress")
        .verdict,
      "malicious",
    );
    // One to four on a finished analysis: shown with a warning.
    for (const stats of [
      { malicious: 1, undetected: 72 },
      { malicious: 3, suspicious: 1, undetected: 69 },
      { suspicious: 1, undetected: 5 },
    ]) {
      assert.equal(summarise(stats, "completed").verdict, "suspicious");
    }
    // A few early flags on an unfinished analysis stay pending (and held).
    assert.equal(
      summarise({ malicious: 1, suspicious: 2, undetected: 5 }, "in-progress")
        .verdict,
      "pending",
    );
  });

  it("counts detections and every engine that answered", () => {
    const s = summarise(
      { malicious: 2, suspicious: 1, undetected: 60, "type-unsupported": 7 },
      "completed",
    );
    assert.equal(s.detections, 3);
    assert.equal(s.engines, 70);
  });
});

describe("VirusTotalClient", () => {
  it("sends the key, parses a file report and maps 404 to null", async () => {
    const { vt, calls } = client({
      [`GET /api/v3/files/${SHA}`]: [reply(404, "not-found")],
      "GET /api/v3/files/a46664a01623ad5d7cc82d29a9889699f6a98c9501c7a959a089f34380c1f078":
        [reply(200, "file-clean")],
    });
    assert.equal(await vt.lookup(SHA), null);
    const report = await vt.lookup(
      "a46664a01623ad5d7cc82d29a9889699f6a98c9501c7a959a089f34380c1f078",
    );
    assert.equal(report?.lastAnalysisDate, 1761100000);
    assert.equal(report?.stats.undetected, 64);
    const headers = calls[0].init.headers as Record<string, string>;
    assert.equal(headers["x-apikey"], "test-key");
  });

  it("paces itself to the public limit of 4 requests a minute", async () => {
    const { vt, sleeps, calls } = client({
      [`GET /api/v3/files/${SHA}`]: [reply(404, "not-found")],
    });
    for (let i = 0; i < 5; i++) await vt.lookup(SHA);
    assert.equal(calls.length, 5);
    assert.equal(sleeps.length, 1, "only the fifth request waits");
    assert.ok(sleeps[0] >= 60_000 && sleeps[0] < 61_000, `slept ${sleeps[0]}`);
  });

  it("backs off on 429 and retries, then gives up with the error code", async () => {
    const { vt, sleeps } = client(
      {
        [`GET /api/v3/files/${SHA}`]: [
          reply(429, "quota-exceeded"),
          reply(200, "file-unanalysed"),
        ],
      },
      { backoffMs: [1_000, 2_000] },
    );
    const report = await vt.lookup(SHA);
    assert.ok(report);
    assert.deepEqual(sleeps, [1_000]);

    const exhausted = client(
      { [`GET /api/v3/files/${SHA}`]: [reply(429, "quota-exceeded")] },
      { backoffMs: [1_000, 2_000] },
    );
    await assert.rejects(exhausted.vt.lookup(SHA), (err: unknown) => {
      assert.ok(err instanceof VirusTotalError);
      assert.equal(err.status, 429);
      assert.equal(err.code, "QuotaExceededError");
      return true;
    });
    assert.deepEqual(exhausted.sleeps, [1_000, 2_000]);
  });

  it("uploads small files directly and large ones through a one-shot URL", async () => {
    const { vt, calls } = client({
      "POST /api/v3/files": [reply(200, "upload-accepted")],
      "GET /api/v3/files/upload_url": [reply(200, "upload-url")],
      "POST /_ah/upload/AMmfu6b-fixture-one-shot-upload-url/": [
        reply(200, "upload-accepted"),
      ],
    });
    assert.equal(await vt.upload(smallBlob(), "small.zip"), ANALYSIS_ID);
    assert.equal(calls[0].method, "POST");
    assert.ok(calls[0].init.body instanceof FormData);
    const form = calls[0].init.body as FormData;
    assert.equal((form.get("file") as File).name, "small.zip");

    const big = new Blob([new Uint8Array(DIRECT_UPLOAD_LIMIT + 1)]);
    assert.equal(await vt.upload(big, "big.zip"), ANALYSIS_ID);
    assert.equal(calls[1].url, "https://www.virustotal.com/api/v3/files/upload_url");
    assert.equal(
      calls[2].url,
      "https://www.virustotal.com/_ah/upload/AMmfu6b-fixture-one-shot-upload-url/",
    );
  });

  it("refuses files over the 650 MB ceiling without a request", async () => {
    const { vt, calls } = client({});
    const huge = { size: UPLOAD_URL_LIMIT + 1 } as Blob;
    await assert.rejects(vt.upload(huge, "huge.zip"), /650|upload limit/);
    assert.equal(calls.length, 0);
  });
});

describe("scanBuild", () => {
  it("records a clean verdict from a hash lookup alone", async () => {
    const { vt, deps, calls } = client({
      [`GET /api/v3/files/${SHA}`]: [reply(200, "file-clean")],
    });
    const { scan, submitted, hashMismatch } = await scanBuild(build(), {
      client: vt,
      now: deps.now,
      log: deps.log,
      fetchAsset: async () => {
        throw new Error("must not download a known file");
      },
    });
    assert.equal(calls.length, 1);
    assert.equal(submitted, false);
    assert.equal(hashMismatch, false);
    assert.deepEqual(scan, {
      provider: "virustotal",
      analysisId: null,
      verdict: "clean",
      detections: 0,
      engines: 76,
      scannedAt: new Date(T0).toISOString(),
      reportUrl: `https://www.virustotal.com/gui/file/${SHA}`,
    });
  });

  it("records malicious and suspicious verdicts with their counts", async () => {
    for (const [name, verdict, detections] of [
      ["file-malicious", "malicious", 9],
      ["file-suspicious", "suspicious", 1],
    ] as const) {
      const { vt, deps } = client({
        [`GET /api/v3/files/${SHA}`]: [reply(200, name)],
      });
      const { scan } = await scanBuild(build(), {
        client: vt,
        now: deps.now,
        log: deps.log,
        fetchAsset: async () => null,
      });
      assert.equal(scan.verdict, verdict);
      assert.equal(scan.detections, detections);
    }
  });

  it("uploads an unknown file and reports the queued analysis", async () => {
    const { vt, deps, calls } = client({
      [`GET /api/v3/files/${SHA}`]: [reply(404, "not-found")],
      "POST /api/v3/files": [reply(200, "upload-accepted")],
    });
    let fetched = 0;
    const { scan, submitted } = await scanBuild(build(), {
      client: vt,
      now: deps.now,
      log: deps.log,
      fetchAsset: async () => {
        fetched++;
        return smallBlob();
      },
    });
    assert.equal(fetched, 1);
    assert.equal(submitted, true);
    assert.equal(calls.length, 2);
    assert.equal(scan.verdict, "pending");
    assert.equal(scan.analysisId, ANALYSIS_ID);
    assert.match(scan.note ?? "", /queued/);
  });

  it("checks the analysis it already submitted instead of uploading again", async () => {
    const { vt, deps, calls } = client({
      [`GET /api/v3/files/${SHA}`]: [reply(404, "not-found")],
      [`GET /api/v3/analyses/${ANALYSIS_ID}`]: [
        reply(200, "analysis-completed-clean"),
      ],
    });
    const prior: Scan = {
      ...priorPending,
      analysisId: ANALYSIS_ID,
      note: "VirusTotal analysis queued",
    };
    const { scan } = await scanBuild(build({ scan: prior }), {
      client: vt,
      now: deps.now,
      log: deps.log,
      fetchAsset: async () => {
        throw new Error("must not re-download");
      },
    });
    assert.equal(calls.length, 2);
    assert.equal(scan.verdict, "clean");
    assert.equal(scan.engines, 75);
    assert.equal(scan.analysisId, ANALYSIS_ID);
    assert.equal(scan.scannedAt, new Date(T0).toISOString(), "new verdict, new time");
    assert.equal(scan.note, undefined);
  });

  it("keeps scannedAt while a re-check stays pending, so the window holds", async () => {
    const { vt, deps } = client({
      [`GET /api/v3/files/${SHA}`]: [reply(404, "not-found")],
      [`GET /api/v3/analyses/${ANALYSIS_ID}`]: [reply(200, "analysis-queued")],
    });
    const prior: Scan = { ...priorPending, analysisId: ANALYSIS_ID };
    const { scan } = await scanBuild(build({ scan: prior }), {
      client: vt,
      now: deps.now,
      log: deps.log,
      fetchAsset: async () => null,
    });
    assert.equal(scan.verdict, "pending");
    assert.equal(scan.scannedAt, priorPending.scannedAt);
    assert.match(scan.note ?? "", /queued/);
  });

  it("never skips a file over the upload ceiling: pending with a note", async () => {
    const { vt, deps, calls } = client({
      [`GET /api/v3/files/${SHA}`]: [reply(404, "not-found")],
    });
    const { scan } = await scanBuild(build({ size: UPLOAD_URL_LIMIT + 1 }), {
      client: vt,
      now: deps.now,
      log: deps.log,
      fetchAsset: async () => {
        throw new Error("must not download what cannot be uploaded");
      },
    });
    assert.equal(calls.length, 1, "looked up by hash only");
    assert.equal(scan.verdict, "pending");
    assert.equal(scan.analysisId, null);
    assert.match(scan.note ?? "", /650 MB/);
  });

  it("records a key tier that may not use the upload URL as pending", async () => {
    const { vt, deps } = client({
      [`GET /api/v3/files/${SHA}`]: [reply(404, "not-found")],
      "GET /api/v3/files/upload_url": [reply(403, "upload-url-forbidden")],
    });
    const { scan, submitted } = await scanBuild(
      build({ size: DIRECT_UPLOAD_LIMIT + 1 }),
      {
        client: vt,
        now: deps.now,
        log: deps.log,
        fetchAsset: async () => new Blob([new Uint8Array(DIRECT_UPLOAD_LIMIT + 1)]),
      },
    );
    assert.equal(submitted, false);
    assert.equal(scan.verdict, "pending");
    assert.match(scan.note ?? "", /32 MB limit for this API key tier/);
  });

  it("flags a downloaded asset that no longer matches its pinned hash", async () => {
    const { vt, deps, calls } = client({
      [`GET /api/v3/files/${SHA}`]: [reply(404, "not-found")],
    });
    const { scan, hashMismatch } = await scanBuild(build(), {
      client: vt,
      now: deps.now,
      log: deps.log,
      fetchAsset: async () => null,
    });
    assert.equal(hashMismatch, true);
    assert.equal(calls.length, 1, "nothing was uploaded");
    assert.equal(scan.verdict, "pending");
    assert.match(scan.note ?? "", /did not match/);
  });

  it("turns an API failure into a pending record, not a crash", async () => {
    const { vt, deps } = client({}, { backoffMs: [] });
    const { scan } = await scanBuild(build(), {
      client: vt,
      now: deps.now,
      log: deps.log,
      fetchAsset: async () => null,
    });
    assert.equal(scan.verdict, "pending");
    assert.match(scan.note ?? "", /Scan failed/);
  });

  it("refuses a build without a hash", async () => {
    const { vt, deps } = client({});
    await assert.rejects(
      scanBuild(build({ sha256: null, hashSource: "unavailable" }), {
        client: vt,
        now: deps.now,
        log: deps.log,
        fetchAsset: async () => null,
      }),
      /no SHA-256/,
    );
  });
});

describe("settleAnalyses", () => {
  it("polls submitted analyses until they complete and updates the record", async () => {
    const { vt, deps, sleeps } = client({
      [`GET /api/v3/analyses/${ANALYSIS_ID}`]: [
        reply(200, "analysis-queued"),
        reply(200, "analysis-queued"),
        reply(200, "analysis-completed-clean"),
      ],
    });
    const pending = {
      build: build(),
      outcome: {
        scan: { ...priorPending, analysisId: ANALYSIS_ID },
        hashMismatch: false,
        submitted: true,
      },
    };
    await settleAnalyses([pending], {
      client: vt,
      now: deps.now,
      log: deps.log,
      sleep: deps.sleep,
      deadlineMs: 600_000,
      intervalMs: 30_000,
    });
    assert.equal(pending.outcome.scan.verdict, "clean");
    assert.equal(pending.outcome.scan.engines, 75);
    assert.deepEqual(sleeps, [30_000, 30_000]);
  });

  it("leaves a slow analysis pending once the deadline passes", async () => {
    const { vt, deps } = client({
      [`GET /api/v3/analyses/${ANALYSIS_ID}`]: [reply(200, "analysis-queued")],
    });
    const pending = {
      build: build(),
      outcome: {
        scan: { ...priorPending, analysisId: ANALYSIS_ID },
        hashMismatch: false,
        submitted: true,
      },
    };
    await settleAnalyses([pending], {
      client: vt,
      now: deps.now,
      log: deps.log,
      sleep: deps.sleep,
      deadlineMs: 90_000,
      intervalMs: 30_000,
    });
    assert.equal(pending.outcome.scan.verdict, "pending");
  });
});
