import type { Metadata } from "next";
import Link from "next/link";
import { EmulatorCard } from "@/components/emulator-card";
import { getEmulators } from "@/lib/catalog";

export const metadata: Metadata = {
  title: "Emulators",
  description:
    "Open-source emulators pinned to their upstream releases with published hashes. No games, firmware or keys included; you bring your own dumps.",
};

export default function EmulatorsPage() {
  const entries = getEmulators();
  const verified = entries.reduce(
    (n, e) => n + (e.lock?.builds.filter((b) => b.sha256).length ?? 0),
    0,
  );

  return (
    <div className="fade-up">
      <p className="text-sm font-medium text-accent">Emulators</p>
      <h1 className="mt-3 max-w-3xl text-3xl font-semibold tracking-tight sm:text-4xl">
        Open-source emulators, pinned to their upstream releases.
      </h1>
      <p className="mt-4 max-w-2xl text-dim">
        The same rule as the ports: open code, no game content, no console
        firmware or keys. Every download below points at the project&apos;s
        own GitHub release and carries a pinned SHA-256 you can check on the{" "}
        <Link href="/verify" className="text-accent underline-offset-4 hover:underline">
          verify page
        </Link>
        . Dumps, BIOS files and keys come from hardware you own, and each page
        says exactly which ones a system needs.
      </p>
      <p className="mt-2 text-sm text-faint">
        {entries.length} emulators · {verified} verified builds
      </p>

      <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {entries.map((e) => (
          <li key={e.emulator.slug} className="flex">
            <EmulatorCard {...e} />
          </li>
        ))}
      </ul>
    </div>
  );
}
