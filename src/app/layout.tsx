import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import type { Viewport } from "next";
import { JsonLd, SITE_URL } from "@/components/json-ld";
import { BRAND, Mark } from "@/components/logo";
import "./globals.css";

export const viewport: Viewport = {
  themeColor: BRAND.ink,
  colorScheme: "dark",
};

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const description =
  "Verified, safe, one-click downloads for decompiled and recompiled games. Port binaries only, pinned to upstream releases with published hashes. You bring your own game.";

export const metadata: Metadata = {
  metadataBase: new URL("https://recompiled.gg"),
  title: {
    default: "Recompiled",
    template: "%s · Recompiled",
  },
  description,
  openGraph: {
    siteName: "Recompiled",
    type: "website",
    url: "https://recompiled.gg",
    title: "Recompiled",
    description,
  },
  twitter: {
    card: "summary",
    title: "Recompiled",
    description,
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@graph": [
              {
                "@type": "WebSite",
                "@id": `${SITE_URL}/#website`,
                url: SITE_URL,
                name: "Recompiled",
                description,
                publisher: { "@id": `${SITE_URL}/#org` },
              },
              {
                "@type": "Organization",
                "@id": `${SITE_URL}/#org`,
                name: "Recompiled",
                url: SITE_URL,
              },
            ],
          }}
        />
        <header className="sticky top-0 z-20 border-b border-line/80 bg-canvas/80 backdrop-blur">
          <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
            <Link
              href="/"
              className="flex items-center gap-2 font-semibold tracking-tight"
            >
              <Mark size={22} id="rc-mark-header" />
              {BRAND.name}
            </Link>
            <nav className="flex items-center gap-1 text-sm text-dim">
              <Link
                href="/"
                className="rounded-md px-3 py-1.5 hover:bg-panel-2 hover:text-ink"
              >
                Games
              </Link>
              <Link
                href="/emulators"
                className="rounded-md px-3 py-1.5 hover:bg-panel-2 hover:text-ink"
              >
                Emulators
              </Link>
              <Link
                href="/guides"
                className="rounded-md px-3 py-1.5 hover:bg-panel-2 hover:text-ink"
              >
                Guides
              </Link>
              <Link
                href="/verify"
                className="rounded-md px-3 py-1.5 hover:bg-panel-2 hover:text-ink"
              >
                Verify a download
              </Link>
              <Link
                href="/how-it-works"
                className="rounded-md px-3 py-1.5 hover:bg-panel-2 hover:text-ink"
              >
                How it works
              </Link>
            </nav>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6">
          {children}
        </main>

        <footer className="border-t border-line/80">
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-dim sm:flex-row sm:items-start sm:justify-between sm:px-6">
            <div className="flex items-center gap-2 text-ink">
              <Mark size={18} id="rc-mark-footer" />
              <span className="font-semibold">{BRAND.name}</span>
              <span className="text-faint">·</span>
              <span className="text-dim">{BRAND.tagline}</span>
            </div>
            <p className="max-w-xl">
              Recompiled distributes open-source port and emulator binaries
              mirrored from each project&apos;s official releases. It never
              hosts ROMs, discs, firmware, keys or extracted game assets and
              never links to them. You need your own copy of every game.
            </p>
            <p className="shrink-0 text-faint">
              Not affiliated with any game publisher or upstream project.
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
