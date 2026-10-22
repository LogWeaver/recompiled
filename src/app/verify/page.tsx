import type { Metadata } from "next";
import { VerifyDownload } from "@/components/verify-download";
import { getHashIndex } from "@/lib/catalog";

export const metadata: Metadata = {
  title: "Verify a download",
  description:
    "Hash a downloaded file in your browser and check it against the builds pinned in the Recompiled catalog.",
};

export default function VerifyPage() {
  const index = getHashIndex();

  return (
    <div className="fade-up mx-auto max-w-2xl">
      <h1 className="text-3xl font-semibold tracking-tight">Verify a download</h1>
      <p className="mt-3 text-dim">
        Every build in the catalog is pinned to a SHA-256 hash taken from the
        upstream release. Drop the file you downloaded and we compute its hash
        right here in the browser and tell you exactly which game, version and
        platform it is, or that it is not something we recognise.
      </p>

      <div className="mt-8">
        <VerifyDownload index={index} />
      </div>

      <p className="mt-8 text-xs text-faint">
        {index.length} pinned builds in the index. The file never leaves your
        device; hashing runs locally with WebAssembly.
      </p>
    </div>
  );
}
