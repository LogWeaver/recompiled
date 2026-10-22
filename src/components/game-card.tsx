import Link from "next/link";
import type { Game, Lock } from "../../catalog/schema";
import {
  KIND_LABEL,
  MATURITY_LABEL,
  ORIGIN_LABEL,
  PLATFORM_LABEL,
} from "@/lib/format";
import { Badge, CheckIcon } from "./badge";

export type CardData = { game: Game; lock: Lock | null };

const maturityTone = {
  stable: "ok",
  beta: "warn",
  "in-development": "neutral",
} as const;

export function GameCard({ game, lock }: CardData) {
  const verified = lock?.builds.filter((b) => b.sha256).length ?? 0;
  const platforms = Array.from(
    new Set((lock?.builds ?? []).map((b) => b.platform)),
  );

  return (
    <Link
      href={`/games/${game.slug}`}
      className="group flex flex-col rounded-xl border border-line bg-panel p-5 transition hover:border-line-2 hover:bg-panel-2"
    >
      <div className="flex items-center justify-between gap-3 text-xs text-dim">
        <span>
          {ORIGIN_LABEL[game.originalPlatform]} · {game.originalYear}
        </span>
        <span className="flex items-center gap-1.5">
          {game.project.sourceAccess === "closed" && (
            <Badge tone="warn">Unaudited</Badge>
          )}
          <Badge tone={maturityTone[game.project.maturity]}>
            {MATURITY_LABEL[game.project.maturity]}
          </Badge>
        </span>
      </div>

      <h3 className="mt-3 text-lg font-semibold leading-snug tracking-tight group-hover:text-accent">
        {game.title}
      </h3>
      <p className="mt-1 text-sm text-dim">
        {game.project.name} · {KIND_LABEL[game.project.kind]}
      </p>
      <p className="mt-3 line-clamp-3 text-sm text-ink/80">{game.tagline}</p>

      <div className="mt-auto flex items-center justify-between gap-3 pt-5 text-xs">
        <span className="mono min-w-0 truncate text-dim">
          {lock ? lock.release.tag : "pending verification"}
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          {platforms.map((p) => (
            <span
              key={p}
              className="rounded border border-line px-1.5 py-0.5 text-faint"
            >
              {PLATFORM_LABEL[p]}
            </span>
          ))}
        </span>
      </div>

      {verified > 0 && (
        <div className="mt-3 flex items-center gap-1.5 text-xs text-ok">
          <CheckIcon />
          {verified} verified {verified === 1 ? "build" : "builds"}
        </div>
      )}
    </Link>
  );
}
