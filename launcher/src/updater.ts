// Launcher self-update, through Tauri's updater plugin. The plugin fetches
// latest.json from the endpoint in tauri.conf.json, compares the version with
// the running one, and only installs a package whose minisign signature
// matches the public key compiled into the app. Game downloads never go
// through this path; they are handled by download.rs against the catalog.

import { useCallback, useEffect, useState } from "react";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { errorText } from "./format";

export type UpdateState =
  | { status: "idle" }
  | { status: "checking"; manual: boolean }
  | { status: "none"; manual: boolean }
  | { status: "available"; update: Update }
  | { status: "downloading"; update: Update; done: number; total: number | null }
  | { status: "installing"; update: Update }
  | { status: "error"; message: string; manual: boolean; phase: "check" | "install" };

/** Delay before the automatic check, so startup work (catalog, installs) goes first. */
const AUTO_CHECK_DELAY_MS = 1500;

export function useUpdater(auto = true) {
  const [state, setState] = useState<UpdateState>({ status: "idle" });

  const checkNow = useCallback(async (manual: boolean) => {
    setState({ status: "checking", manual });
    try {
      const update = await check({ timeout: 15_000 });
      if (update) setState({ status: "available", update });
      else setState({ status: "none", manual });
    } catch (e) {
      // Before the first release exists the endpoint 404s; an automatic check
      // stays quiet about that, a manual one reports it.
      setState({ status: "error", message: errorText(e), manual, phase: "check" });
    }
  }, []);

  const install = useCallback(async (update: Update) => {
    setState({ status: "downloading", update, done: 0, total: null });
    let done = 0;
    try {
      await update.downloadAndInstall((ev) => {
        if (ev.event === "Started") {
          setState({ status: "downloading", update, done: 0, total: ev.data.contentLength ?? null });
        } else if (ev.event === "Progress") {
          done += ev.data.chunkLength;
          setState((s) => (s.status === "downloading" ? { ...s, done } : s));
        } else if (ev.event === "Finished") {
          setState({ status: "installing", update });
        }
      });
      // On Windows the installer takes over and the app has already exited
      // here; on macOS and Linux the new binary is in place and we restart.
      await relaunch();
    } catch (e) {
      setState({ status: "error", message: errorText(e), manual: true, phase: "install" });
    }
  }, []);

  const dismiss = useCallback(() => setState({ status: "idle" }), []);

  useEffect(() => {
    if (!auto) return;
    const t = setTimeout(() => void checkNow(false), AUTO_CHECK_DELAY_MS);
    return () => clearTimeout(t);
  }, [auto, checkNow]);

  return { state, checkNow, install, dismiss };
}
