import type { ToolEntry } from "@/lib/catalog";
import { verifiedBuilds } from "@/lib/catalog";
import { DownloadPanel } from "./download-panel";

const REPO_URL = "https://github.com/LogWeaver/recompiled";

/**
 * "Download the launcher": the desktop app offered exactly like a port, from
 * its own GitHub release with the hash pinned in `catalog/lock/tools`. Until
 * the first `launcher-v*` release is tagged there is no lock, and the panel
 * says so instead of linking anywhere unverified.
 */
export function LauncherPanel({ entry }: { entry: ToolEntry | undefined }) {
  if (!entry) return null;
  const { tool, lock } = entry;

  return (
    <section aria-labelledby="launcher-heading" className="mt-16">
      <div className="border-b border-line pb-5">
        <h2 id="launcher-heading" className="text-xl font-semibold tracking-tight">
          Download the launcher
        </h2>
        <p className="mt-1 text-sm text-dim">{tool.tagline}</p>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="space-y-4 text-sm text-dim">
          {tool.description.map((p) => (
            <p key={p}>{p}</p>
          ))}
          <p className="text-xs text-faint">
            Same rules as every download here: the file comes from the{" "}
            <a
              href={`${REPO_URL}/releases`}
              target="_blank"
              rel="noopener noreferrer"
              className="underline-offset-4 hover:text-ink hover:underline"
            >
              project&apos;s GitHub releases
            </a>
            , its SHA-256 is pinned in the public lockfile, and the launcher
            only installs updates signed with the project&apos;s key.
          </p>
        </div>

        {lock ? (
          <DownloadPanel
            builds={verifiedBuilds(lock)}
            release={lock.release}
            projectName={tool.name}
          />
        ) : (
          <div className="rounded-xl border border-dashed border-line-2 bg-panel p-5">
            <h3 className="font-semibold">Not released yet</h3>
            <p className="mt-2 text-sm text-dim">
              The first launcher release has not been tagged. When it is, the
              lockfile picks it up and verified downloads for Windows, macOS
              and Linux appear here. Until then you can build it from source:
              see{" "}
              <a
                href={`${REPO_URL}/tree/main/launcher#readme`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-ink underline-offset-4 hover:underline"
              >
                launcher/README.md
              </a>
              .
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
