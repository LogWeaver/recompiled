/**
 * VirusTotal API v3 client and the scan-on-ingest decision logic, kept apart
 * from the CLI in scan-releases.ts so tests can drive it with recorded
 * responses, a fake clock and a fake sleep.
 *
 * Public-API limits this respects: 4 requests per minute (a sliding window
 * here, with exponential backoff on 429), 32 MB for `POST /files`, 650 MB
 * through `GET /files/upload_url`. Whether the upload-URL route is open to a
 * given key depends on its tier; a refusal is recorded, never hidden.
 */
import type { Build, Scan, ScanVerdict } from "../catalog/schema";

export const DIRECT_UPLOAD_LIMIT = 32 * 1024 * 1024;
export const UPLOAD_URL_LIMIT = 650 * 1024 * 1024;

export type AnalysisStatus = "queued" | "in-progress" | "completed";

export type AnalysisStats = Partial<
  Record<
    | "malicious"
    | "suspicious"
    | "harmless"
    | "undetected"
    | "timeout"
    | "confirmed-timeout"
    | "type-unsupported"
    | "failure",
    number
  >
>;

export type Summary = {
  verdict: ScanVerdict;
  detections: number;
  engines: number;
};

/**
 * How many engines must flag a file before the site withholds it. Unsigned
 * game executables and installers routinely trip one or two heuristic
 * engines out of seventy; real malware is flagged by dozens. Below this
 * count a build stays downloadable with a visible warning.
 */
export const WITHHOLD_AT = 5;

/**
 * Collapse VirusTotal's per-engine counts into our verdict.
 *
 * - "malicious":  WITHHOLD_AT or more engines flagged it (as malicious or
 *                 suspicious), finished analysis or not. The site hides it.
 * - "suspicious": a completed analysis in which one to WITHHOLD_AT - 1
 *                 engines flagged it. The site shows it with a warning.
 * - "clean":      a completed analysis with engines reporting and no flags.
 * - "pending":    anything unfinished or empty, including an in-flight
 *                 analysis with a few early flags, which the quarantine rule
 *                 holds until the analysis completes.
 */
export function summarise(
  stats: AnalysisStats | undefined,
  status: AnalysisStatus | null,
): Summary {
  const s = stats ?? {};
  const malicious = s.malicious ?? 0;
  const suspicious = s.suspicious ?? 0;
  const engines = Object.values(s).reduce((a, n) => a + (n ?? 0), 0);
  const detections = malicious + suspicious;
  let verdict: ScanVerdict;
  if (detections >= WITHHOLD_AT) verdict = "malicious";
  else if (status === "completed" && detections > 0) verdict = "suspicious";
  else if (status === "completed" && engines > 0) verdict = "clean";
  else verdict = "pending";
  return { verdict, detections, engines };
}

export function reportUrl(sha256: string): string {
  return `https://www.virustotal.com/gui/file/${sha256}`;
}

export class VirusTotalError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string | null,
  ) {
    super(message);
    this.name = "VirusTotalError";
  }
}

export type FileReport = {
  sha256: string;
  stats: AnalysisStats;
  /** Unix seconds of the last analysis, or null if never analysed. */
  lastAnalysisDate: number | null;
};

export type AnalysisReport = {
  status: AnalysisStatus;
  stats: AnalysisStats;
};

export type ClientDeps = {
  fetch: typeof fetch;
  /** Milliseconds since the epoch. */
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  log: (line: string) => void;
};

export type ClientOptions = {
  apiKey: string;
  baseUrl?: string;
  /** Sliding-window request budget. Public keys get 4. */
  requestsPerMinute?: number;
  /** Waits before retrying a 429 or 5xx, longest last; then give up. */
  backoffMs?: number[];
};

type Json = Record<string, unknown>;

export class VirusTotalClient {
  private readonly base: string;
  private readonly perMinute: number;
  private readonly backoff: number[];
  private readonly sent: number[] = [];
  /** Requests actually sent, for quota accounting in the CLI summary. */
  requests = 0;

  constructor(
    private readonly opts: ClientOptions,
    private readonly deps: ClientDeps,
  ) {
    this.base = (opts.baseUrl ?? "https://www.virustotal.com/api/v3").replace(
      /\/$/,
      "",
    );
    this.perMinute = opts.requestsPerMinute ?? 4;
    this.backoff = opts.backoffMs ?? [60_000, 120_000, 240_000];
  }

