"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useState } from "react";

const links = [
  { href: "/", label: "Games" },
  { href: "/emulators", label: "Emulators" },
  { href: "/patches", label: "Patches" },
  { href: "/guides", label: "Guides" },
  { href: "/verify", label: "Verify a download" },
  { href: "/how-it-works", label: "How it works" },
];

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/" || pathname.startsWith("/games");
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function SiteNav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const sheetId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <nav aria-label="Primary" className="hidden items-center gap-1 text-sm text-dim sm:flex">
        {links.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            aria-current={isActive(pathname, l.href) ? "page" : undefined}
            className={`rounded-md px-3 py-1.5 hover:bg-panel-2 hover:text-ink ${
              isActive(pathname, l.href) ? "text-ink" : ""
            }`}
          >
            {l.label}
          </Link>
        ))}
      </nav>

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={sheetId}
        className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-line text-dim hover:border-line-2 hover:text-ink sm:hidden"
      >
        <span className="sr-only">{open ? "Close menu" : "Open menu"}</span>
        <svg
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          className="h-5 w-5"
          aria-hidden
        >
          {open ? (
            <path d="M5 5l10 10M15 5L5 15" />
          ) : (
            <path d="M3 6h14M3 10h14M3 14h14" />
          )}
        </svg>
      </button>

      {open && (
        <div
          id={sheetId}
          className="absolute inset-x-0 top-14 border-b border-line bg-canvas shadow-[0_24px_48px_-24px_rgba(0,0,0,0.8)] sm:hidden"
        >
          <nav aria-label="Primary" className="mx-auto flex max-w-6xl flex-col px-2 py-2">
            {links.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                onClick={() => setOpen(false)}
                aria-current={isActive(pathname, l.href) ? "page" : undefined}
                className={`rounded-md px-3 py-3 text-base hover:bg-panel-2 ${
                  isActive(pathname, l.href) ? "text-ink" : "text-dim"
                }`}
              >
                {l.label}
              </Link>
            ))}
          </nav>
        </div>
      )}
    </>
  );
}
