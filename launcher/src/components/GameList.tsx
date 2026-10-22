import { useMemo, useState } from "react";
import { buildsFor, platformLabel } from "../catalog";
import type { AppInfo, CatalogEntry, InstallInfo } from "../types";

interface Props {
  entries: CatalogEntry[];
  installs: Record<string, InstallInfo>;
  info: AppInfo;
  onOpen: (slug: string) => void;
}

function status(entry: CatalogEntry, install: InstallInfo | undefined) {
  if (!install) return null;
  const lock = entry.lock;
  const installedBuild = lock?.builds.find((b) => b.assetName === install.manifest.assetName);
  const upToDate =
    lock !== null &&
    install.manifest.tag === lock.release.tag &&
    installedBuild?.sha256 === install.manifest.sha256;
  return upToDate ? "installed" : "update";
}

export function GameList({ entries, installs, info, onOpen }: Props) {
  const [query, setQuery] = useState("");
  const [platform, setPlatform] = useState("all");

  const platforms = useMemo(
    () => Array.from(new Set(entries.map((e) => e.game.originalPlatform))).sort(),
    [entries],
  );

  const shown = entries.filter((e) => {
    if (platform !== "all" && e.game.originalPlatform !== platform) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    const hay = [e.game.title, e.game.project.name, e.game.tagline, ...(e.game.tags ?? [])]
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  });

  return (
    <div className="list">
      <div className="toolbar">
        <input
          type="search"
          placeholder="Search games, projects, tags"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search"
        />
        <select value={platform} onChange={(e) => setPlatform(e.target.value)} aria-label="Original platform">
          <option value="all">All platforms</option>
          {platforms.map((p) => (
            <option key={p} value={p}>
              {platformLabel(p)}
            </option>
          ))}
        </select>
        <span className="muted">
          {shown.length} of {entries.length} games
        </span>
      </div>

      <div className="grid">
        {shown.map((entry) => {
          const { game, lock } = entry;
          const builds = buildsFor(lock, info.os, info.arch);
          const st = status(entry, installs[game.slug]);
          return (
            <button
              key={game.slug}
              className="card"
              onClick={() => onOpen(game.slug)}
              data-testid={`game-${game.slug}`}
            >
              <div className="card-top">
                <span className="chip">{platformLabel(game.originalPlatform)}</span>
                <span className={`chip maturity-${game.project.maturity}`}>{game.project.maturity}</span>
                {st === "installed" && <span className="chip ok">Installed</span>}
                {st === "update" && <span className="chip warn">Update</span>}
              </div>
              <h3>{game.title}</h3>
              <div className="muted">
                {game.project.name}
                {lock ? ` · ${lock.release.tag}` : ""}
              </div>
              <p>{game.tagline}</p>
              <div className="card-foot muted">
                {builds.length === 0
                  ? `No ${info.os} build`
                  : builds[0].sha256
                    ? "Pinned SHA-256"
                    : "Hash not published"}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
