import { bytes, date } from "../format";
import type { UpdateState } from "../updater";

interface Props {
  state: UpdateState;
  onInstall: () => void;
  onDismiss: () => void;
  onRetry: () => void;
}

/**
 * The "Update available" prompt for the launcher itself. Quiet unless there
 * is something to say: an update, a download in progress, or a failure of a
 * check the player asked for.
 */
export function UpdateBanner({ state, onInstall, onDismiss, onRetry }: Props) {
  switch (state.status) {
    case "available": {
      const u = state.update;
      return (
        <div className="banner info update-banner" role="status" data-testid="update-banner">
          <div className="grow">
            <strong>Launcher update available:</strong> version {u.version}
            {u.date && <span className="muted"> · released {date(u.date)}</span>}
            <span className="muted"> · you have {u.currentVersion}</span>
            {u.body && <div className="muted small update-notes">{u.body}</div>}
          </div>
          <button className="primary" onClick={onInstall} data-testid="update-install">
            Install and restart
          </button>
          <button onClick={onDismiss}>Later</button>
        </div>
      );
    }
    case "downloading": {
      const pct = state.total ? Math.min(100, Math.round((state.done / state.total) * 100)) : null;
      return (
        <div className="banner info update-banner" role="status" aria-live="polite">
          <div className="grow">
            Downloading launcher {state.update.version}…{" "}
            <span className="muted">
              {state.total ? `${bytes(state.done)} of ${bytes(state.total)}` : bytes(state.done)}
              {pct !== null ? ` · ${pct}%` : ""}
            </span>
            <div className="progress-track update-progress">
              <div
                className={pct === null ? "progress-fill indeterminate" : "progress-fill"}
                style={pct === null ? undefined : { width: `${pct}%` }}
              />
            </div>
          </div>
        </div>
      );
    }
    case "installing":
      return (
        <div className="banner info update-banner" role="status" aria-live="polite">
          <div className="grow">
            Installing launcher {state.update.version}. The launcher restarts when it is done.
          </div>
        </div>
      );
    case "error":
      if (!state.manual) return null;
      return (
        <div className="banner warn update-banner" role="alert">
          <div className="grow">
            <strong>
              {state.phase === "install"
                ? "The launcher update was not installed."
                : "Could not check for launcher updates."}
            </strong>{" "}
            <span className="muted">{state.message}</span>
          </div>
          <button onClick={onRetry}>Try again</button>
          <button onClick={onDismiss}>Dismiss</button>
        </div>
      );
    case "none":
      if (!state.manual) return null;
      return (
        <div className="banner update-banner" role="status">
          <div className="grow">The launcher is up to date.</div>
          <button onClick={onDismiss}>OK</button>
        </div>
      );
    default:
      return null;
  }
}
