import { useCallback, useEffect, useState } from "react";
import { appInfo, listInstalled } from "./api";
import { catalog, findEntry } from "./catalog";
import { GameList } from "./components/GameList";
import { GameScreen } from "./components/GameScreen";
import { errorText } from "./format";
import type { AppInfo, InstallInfo } from "./types";
import "./App.css";

export default function App() {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [installs, setInstalls] = useState<Record<string, InstallInfo>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  const entry = selected ? findEntry(selected) : undefined;

  return (
    <div className="app">
      <header className="topbar">
        <button className="brand" onClick={() => setSelected(null)}>
          Recompiled
        </button>
        <span className="muted">Verified downloads for decompiled and recompiled games</span>
        <span className="spacer" />
        {info && (
          <span className="muted small" title={info.root}>
            {info.os} · {info.arch} · v{info.version}
          </span>
        )}
      </header>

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
        <GameList entries={catalog} installs={installs} info={info} onOpen={setSelected} />
      )}
    </div>
  );
}
