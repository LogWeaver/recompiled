import Link from "next/link";
import { CatalogGrid } from "@/components/catalog-grid";
import { getCatalog, getStats } from "@/lib/catalog";

export default function Home() {
  const entries = getCatalog();
  const stats = getStats();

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

        <dl className="mt-10 grid max-w-xl grid-cols-3 gap-6 border-t border-line pt-6">
          <Stat label="games" value={stats.games} />
          <Stat label="upstream projects" value={stats.projects} />
          <Stat label="verified builds" value={stats.verifiedBuilds} />
        </dl>
      </section>

      <CatalogGrid entries={entries} />
    </>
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
