"use client";

import { createMD5, createSHA1, createSHA256, type IHasher } from "hash-wasm";
import type { HashAlgorithm, Platform } from "../../catalog/schema";

/**
 * Browser-side hashing. Files are read in chunks and never leave the device.
 */

const CHUNK = 4 * 1024 * 1024;

const factories: Record<HashAlgorithm, () => Promise<IHasher>> = {
  md5: createMD5,
  sha1: createSHA1,
  sha256: createSHA256,
};

export async function hashFile(
  file: File,
  algorithms: HashAlgorithm[],
  onProgress?: (fraction: number) => void,
): Promise<Record<HashAlgorithm, string>> {
  const unique = Array.from(new Set(algorithms));
  const hashers = await Promise.all(
    unique.map(async (a) => {
      const h = await factories[a]();
      h.init();
      return [a, h] as const;
    }),
  );

  let offset = 0;
  while (offset < file.size) {
    const slice = file.slice(offset, Math.min(offset + CHUNK, file.size));
    const bytes = new Uint8Array(await slice.arrayBuffer());
    for (const [, h] of hashers) h.update(bytes);
    offset += bytes.length;
    onProgress?.(file.size === 0 ? 1 : offset / file.size);
  }

  const out = {} as Record<HashAlgorithm, string>;
  for (const [a, h] of hashers) out[a] = h.digest("hex");
  return out;
}

export function detectPlatform(): Platform | null {
  if (typeof navigator === "undefined") return null;
  const ua = navigator.userAgent;
  if (/Windows/i.test(ua)) return "windows";
  if (/Mac OS X|Macintosh/i.test(ua)) return "macos";
  if (/Linux|X11|CrOS/i.test(ua)) return "linux";
  return null;
}
