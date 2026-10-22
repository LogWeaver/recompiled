import { useEffect, useMemo, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  cancelDownload,
  deleteDownload,
  downloadBuild,
  fingerprintFile,
  getInstallState,
  installBuild,
  launchGame,
  onProgress,
  openFolder,
  placeGameFile,
  uninstallGame,
} from "../api";
import { buildsFor, platformLabel } from "../catalog";
import { bytes, date, epoch, errorText } from "../format";
import { pickExecutable, profileFor } from "../ports";
import type {
  AppInfo,
  CatalogEntry,
  DownloadResult,
  Fingerprint,
  FingerprintResult,
  InstallInfo,
  Launched,
  Progress,
  RequiredFile,
} from "../types";
import { ProgressBar } from "./ProgressBar";

interface Props {
  entry: CatalogEntry;
  info: AppInfo;
  install: InstallInfo | null;
  onInstallChange: (install: InstallInfo | null) => void;
  onBack: () => void;
}

type Busy = null | "download" | "install" | "fingerprint" | "place" | "launch" | "uninstall";

interface RomCheck {
  result: FingerprintResult;
  match: Fingerprint | null;
  checked: boolean;
}

function romFilters(originalPlatform: string) {
  if (originalPlatform === "n64") {
    return [
      { name: "Nintendo 64 ROM", extensions: ["z64", "n64", "v64", "rom"] },
      { name: "All files", extensions: ["*"] },
    ];
  }
  return undefined;
}

