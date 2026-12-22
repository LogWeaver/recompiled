"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import type { Build, Platform } from "../../catalog/schema";
import { fmtDate, fmtSize, PLATFORM_LABEL } from "@/lib/format";
import { detectPlatform } from "@/lib/hash";
import {
  isHidden,
  QUARANTINE_HOURS,
  releaseState,
  type ReleaseState,
} from "@/lib/release-state";
import { Badge, CheckIcon } from "./badge";
import { HashText } from "./hash-text";

const ORDER: Platform[] = ["windows", "macos", "linux"];

const sourceNote: Record<Build["hashSource"], string> = {
  "github-digest":
    "SHA-256 published by GitHub for this asset and pinned in our lockfile.",
  downloaded:
    "SHA-256 computed by Recompiled from the upstream asset and pinned in our lockfile.",
  unavailable: "No digest is available for this asset yet.",
};

const attestedLabel: Record<NonNullable<Build["attested"]>["kind"], string> = {
  sha256sums: "Matches upstream SHA256SUMS",
  minisign: "Signed by upstream (minisign)",
  gpg: "Signed by upstream (GPG)",
};

const noop = () => () => {};

/**
 * The clock the quarantine rule runs against. The page is prerendered, so
 * on the server (and during hydration) there is no trustworthy "now": the
 * snapshot is null and pending builds render as held without a countdown.
 * The first client render fixes a single timestamp for the page's lifetime,
 * which keeps the snapshot stable for React.
 */
let clientNow: number | null = null;
function getClientNow(): number {
  if (clientNow === null) clientNow = Date.now();
  return clientNow;
}

function stateFor(build: Build, now: number | null): ReleaseState {
  // With no clock, evaluate at the moment the scan was recorded: a pending
  // build is then always inside its window, which is the safe answer.
  const at = now ?? (build.scan ? Date.parse(build.scan.scannedAt) : 0);
  return releaseState(build, at);
}

