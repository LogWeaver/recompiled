import Link from "next/link";
import { CatalogGrid } from "@/components/catalog-grid";
import { EmulatorCard } from "@/components/emulator-card";
import { LauncherPanel } from "@/components/launcher-panel";
import { PatchCard } from "@/components/patch-card";
import { getCatalog, getEmulators, getPatches, getStats, getTool } from "@/lib/catalog";

export default function Home() {
  const entries = getCatalog();
  const emulators = getEmulators();
  const patches = getPatches();
  const stats = getStats();
  const launcher = getTool("recompiled-launcher");

  return (
    <>
      <section className="fade-up pb-10 pt-4 sm:pt-10">
        <p className="text-sm font-medium text-accent">
          Decompiled. Recompiled. Verified.
        </p>
        <h1 className="mt-3 max-w-3xl text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl">
          Native PC ports of the games you already own, with every download
          pinned to a hash.
        </h1>
        <p className="mt-5 max-w-2xl text-lg text-dim">
          Decompilation and recompilation projects are turning N64, PlayStation
          and Xbox 360 classics into real PC games. Recompiled collects them in
          one place, pins each build to its upstream release, and checks your
          files in the browser so you never have to trust a random mirror.
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <a href="#catalog-heading" className="btn-primary">
            Browse the catalog
          </a>
          <Link href="/how-it-works" className="btn-ghost">
            How verification works
          </Link>
        </div>

        <dl className="mt-10 grid max-w-3xl grid-cols-2 gap-6 border-t border-line pt-6 sm:grid-cols-5">
          <Stat label="games" value={stats.games} />
          <Stat label="emulators" value={stats.emulators} />
          <Stat label="patches" value={stats.patches} />
          <Stat label="upstream projects" value={stats.projects} />
          <Stat label="verified builds" value={stats.verifiedBuilds} />
        </dl>
      </section>

      <CatalogGrid entries={entries} />

      {emulators.length > 0 && (
        <section aria-labelledby="emulators-heading" className="mt-16">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
            <div>
              <h2
                id="emulators-heading"
                className="text-xl font-semibold tracking-tight"
              >
                Emulators
              </h2>
              <p className="mt-1 text-sm text-dim">
                For everything that does not have a native port yet. Same rule:
                open source, no game content, pinned to upstream.
              </p>
            </div>
            <Link href="/emulators" className="btn-ghost">
              All {emulators.length} emulators
            </Link>
          </div>
          <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {emulators.slice(0, 6).map((e) => (
              <li key={e.emulator.slug} className="flex">
                <EmulatorCard {...e} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <LauncherPanel entry={launcher} />
      {patches.length > 0 && <PatchesSection patches={patches} />}
    </>
  );
}

function PatchesSection({ patches }: { patches: ReturnType<typeof getPatches> }) {
  return (
    <section aria-labelledby="patches-heading" className="mt-16">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <h2 id="patches-heading" className="text-xl font-semibold tracking-tight">
            Patches
          </h2>
          <p className="mt-1 text-sm text-dim">
            ROM hacks and fan translations from authors who publish releases,
            applied in your browser to your own dump. Never pre-patched.
          </p>
        </div>
        <Link href="/patches" className="btn-ghost">
          All {patches.length} patches
        </Link>
      </div>
      <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {patches.slice(0, 3).map((e) => (
          <li key={e.patch.slug} className="flex">
            <PatchCard {...e} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-faint">{label}</dt>
      <dd className="mono mt-1 text-2xl font-semibold tracking-tight">
        {value}
      </dd>
    </div>
  );
}
