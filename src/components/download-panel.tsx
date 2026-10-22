"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import type { Build, Platform } from "../../catalog/schema";
import { fmtDate, fmtSize, PLATFORM_LABEL } from "@/lib/format";
import { detectPlatform } from "@/lib/hash";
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

const noop = () => () => {};

export function DownloadPanel({
  builds,
  release,
  projectName,
}: {
  builds: Build[];
  release: {
    tag: string;
    url: string;
    publishedAt: string | null;
    prerelease: boolean;
  };
  projectName: string;
}) {
  const platforms = ORDER.filter((p) => builds.some((b) => b.platform === p));
  const detected = useSyncExternalStore(noop, detectPlatform, () => null);
  const [choice, setChoice] = useState<Platform | null>(null);

  const active =
    choice ??
    (detected && platforms.includes(detected) ? detected : platforms[0]);
  const shown = builds.filter((b) => b.platform === active);

  if (builds.length === 0) {
    return (
      <div className="rounded-xl border border-line bg-panel p-5">
        <h2 className="font-semibold">Download</h2>
        <p className="mt-2 text-sm text-dim">
          No verified build is pinned for this project yet. Check the upstream
          releases page in the meantime.
        </p>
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
        <a
          href={release.url}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 text-xs text-dim underline-offset-4 hover:text-ink hover:underline"
        >
          Release notes
        </a>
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
        {shown.map((b) => (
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
              <a
                href={b.url}
                rel="noopener noreferrer"
                className="btn-primary"
              >
                Download
              </a>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              {b.sha256 ? (
                <Badge tone="ok">
                  <CheckIcon className="h-3 w-3" /> SHA-256 pinned
                </Badge>
              ) : (
                <Badge tone="warn">Unverified</Badge>
              )}
              <span className="text-faint">{sourceNote[b.hashSource]}</span>
            </div>

            {b.sha256 && <HashText value={b.sha256} className="mt-2" />}
          </li>
        ))}
      </ul>

      <p className="border-t border-line px-5 py-3 text-xs text-faint">
        Files are served from the {projectName} GitHub release. After it
        downloads, drop it on{" "}
        <Link href="/verify" className="text-dim underline-offset-4 hover:underline">
          Verify a download
        </Link>{" "}
        to confirm it matches the pinned hash before you run it.
      </p>
    </div>
  );
}