export function DownloadPanel({
  builds,
  release,
  projectName,
  releasesHref,
}: {
  builds: Build[];
  release: {
    tag: string;
    url: string;
    publishedAt: string | null;
    prerelease: boolean;
  };
  projectName: string;
  /** Where the entry's release history lives, e.g. "/games/<slug>/releases". */
  releasesHref?: string;
}) {
  const now = useSyncExternalStore(noop, getClientNow, () => null);
  const visible = builds.filter((b) => !isHidden(b));
  const withheld = builds.filter(isHidden);
  const platforms = ORDER.filter((p) => visible.some((b) => b.platform === p));
  const detected = useSyncExternalStore(noop, detectPlatform, () => null);
  const [choice, setChoice] = useState<Platform | null>(null);

  const active =
    choice ??
    (detected && platforms.includes(detected) ? detected : platforms[0]);
  const shown = visible.filter((b) => b.platform === active);

  if (visible.length === 0) {
    return (
      <div className="rounded-xl border border-line bg-panel p-5">
        <h2 className="font-semibold">Download</h2>
        <p className="mt-2 text-sm text-dim">
          {withheld.length > 0
            ? "Every build of the current release is withheld: a malware scan flagged it. Nothing is linked until the upstream project has explained or replaced the release."
            : "No verified build is pinned for this project yet. Check the upstream releases page in the meantime."}
        </p>
        {withheld.length > 0 && <WithheldNote builds={withheld} />}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-line bg-panel">
      <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
        <div>
          <h2 className="font-semibold">Download</h2>
          <p className="mt-1 text-sm text-dim">
            <span className="mono text-ink">{release.tag}</span>
            {release.prerelease && (
              <Badge tone="warn" className="ml-2">
                pre-release
              </Badge>
            )}
            <span className="mx-1.5">·</span>
            {fmtDate(release.publishedAt)}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1 text-xs">
          <a
            href={release.url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-dim underline-offset-4 hover:text-ink hover:underline"
          >
            Release notes
          </a>
          {releasesHref && (
            <Link
              href={releasesHref}
              className="text-dim underline-offset-4 hover:text-ink hover:underline"
            >
              All releases
            </Link>
          )}
        </div>
      </div>

      {platforms.length > 1 && (
        <div
          role="tablist"
          aria-label="Operating system"
          className="flex gap-1 border-b border-line px-3 pt-3"
        >
          {platforms.map((p) => (
            <button
              key={p}
              role="tab"
              type="button"
              aria-selected={p === active}
              onClick={() => setChoice(p)}
              className={`-mb-px rounded-t-md border-b-2 px-3 py-2 text-sm transition ${
                p === active
                  ? "border-accent text-ink"
                  : "border-transparent text-dim hover:text-ink"
              }`}
            >
              {PLATFORM_LABEL[p]}
              {detected === p && (
                <span className="ml-1.5 text-xs text-faint">detected</span>
              )}
            </button>
          ))}
        </div>
      )}

      <ul className="divide-y divide-line">
        {shown.map((b) => {
          const state = stateFor(b, now);
          return (
            <li key={b.assetName} className="px-5 py-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-medium">
                    {b.label ?? PLATFORM_LABEL[b.platform]}
                  </div>
                  <div className="mono mt-0.5 truncate text-xs text-dim">
                    {b.assetName} · {fmtSize(b.size)}
                  </div>
                </div>
                {state.status === "released" ? (
                  <div className="flex shrink-0 items-center gap-2">
                    <a
                      href={b.url}
                      rel="noopener noreferrer"
                      className="btn-primary"
                    >
                      Download
                    </a>
                    {b.mirrorUrl && (
                      <a
                        href={b.mirrorUrl}
                        rel="noopener noreferrer"
                        className="btn-ghost"
                        title="The same file, same SHA-256, from Recompiled's own storage. Use it if the upstream release is slow or gone."
                      >
                        Mirror
                      </a>
                    )}
                  </div>
                ) : (
                  <Badge tone="warn" className="py-1">
                    <ClockIcon className="h-3 w-3" />
                    {quarantineLabel(state)}
                  </Badge>
                )}
              </div>

              {state.status === "quarantined" && (
                <p className="mt-2 text-xs text-warn/90">
                  {state.hoursLeft === null
                    ? "VirusTotal has not finished with this file and at least one engine has raised a flag. It stays held until a re-scan settles it."
                    : `New builds are held for ${QUARANTINE_HOURS} hours while VirusTotal engines finish looking at them. Nothing has flagged this file so far.`}
                </p>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                {b.sha256 ? (
                  <Badge tone="ok">
                    <CheckIcon className="h-3 w-3" /> SHA-256 pinned
                  </Badge>
                ) : (
                  <Badge tone="warn">Unverified</Badge>
                )}
                <ScanBadge build={b} state={state} />
                <span className="text-faint">{sourceNote[b.hashSource]}</span>
              </div>

              {state.status === "released" && state.reason === "flagged" && (
                <p className="mt-2 text-xs text-warn/90">
                  A small number of antivirus engines flag this file. That is
                  common for unsigned game programs and is usually a false
                  alarm, but it is not proof either way. Read the report and
                  decide for yourself; a file flagged by many engines would be
                  withheld here.
                </p>
              )}

              {b.sha256 && <HashText value={b.sha256} className="mt-2" />}

              {b.mirrorUrl && b.sha256 && state.status === "released" && (
                <p className="mt-1.5 text-xs text-faint">
                  The mirror serves this exact file; the SHA-256 above applies
                  to both links.
                </p>
              )}

              {b.attested && (
                <p
                  className="mt-1.5 flex items-center gap-1 text-xs text-ok"
                  title={
                    b.attested.keyId
                      ? `Verified against key ${b.attested.keyId} on ${fmtDate(b.attested.verifiedAt)}`
                      : `Verified on ${fmtDate(b.attested.verifiedAt)}`
                  }
                >
                  <CheckIcon className="h-3 w-3" />
                  {attestedLabel[b.attested.kind]}
                </p>
              )}
            </li>
          );
        })}
      </ul>

      {withheld.length > 0 && (
        <div className="border-t border-line px-5 py-3">
          <WithheldNote builds={withheld} />
        </div>
      )}

      <p className="border-t border-line px-5 py-3 text-xs text-faint">
        Files are served from the {projectName} GitHub release
        {builds.some((b) => b.mirrorUrl)
          ? ", with a mirror of the same bytes in Recompiled's storage"
          : ""}
        . After it downloads, drop it on{" "}
        <Link href="/verify" className="text-dim underline-offset-4 hover:underline">
          Verify a download
        </Link>{" "}
        to confirm it matches the pinned hash before you run it.
      </p>
    </div>
  );
}

function quarantineLabel(state: ReleaseState): string {
  if (state.status !== "quarantined") return "";
  if (state.hoursLeft === null) return "Scanning, held";
  return `Scanning, released in ${state.hoursLeft} ${state.hoursLeft === 1 ? "hour" : "hours"}`;
}

function ScanBadge({ build, state }: { build: Build; state: ReleaseState }) {
  const scan = build.scan;
  if (!scan) {
    return <span className="text-faint">Not scanned yet.</span>;
  }
  const engines = `${scan.detections} of ${scan.engines} engines flagged it`;
  const link = (
    <a
      href={scan.reportUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="text-faint underline-offset-4 hover:text-dim hover:underline"
    >
      VirusTotal report
    </a>
  );
  if (state.status === "released" && state.reason === "clean") {
    return (
      <>
        <Badge tone="ok">
          <CheckIcon className="h-3 w-3" /> Scanned clean
        </Badge>
        <span className="text-faint">
          {engines}. {link}
        </span>
      </>
    );
  }
  if (state.status === "released" && state.reason === "flagged") {
    return (
      <>
        <Badge tone="warn">
          Flagged by {scan.detections} of {scan.engines} engines
        </Badge>
        <span className="text-faint">{link}</span>
      </>
    );
  }
  if (state.status === "released" && state.reason === "window-elapsed") {
    return (
      <>
        <Badge tone="neutral">Scan incomplete</Badge>
        <span className="text-faint">
          Held {QUARANTINE_HOURS} hours with no detections. {link}
        </span>
      </>
    );
  }
  return <span className="text-faint">{link}</span>;
}

function WithheldNote({ builds }: { builds: Build[] }) {
  return (
    <div className="rounded-lg border border-bad/30 bg-bad/10 px-3 py-2 text-xs text-bad">
      <p className="font-medium">
        {builds.length === 1
          ? "One build is withheld"
          : `${builds.length} builds are withheld`}{" "}
        because a malware scan flagged it:
      </p>
      <ul className="mt-1 space-y-0.5">
        {builds.map((b) => (
          <li key={b.assetName} className="mono truncate">
            {b.label ?? PLATFORM_LABEL[b.platform]} · {b.assetName} ·{" "}
            {b.scan!.detections} of {b.scan!.engines} engines
          </li>
        ))}
      </ul>
      <p className="mt-1 text-bad/80">
        We do not link a flagged file. Do not fetch it from elsewhere until
        the upstream project has addressed it.
      </p>
    </div>
  );
}

function ClockIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <circle cx="8" cy="8" r="6" />
      <path d="M8 4.5V8l2.5 1.5" />
    </svg>
  );
}
