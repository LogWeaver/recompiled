"use client";

import { useMemo, useState } from "react";
import type { OriginPlatform, ProjectKind } from "../../catalog/schema";
import { KIND_LABEL, ORIGIN_LABEL } from "@/lib/format";
import { GameCard, type CardData } from "./game-card";

const ORIGIN_ORDER: OriginPlatform[] = [
  "n64",
  "ps1",
  "ps2",
  "xbox360",
  "pc",
  "genesis",
  "gba",
];

export function CatalogGrid({ entries }: { entries: CardData[] }) {
  const [query, setQuery] = useState("");
  const [origin, setOrigin] = useState<OriginPlatform | "all">("all");
  const [kind, setKind] = useState<ProjectKind | "all">("all");

  const origins = useMemo(() => {
    const present = new Set(entries.map((e) => e.game.originalPlatform));
    return ORIGIN_ORDER.filter((o) => present.has(o));
  }, [entries]);

  const kinds = useMemo(
    () =>
      Array.from(new Set(entries.map((e) => e.game.project.kind))).sort(),
    [entries],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter(({ game }) => {
      if (origin !== "all" && game.originalPlatform !== origin) return false;
      if (kind !== "all" && game.project.kind !== kind) return false;
      if (!q) return true;
      const haystack = [
        game.title,
        game.project.name,
        game.tagline,
        game.originalDeveloper,
        game.tags.join(" "),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [entries, query, origin, kind]);

  return (
    <section aria-labelledby="catalog-heading" className="mt-4">
      <div className="flex flex-col gap-4 border-b border-line pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 id="catalog-heading" className="text-xl font-semibold tracking-tight">
            Catalog
          </h2>
          <p className="mt-1 text-sm text-dim">
            {filtered.length} of {entries.length} games
          </p>
        </div>
        <label className="relative block w-full lg:max-w-xs">
          <span className="sr-only">Search the catalog</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search games, projects, tags"
            className="w-full rounded-lg border border-line bg-panel px-3 py-2 text-sm placeholder:text-faint focus:border-accent focus:outline-none"
          />
        </label>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setOrigin("all")}
          className={`chip ${origin === "all" ? "chip-active" : ""}`}
        >
          All platforms
        </button>
        {origins.map((o) => (
          <button
            key={o}
            type="button"
            onClick={() => setOrigin(o)}
            className={`chip ${origin === o ? "chip-active" : ""}`}
          >
            {ORIGIN_LABEL[o]}
          </button>
        ))}
        <span className="mx-1 hidden h-4 w-px bg-line sm:inline-block" />
        <button
          type="button"
          onClick={() => setKind("all")}
          className={`chip ${kind === "all" ? "chip-active" : ""}`}
        >
          Any method
        </button>
        {kinds.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setKind(k)}
            className={`chip ${kind === k ? "chip-active" : ""}`}
          >
            {KIND_LABEL[k]}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <p className="mt-10 rounded-xl border border-dashed border-line-2 p-10 text-center text-dim">
          Nothing matches. Try a different search or clear the filters.
        </p>
      ) : (
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((entry) => (
            <li key={entry.game.slug} className="flex">
              <div className="flex w-full">
                <GameCard {...entry} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