export function GameScreen({ entry, info, install, onInstallChange, onBack }: Props) {
  const { game, lock } = entry;
  const slug = game.slug;
  const profile = profileFor(slug);
  const builds = useMemo(() => buildsFor(lock, info.os, info.arch), [lock, info.os, info.arch]);

  const [buildIndex, setBuildIndex] = useState(0);
  const build = builds[buildIndex] ?? null;

  const [busy, setBusy] = useState<Busy>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [download, setDownload] = useState<DownloadResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [roms, setRoms] = useState<Record<number, RomCheck>>({});
  const [exeIndex, setExeIndex] = useState<number | null>(null);
  const [launched, setLaunched] = useState<Launched | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let gone = false;
    onProgress(slug, (p) => {
      if (!gone) setProgress(p);
    }).then((u) => {
      if (gone) u();
      else unlisten = u;
    });
    return () => {
      gone = true;
      unlisten?.();
    };
  }, [slug]);

  const installedBuild = install
    ? (lock?.builds.find((b) => b.assetName === install.manifest.assetName) ?? null)
    : null;
  const upToDate =
    !!install &&
    !!lock &&
    install.manifest.tag === lock.release.tag &&
    installedBuild?.sha256 === install.manifest.sha256;
  const updateAvailable = !!install && !upToDate;

  const exeNames = install?.executables.map((e) => e.name) ?? [];
  const chosenExe = exeIndex ?? pickExecutable(slug, exeNames);
  const exe = install?.executables[chosenExe] ?? null;

  async function refreshInstall() {
    try {
      onInstallChange(await getInstallState(slug));
    } catch (e) {
      setError(errorText(e));
    }
  }

  async function installFlow() {
    if (!build || !lock) return;
    setError(null);
    setNotice(null);
    setLaunched(null);
    setDownload(null);
    setProgress(null);
    setBusy("download");
    try {
      const result = await downloadBuild(slug, build);
      setDownload(result);
      if (result.status !== "ok") return;
      setBusy("install");
      setProgress(null);
      const next = await installBuild(slug, result.path, lock.release.tag, build);
      onInstallChange(next);
      setExeIndex(null);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
      setProgress(null);
    }
  }

  async function verifyCached() {
    if (!build) return;
    setError(null);
    setNotice(null);
    setDownload(null);
    setProgress(null);
    setBusy("download");
    try {
      setDownload(await downloadBuild(slug, build));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
      setProgress(null);
    }
  }

  async function removeCached() {
    if (!build) return;
    try {
      await deleteDownload(slug, build.assetName);
      setDownload(null);
      setNotice("Cached download deleted.");
    } catch (e) {
      setError(errorText(e));
    }
  }

  async function chooseRom(index: number, req: RequiredFile) {
    setError(null);
    const picked = await open({
      multiple: false,
      directory: false,
      title: `Choose your ${req.label}`,
      filters: romFilters(game.originalPlatform),
    });
    if (!picked) return;
    const path = Array.isArray(picked) ? picked[0] : picked;
    const algorithms = Array.from(new Set(req.fingerprints.map((f) => f.algorithm)));
    if (algorithms.length === 0) {
      setRoms((s) => ({ ...s, [index]: { result: { path, size: 0, hashes: {} }, match: null, checked: false } }));
      return;
    }
    setBusy("fingerprint");
    setProgress(null);
    try {
      const result = await fingerprintFile(slug, path, algorithms);
      const match = req.fingerprints.find((f) => result.hashes[f.algorithm] === f.value) ?? null;
      setRoms((s) => ({ ...s, [index]: { result, match, checked: true } }));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
      setProgress(null);
    }
  }

  async function placeRom(index: number, req: RequiredFile) {
    const check = roms[index];
    if (!check || profile.rom.kind !== "place") return;
    const target = profile.rom.target(req, check.match);
    if (!target) return;
    setBusy("place");
    setError(null);
    try {
      const placed = await placeGameFile(slug, check.result.path, target);
      setNotice(`Copied to ${placed}`);
      await refreshInstall();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  }

  async function play() {
    if (!exe) return;
    setBusy("launch");
    setError(null);
    setLaunched(null);
    try {
      setLaunched(await launchGame(slug, exe.path));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  }

  async function uninstall() {
    if (!install) return;
    if (!window.confirm(`Delete the ${game.title} install folder, including any saves kept there?`)) return;
    setBusy("uninstall");
    try {
      await uninstallGame(slug);
      onInstallChange(null);
      setLaunched(null);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  }

  const primaryLabel = !install
    ? "Download, verify and install"
    : updateAvailable
      ? `Update to ${lock?.release.tag}`
      : "Reinstall";

  return (
    <div className="screen">
      <div className="screen-head">
        <button className="link" onClick={onBack}>
          ← All games
        </button>
        <div className="title-row">
          <div>
            <h1>{game.title}</h1>
            <div className="muted">
              {game.project.name} ·{" "}
              <button className="link" onClick={() => lock && openUrl(lock.repoUrl)}>
                {game.project.repo}
              </button>
              {game.project.license ? ` · ${game.project.license}` : ""}
            </div>
          </div>
          <div className="chips">
            <span className="chip">{platformLabel(game.originalPlatform)}</span>
            <span className="chip">{game.originalYear}</span>
            <span className={`chip maturity-${game.project.maturity}`}>{game.project.maturity}</span>
            {install && (
              <span className={`chip ${upToDate ? "ok" : "warn"}`}>
                {upToDate ? `Installed ${install.manifest.tag}` : `Installed ${install.manifest.tag} · update available`}
              </span>
            )}
          </div>
        </div>
        <p className="tagline">{game.tagline}</p>
      </div>

      {updateAvailable && lock && install && (
        <div className="banner warn" data-testid="update-banner">
          <strong>Update available.</strong> You have {install.manifest.tag}; the catalog now pins{" "}
          {lock.release.tag}
          {lock.release.name ? ` (${lock.release.name})` : ""}, published {date(lock.release.publishedAt)}.
          <button className="primary small" onClick={installFlow} disabled={busy !== null || !build}>
            Download update
          </button>
        </div>
      )}

      {error && (
        <div className="banner error" data-testid="error">
          {error}
        </div>
      )}
      {notice && <div className="banner">{notice}</div>}

      <div className="columns">
        <div className="main">
          {/* Step 1 */}
          <section className="step" data-testid="step-build">
            <header>
              <span className="num">1</span>
              <h2>Verified build</h2>
            </header>
            {!lock || !build ? (
              <p className="muted">
                {lock ? `No ${info.os} build is listed for this port.` : "No lockfile for this game yet."}
              </p>
            ) : (
              <>
                <div className="kv">
                  <div>
                    <span className="k">Release</span>
                    <span>
                      {lock.release.tag}
                      {lock.release.name ? ` · ${lock.release.name}` : ""} · {date(lock.release.publishedAt)}
                      {lock.release.prerelease ? " · prerelease" : ""}
                    </span>
                  </div>
                  <div>
                    <span className="k">Asset</span>
                    {builds.length > 1 ? (
                      <select
                        value={buildIndex}
                        onChange={(e) => setBuildIndex(Number(e.target.value))}
                        disabled={busy !== null}
                        aria-label="Build"
                      >
                        {builds.map((b, i) => (
                          <option key={b.assetName} value={i}>
                            {b.label ?? b.assetName} · {b.assetName}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span>
                        {build.label ? `${build.label} · ` : ""}
                        {build.assetName}
                      </span>
                    )}
                  </div>
                  <div>
                    <span className="k">Size</span>
                    <span data-testid="size">{bytes(build.size)}</span>
                  </div>
                  <div>
                    <span className="k">Pinned SHA-256</span>
                    <span className="mono" data-testid="pinned-hash">
                      {build.sha256 ?? "not published upstream; cannot be verified"}
                    </span>
                  </div>
                  <div>
                    <span className="k">Hash source</span>
                    <span>
                      {build.hashSource === "github-digest"
                        ? "GitHub release digest, recorded in the catalog lockfile"
                        : build.hashSource === "downloaded"
                          ? "Hashed by the catalog's verification job, recorded in the lockfile"
                          : "Unavailable"}
                    </span>
                  </div>
                </div>

                <div className="actions">
                  <button
                    className="primary"
                    onClick={installFlow}
                    disabled={busy !== null || !build.sha256}
                    data-testid="primary-action"
                  >
                    {busy === "download" ? "Downloading…" : busy === "install" ? "Installing…" : primaryLabel}
                  </button>
                  {busy === "download" && (
                    <button onClick={() => cancelDownload(slug)}>Cancel</button>
                  )}
                  <button onClick={verifyCached} disabled={busy !== null || !build.sha256} data-testid="verify-cached">
                    Verify cached download
                  </button>
                  <button onClick={removeCached} disabled={busy !== null}>
                    Delete cached download
                  </button>
                </div>

                {(busy === "download" || busy === "install") && (
                  <ProgressBar
                    progress={progress}
                    fallback={busy === "download" ? "Contacting GitHub…" : "Preparing…"}
                  />
                )}

                {download && (
                  <div
                    className={`result ${download.status === "ok" ? "ok" : download.status === "mismatch" ? "error" : ""}`}
                    data-testid="download-result"
                    data-status={download.status}
                  >
                    {download.status === "ok" && (
                      <>
                        <strong>Verified.</strong> {download.reused ? "Cached file" : "Download"} of{" "}
                        {bytes(download.bytes)} hashes to the pinned value.
                        <div className="mono small">{download.actualSha256}</div>
                        <div className="muted small">{download.path}</div>
                      </>
                    )}
                    {download.status === "mismatch" && (
                      <>
                        <strong>Rejected.</strong> The file does not match the catalog and has been deleted. Nothing
                        was installed.
                        <div className="hashes">
                          <div>
                            <span className="k">Expected</span>
                            <span className="mono small">{download.expectedSha256}</span>
                          </div>
                          <div>
                            <span className="k">Got</span>
                            <span className="mono small">{download.actualSha256}</span>
                          </div>
                        </div>
                        <div className="muted small">
                          {bytes(download.bytes)} received
                          {build.size ? ` (catalog says ${bytes(build.size)})` : ""}. Try again; if it keeps
                          failing, the upstream release may have changed and the catalog needs re-verifying.
                        </div>
                      </>
                    )}
                    {download.status === "cancelled" && <>Download cancelled; partial file removed.</>}
                  </div>
                )}

                {install && (
                  <div className="result" data-testid="install-info">
                    <strong>Installed</strong> {install.manifest.tag} from {install.manifest.assetName} on{" "}
                    {epoch(install.manifest.installedAt)}.
                    <div className="muted small">{install.dir}</div>
                    <div className="actions">
                      <button onClick={() => openFolder(install.dir)}>Open folder</button>
                      <button onClick={uninstall} disabled={busy !== null}>
                        Uninstall
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </section>

          {/* Step 2 */}
          <section className="step" data-testid="step-rom">
            <header>
              <span className="num">2</span>
              <h2>Your game data</h2>
            </header>
            <p className="muted">
              The launcher hashes the file where it is and compares it with the fingerprints the upstream project
              publishes. It never downloads game data and never uploads yours.
            </p>
            <p className="note">{profile.rom.note}</p>
            {game.requirements.map((req, i) => {
              const check = roms[i];
              const algorithms = Array.from(new Set(req.fingerprints.map((f) => f.algorithm)));
              const target =
                profile.rom.kind === "place" && check ? profile.rom.target(req, check.match) : null;
              const canPlace =
                profile.rom.kind === "place" &&
                !!install &&
                !!check &&
                !!target &&
                (req.fingerprints.length === 0 || check.match !== null);
              return (
                <div className="requirement" key={req.label}>
                  <h3>{req.label}</h3>
                  <p>{req.description}</p>
                  {req.note && <p className="muted small">{req.note}</p>}
                  <div className="actions">
                    <button onClick={() => chooseRom(i, req)} disabled={busy !== null}>
                      Choose file…
                    </button>
                    {canPlace && (
                      <button className="primary" onClick={() => placeRom(i, req)} disabled={busy !== null}>
                        Copy into game folder as {target}
                      </button>
                    )}
                  </div>
                  {busy === "fingerprint" && <ProgressBar progress={progress} fallback="Reading file…" />}
                  {check && (
                    <div className={`result ${check.checked ? (check.match ? "ok" : "error") : ""}`}>
                      <div className="muted small">{check.result.path}</div>
                      {check.checked ? (
                        <>
                          {check.match ? (
                            <>
                              <strong>Matched:</strong> {check.match.label} ({check.match.algorithm})
                            </>
                          ) : (
                            <>
                              <strong>No match.</strong> This file is not one of the {req.fingerprints.length}{" "}
                              revisions this port lists as supported.
                            </>
                          )}
                          {algorithms.map((a) => (
                            <div className="mono small" key={a}>
                              {a}: {check.result.hashes[a]}
                            </div>
                          ))}
                        </>
                      ) : (
                        <>Upstream publishes no fingerprints for this file, so it is used as chosen.</>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            {install && install.placedFiles.length > 0 && (
              <p className="muted small">
                In the game folder: {install.placedFiles.join(", ")}
              </p>
            )}
          </section>

          {/* Step 3 */}
          <section className="step" data-testid="step-play">
            <header>
              <span className="num">3</span>
              <h2>Play</h2>
            </header>
            {!install ? (
              <p className="muted">Install the build first.</p>
            ) : install.executables.length === 0 ? (
              <p className="muted">
                No executable was found in the install folder. Open it and start the port by hand.
              </p>
            ) : (
              <>
                {install.executables.length > 1 && (
                  <div className="kv">
                    <div>
                      <span className="k">Executable</span>
                      <select
                        value={chosenExe}
                        onChange={(e) => setExeIndex(Number(e.target.value))}
                        aria-label="Executable"
                      >
                        {install.executables.map((e, i) => (
                          <option key={e.relative} value={i}>
                            {e.relative}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}
                {profile.rom.kind === "prompt" && (
                  <p className="note">
                    When the port asks for your ROM, pick{" "}
                    {Object.values(roms).find((r) => r.match)?.result.path ?? "the file you verified in step 2"}.
                  </p>
                )}
                <div className="actions">
                  <button className="primary" onClick={play} disabled={busy !== null || !exe} data-testid="launch">
                    {busy === "launch" ? "Starting…" : `Launch ${exe?.name ?? ""}`}
                  </button>
                </div>
                {launched && (
                  <div className="result ok" data-testid="launched">
                    Started process {launched.pid}: {launched.command}
                  </div>
                )}
              </>
            )}
          </section>
        </div>

        <aside className="side">
          <h3>About</h3>
          {game.description.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
          {game.highlights && game.highlights.length > 0 && (
            <>
              <h3>Highlights</h3>
              <ul>
                {game.highlights.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
            </>
          )}
          <h3>Setup, as upstream documents it</h3>
          <ol>
            {game.setup.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
          {lock && (
            <p className="muted small">
              Catalog checked {date(lock.checkedAt)} · {lock.stars.toLocaleString()} stars
              {lock.license ? ` · ${lock.license}` : ""}
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
