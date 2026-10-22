import Link from "next/link";
import type { Emulator, Lock } from "../../catalog/schema";
import { PLATFORM_LABEL } from "@/lib/format";
import { CheckIcon } from "./badge";

export function EmulatorCard({
  emulator,
  lock,
}: {
  emulator: Emulator;
  lock: Lock | null;
}) {
  const verified = lock?.builds.filter((b) => b.sha256).length ?? 0;
  const platforms = Array.from(
    new Set((lock?.builds ?? []).map((b) => b.platform)),
  );
  const systems =
    emulator.systems.length > 3
      ? `${emulator.systems.slice(0, 3).join(", ")} +${emulator.systems.length - 3}`
      : emulator.systems.join(", ");

  return (
    <Link
      href={`/emulators/${emulator.slug}`}
      className="group flex w-full flex-col rounded-xl border border-line bg-panel p-5 transition hover:border-line-2 hover:bg-panel-2"
    >
      <p className="text-xs text-dim">{systems}</p>
      <h3 className="mt-3 text-lg font-semibold leading-snug tracking-tight group-hover:text-accent">
        {emulator.name}
      </h3>
      <p className="mt-3 line-clamp-3 text-sm text-ink/80">{emulator.tagline}</p>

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