  /** `null` when VirusTotal has never seen the hash. */
  async lookup(sha256: string): Promise<FileReport | null> {
    const res = await this.request(`${this.base}/files/${sha256}`);
    if (res.status === 404) return null;
    const body = await this.okJson(res, `GET /files/${sha256}`);
    const data = body.data as Json;
    const attrs = (data.attributes ?? {}) as Json;
    return {
      sha256: String(data.id ?? sha256),
      stats: (attrs.last_analysis_stats ?? {}) as AnalysisStats,
      lastAnalysisDate:
        typeof attrs.last_analysis_date === "number"
          ? attrs.last_analysis_date
          : null,
    };
  }

  async analysis(id: string): Promise<AnalysisReport> {
    const res = await this.request(`${this.base}/analyses/${id}`);
    const body = await this.okJson(res, `GET /analyses/${id}`);
    const attrs = ((body.data as Json).attributes ?? {}) as Json;
    return {
      status: (attrs.status as AnalysisStatus) ?? "queued",
      stats: (attrs.stats ?? {}) as AnalysisStats,
    };
  }

  /**
   * Submit a file for analysis and return the analysis id. Files over the
   * direct limit go through a one-shot upload URL; a key tier that may not
   * request one surfaces as a VirusTotalError with status 403.
   */
  async upload(file: Blob, name: string): Promise<string> {
    let target = `${this.base}/files`;
    if (file.size > DIRECT_UPLOAD_LIMIT) {
      if (file.size > UPLOAD_URL_LIMIT) {
        throw new VirusTotalError(
          `${name} is larger than the ${UPLOAD_URL_LIMIT} byte upload limit`,
          413,
          "FileTooLarge",
        );
      }
      const res = await this.request(`${this.base}/files/upload_url`);
      const body = await this.okJson(res, "GET /files/upload_url");
      target = String(body.data);
    }
    const form = new FormData();
    form.append("file", file, name);
    const res = await this.request(target, { method: "POST", body: form });
    const body = await this.okJson(res, `POST ${target}`);
    return String((body.data as Json).id);
  }

  private async okJson(res: Response, what: string): Promise<Json> {
    const text = await res.text();
    let body: Json = {};
    try {
      body = JSON.parse(text) as Json;
    } catch {
      // Non-JSON error page; the status is still informative.
    }
    if (!res.ok) {
      const err = (body.error ?? {}) as Json;
      const code = typeof err.code === "string" ? err.code : null;
      const message =
        typeof err.message === "string" ? err.message : text.slice(0, 200);
      throw new VirusTotalError(
        `VirusTotal ${res.status} for ${what}: ${code ?? "error"} ${message}`,
        res.status,
        code,
      );
    }
    return body;
  }

  /** One HTTP request under the rate limit, with backoff on 429 and 5xx. */
  private async request(url: string, init: RequestInit = {}): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
      await this.throttle();
      this.requests++;
      const res = await this.deps.fetch(url, {
        ...init,
        headers: {
          ...(init.headers as Record<string, string> | undefined),
          "x-apikey": this.opts.apiKey,
          accept: "application/json",
        },
      });
      const retryable = res.status === 429 || res.status >= 500;
      if (!retryable || attempt >= this.backoff.length) return res;
      const wait = this.backoff[attempt];
      this.deps.log(
        `  VirusTotal ${res.status}; waiting ${Math.round(wait / 1000)}s before retry ${attempt + 1}/${this.backoff.length}`,
      );
      await res.body?.cancel().catch(() => {});
      await this.deps.sleep(wait);
    }
  }

  private async throttle(): Promise<void> {
    const window = 60_000;
    for (;;) {
      const now = this.deps.now();
      while (this.sent.length > 0 && now - this.sent[0] >= window) {
        this.sent.shift();
      }
      if (this.sent.length < this.perMinute) break;
      await this.deps.sleep(this.sent[0] + window - now + 50);
    }
    this.sent.push(this.deps.now());
  }
}

export type ScanDeps = {
  client: VirusTotalClient;
  now: () => number;
  log: (line: string) => void;
  /**
   * Fetch the pinned asset for upload, verifying it hashes to `sha256`.
   * Returns null if the bytes do not match (a tamper signal the caller
   * records and reports). Only called when an upload is needed.
   */
  fetchAsset: (build: Build) => Promise<Blob | null>;
};

export type ScanOutcome = {
  scan: Scan;
  /** True when the downloaded asset did not match the lockfile hash. */
  hashMismatch: boolean;
  /** True when this run submitted the file; worth polling before writing. */
  submitted: boolean;
};

/** A pending analysis older than this is submitted again. */
const STALE_ANALYSIS_MS = 7 * 24 * 60 * 60 * 1000;

