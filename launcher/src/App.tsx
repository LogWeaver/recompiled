import { useCallback, useEffect, useState } from "react";
import { appInfo, listInstalled } from "./api";
import { bundledCatalog, loadCatalog } from "./catalog";
import { GameList } from "./components/GameList";
import { GameScreen } from "./components/GameScreen";
import { UpdateBanner } from "./components/UpdateBanner";
import { date, errorText } from "./format";
import type { AppInfo, InstallInfo, LoadedCatalog } from "./types";
import { useUpdater } from "./updater";
import "./App.css";

const SOURCE_LABEL: Record<LoadedCatalog["source"], string> = {
  remote: "live catalog",
  cached: "cached catalog",
  bundled: "built-in catalog",
};

export default function App() {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [installs, setInstalls] = useState<Record<string, InstallInfo>>({});
  const [catalog, setCatalog] = useState<LoadedCatalog | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const updater = useUpdater();

  const refresh = useCallback(async () => {
    try {
      const [i, list] = await Promise.all([appInfo(), listInstalled()]);
      setInfo(i);
      setInstalls(Object.fromEntries(list.map((x) => [x.manifest.slug, x])));
    } catch (e) {
      setError(errorText(e));
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    let gone = false;
    loadCatalog().then((c) => {
      if (!gone) setCatalog(c);
    });
    return () => {
      gone = true;
    };
  }, []);

  const entries = catalog?.entries ?? bundledCatalog;
  const entry = selected ? entries.find((e) => e.game.slug === selected) : undefined;

  const catalogTitle = catalog
    ? catalog.source === "remote"
      ? `Catalog from recompiled.gg${catalog.updatedAt ? `, lockfile checked ${date(catalog.updatedAt)}` : ""}`
      : `${catalog.problem ?? "The live catalog is unavailable"}. Showing the ${SOURCE_LABEL[catalog.source]}${catalog.updatedAt ? ` from ${date(catalog.updatedAt)}` : ""}.`
    : "Loading the catalog";

  return (
    <div className="app">
      <header className="topbar">
        <button className="brand" onClick={() => setSelected(null)}>
          Recompiled
        </button>
        <span className="muted">Verified downloads for decompiled and recompiled games</span>
        <span className="spacer" />
        {catalog && (
          <span
            className={`chip ${catalog.source === "remote" ? "ok" : "warn"}`}
            title={catalogTitle}
            data-testid="catalog-source"
          >
            {SOURCE_LABEL[catalog.source]}
          </span>
        )}
        {info && (
          <span className="muted small" title={info.root}>
            {info.os} · {info.arch} · v{info.version}
          </span>
        )}
        <button
          className="small"
          onClick={() => void updater.checkNow(true)}
          disabled={updater.state.status === "checking" || updater.state.status === "downloading"}
          data-testid="check-updates"
        >
          {updater.state.status === "checking" ? "Checking…" : "Check for updates"}
        </button>
      </header>

      <UpdateBanner
        state={updater.state}
        onInstall={() => {
          if (updater.state.status === "available") void updater.install(updater.state.update);
        }}
        onDismiss={updater.dismiss}
        onRetry={() => void updater.checkNow(true)}
      />

      {error && <div className="banner error">{error}</div>}

      {!info ? (
        <p className="muted pad">Starting…</p>
      ) : entry ? (
        <GameScreen
          key={entry.game.slug}
          entry={entry}
          info={info}
          install={installs[entry.game.slug] ?? null}
          onInstallChange={(i) =>
            setInstalls((s) => {
              const next = { ...s };
              if (i) next[entry.game.slug] = i;
              else delete next[entry.game.slug];
              return next;
            })
          }
          onBack={() => setSelected(null)}
        />
      ) : (
        <GameList entries={entries} installs={installs} info={info} onOpen={setSelected} />
      )}
    </div>
  );
}
