import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Guides",
  description:
    "Plain-language guides to playing classic games on PC from your own copies: which port or emulator to use, what you need, and what to avoid.",
  alternates: { canonical: "/guides" },
};

const guides = [
  {
    href: "/guides/pokemon",
    title: "Pokémon on PC",
    summary:
      "Which emulator runs each generation from your own cartridges, how to check your dumps, which ROM hacks you can patch in the browser here, and why Radical Red and Renegade Platinum are still missing.",
  },
];

export default function GuidesPage() {
  return (
    <div className="fade-up mx-auto max-w-3xl">
      <h1 className="text-3xl font-semibold tracking-tight">Guides</h1>
      <p className="mt-3 text-dim">
        Short, specific answers to the questions people actually search for,
        written around the same rule as the catalog: open-source software, your
        own copy of the game, nothing else.
      </p>
      <ul className="mt-8 space-y-4">
        {guides.map((g) => (
          <li key={g.href}>
            <Link
              href={g.href}
              className="block rounded-xl border border-line bg-panel p-5 transition hover:border-line-2 hover:bg-panel-2"
            >
              <h2 className="text-lg font-semibold tracking-tight">{g.title}</h2>
              <p className="mt-1 text-sm text-dim">{g.summary}</p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