function makeScan(
  sha256: string,
  prior: Scan | undefined,
  summary: Summary,
  now: number,
  analysisId: string | null,
  note?: string,
): Scan {
  const unchanged = prior?.verdict === summary.verdict;
  return {
    provider: "virustotal",
    analysisId,
    verdict: summary.verdict,
    detections: summary.detections,
    engines: summary.engines,
    scannedAt: unchanged ? prior!.scannedAt : new Date(now).toISOString(),
    reportUrl: reportUrl(sha256),
    ...(note ? { note } : {}),
  };
}

const PENDING: Summary = { verdict: "pending", detections: 0, engines: 0 };

/**
 * Decide the scan record for one build: look the hash up, fall back to the
 * analysis we already submitted, and only then upload. Never throws for a
 * per-file problem; the record says what happened instead.
 */
export async function scanBuild(
  build: Build,
  deps: ScanDeps,
): Promise<ScanOutcome> {
  const sha256 = build.sha256;
  if (!sha256) throw new Error(`${build.assetName} has no SHA-256 to scan`);
  const prior = build.scan;
  const now = deps.now();
  const done = (
    summary: Summary,
    analysisId: string | null,
    note?: string,
    extra: Partial<ScanOutcome> = {},
  ): ScanOutcome => ({
    scan: makeScan(sha256, prior, summary, now, analysisId, note),
    hashMismatch: false,
    submitted: false,
    ...extra,
  });

  try {
    const report = await deps.client.lookup(sha256);
    if (report) {
      const summary = summarise(
        report.stats,
        report.lastAnalysisDate !== null ? "completed" : null,
      );
      if (summary.verdict !== "pending") {
        return done(summary, prior?.analysisId ?? null);
      }
      // Known to VirusTotal but not analysed yet, or no engine answered.
    }

    const priorFresh =
      prior?.analysisId &&
      prior.verdict === "pending" &&
      now - Date.parse(prior.scannedAt) < STALE_ANALYSIS_MS;
    if (priorFresh) {
      const a = await deps.client.analysis(prior.analysisId!);
      const summary = summarise(a.stats, a.status);
      return done(
        summary,
        prior.analysisId,
        summary.verdict === "pending"
          ? `VirusTotal analysis ${a.status}`
          : undefined,
      );
    }

    if (build.size > UPLOAD_URL_LIMIT) {
      return done(
        PENDING,
        null,
        `Larger than VirusTotal's 650 MB upload limit; looked up by hash only.`,
      );
    }

    const blob = await deps.fetchAsset(build);
    if (!blob) {
      return done(
        PENDING,
        null,
        "Downloaded asset did not match the pinned SHA-256; not submitted.",
        { hashMismatch: true },
      );
    }

    try {
      const analysisId = await deps.client.upload(blob, build.assetName);
      deps.log(`  submitted ${build.assetName} as analysis ${analysisId}`);
      return done(PENDING, analysisId, "VirusTotal analysis queued", {
        submitted: true,
      });
    } catch (err) {
      if (err instanceof VirusTotalError && err.status === 403) {
        return done(
          PENDING,
          null,
          "Over the 32 MB limit for this API key tier; looked up by hash only.",
        );
      }
      throw err;
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    deps.log(`  error: ${message}`);
    return done(PENDING, prior?.analysisId ?? null, `Scan failed: ${message}`);
  }
}

/**
 * Poll the analyses this run submitted until each completes or the deadline
 * passes, round-robin so one slow file does not starve the rest.
 */
export async function settleAnalyses(
  pending: { build: Build; outcome: ScanOutcome }[],
  deps: Pick<ScanDeps, "client" | "now" | "log"> & {
    sleep: (ms: number) => Promise<void>;
    deadlineMs: number;
    intervalMs?: number;
  },
): Promise<void> {
  const start = deps.now();
  const open = pending.filter((p) => p.outcome.scan.analysisId);
  const interval = deps.intervalMs ?? 30_000;
  while (open.length > 0 && deps.now() - start < deps.deadlineMs) {
    for (let i = open.length - 1; i >= 0; i--) {
      const { build, outcome } = open[i];
      const id = outcome.scan.analysisId!;
      let a: AnalysisReport;
      try {
        a = await deps.client.analysis(id);
      } catch (err) {
        deps.log(`  ${build.assetName}: ${(err as Error).message}`);
        continue;
      }
      const summary = summarise(a.stats, a.status);
      if (summary.verdict === "pending") continue;
      outcome.scan = makeScan(
        build.sha256!,
        build.scan,
        summary,
        deps.now(),
        id,
      );
      deps.log(
        `  ${build.assetName}: ${summary.verdict} (${summary.detections}/${summary.engines})`,
      );
      open.splice(i, 1);
    }
    if (open.length > 0) await deps.sleep(interval);
  }
  for (const { build } of open) {
    deps.log(`  ${build.assetName}: analysis still running; recorded as pending`);
  }
}
