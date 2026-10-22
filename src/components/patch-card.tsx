import Link from "next/link";
import type { Patch, PatchLock } from "../../catalog/schema";
import { PATCH_CATEGORY_LABEL, PATCH_FORMAT_LABEL } from "@/lib/format";
import { CheckIcon } from "./badge";

export function PatchCard({
  patch,
  lock,
}: {
  patch: Patch;
  lock: PatchLock | null;
}) {
  const verified = lock?.patches.filter((p) => p.sha256).length ?? 0;

  return (
    <Link
      href={`/patches/${patch.slug}`}
      className="group flex w-full flex-col rounded-xl border border-line bg-panel p-5 transition hover:border-line-2 hover:bg-panel-2"
    >
      <p className="text-xs text-dim">
        {PATCH_CATEGORY_LABEL[patch.category]} · {patch.baseGame.title}
      </p>
      <h3 className="mt-3 text-lg font-semibold leading-snug tracking-tight group-hover:text-accent">
        {patch.title}
      </h3>
      <p className="mt-3 line-clamp-3 text-sm text-ink/80">{patch.tagline}</p>

      <div className="mt-auto flex items-center justify-between gap-3 pt-5 text-xs">
        <span className="mono min-w-0 truncate text-dim">
          {lock ? lock.release.tag : "pending verification"}
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          <span className="rounded border border-line px-1.5 py-0.5 text-faint">
            {patch.baseGame.system}
          </span>
          <span className="rounded border border-line px-1.5 py-0.5 text-faint">
            {PATCH_FORMAT_LABEL[patch.format]}
          </span>
        </span>
      </div>

      {verified > 0 && (
        <div className="mt-3 flex items-center gap-1.5 text-xs text-ok">
          <CheckIcon />
          {verified} pinned {verified === 1 ? "patch" : "patches"} · applied in your browser
        </div>
      )}
    </Link>
  );
}
