import { crc32 } from "./patch";

/**
 * A minimal zip reader for release archives that wrap a patch file. Handles
 * stored and deflated entries, which is what every zip tool writes by
 * default; zip64 and encryption are refused. Decompression uses the
 * platform's DecompressionStream, available in browsers and Node 18+.
 */

export class ZipError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ZipError";
  }
}

export type ZipEntry = {
  name: string;
  size: number;
  compressedSize: number;
  /** 0 = stored, 8 = deflate. */
  method: number;
  crc32: number;
  /** Offset of the local file header. */
  headerOffset: number;
};

const SIG_EOCD = 0x06054b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_LOCAL = 0x04034b50;

function u16(b: Uint8Array, o: number): number {
  return b[o] | (b[o + 1] << 8);
}
function u32(b: Uint8Array, o: number): number {
  return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
}

/** Lists the files in a zip from its central directory. */
export function listZip(bytes: Uint8Array): ZipEntry[] {
  // The end-of-central-directory record is at the very end, before a comment
  // of at most 65535 bytes.
  const min = Math.max(0, bytes.length - 22 - 0xffff);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= min; i--) {
    if (u32(bytes, i) === SIG_EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ZipError("Not a zip archive.");
  const count = u16(bytes, eocd + 10);
  const dirSize = u32(bytes, eocd + 12);
  const dirOffset = u32(bytes, eocd + 16);
  if (count === 0xffff || dirOffset === 0xffffffff) {
    throw new ZipError("zip64 archives are not supported.");
  }
  if (dirOffset + dirSize > bytes.length) throw new ZipError("zip central directory is out of range.");

  const entries: ZipEntry[] = [];
  const decoder = new TextDecoder();
  let p = dirOffset;
  for (let n = 0; n < count; n++) {
    if (u32(bytes, p) !== SIG_CENTRAL) throw new ZipError("Corrupt zip central directory.");
    const flags = u16(bytes, p + 8);
    const method = u16(bytes, p + 10);
    const crc = u32(bytes, p + 16);
    const compressedSize = u32(bytes, p + 20);
    const size = u32(bytes, p + 24);
    const nameLen = u16(bytes, p + 28);
    const extraLen = u16(bytes, p + 30);
    const commentLen = u16(bytes, p + 32);
    const headerOffset = u32(bytes, p + 42);
    const name = decoder.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    if (flags & 0x1) throw new ZipError(`"${name}" is encrypted.`);
    entries.push({ name, size, compressedSize, method, crc32: crc, headerOffset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Extracts one entry and checks it against the CRC32 the archive records. */
export async function readZipEntry(
  bytes: Uint8Array,
  entry: ZipEntry,
): Promise<Uint8Array> {
  const p = entry.headerOffset;
  if (p + 30 > bytes.length || u32(bytes, p) !== SIG_LOCAL) {
    throw new ZipError(`Corrupt local header for "${entry.name}".`);
  }
  const nameLen = u16(bytes, p + 26);
  const extraLen = u16(bytes, p + 28);
  const start = p + 30 + nameLen + extraLen;
  const end = start + entry.compressedSize;
  if (end > bytes.length) throw new ZipError(`"${entry.name}" is truncated.`);
  const raw = bytes.subarray(start, end);

  let out: Uint8Array;
  if (entry.method === 0) out = raw.slice();
  else if (entry.method === 8) out = await inflateRaw(raw);
  else throw new ZipError(`"${entry.name}" uses an unsupported compression method (${entry.method}).`);

  if (out.length !== entry.size || crc32(out) !== entry.crc32) {
    throw new ZipError(`"${entry.name}" failed its CRC32 check.`);
  }
  return out;
}

/** The single entry whose path matches `pattern`; throws on zero or several. */
export function findZipEntry(entries: ZipEntry[], pattern: string): ZipEntry {
  const re = new RegExp(pattern);
  const matches = entries.filter((e) => !e.name.endsWith("/") && re.test(e.name));
  if (matches.length === 1) return matches[0];
  if (matches.length === 0) throw new ZipError(`No file in the archive matches /${pattern}/.`);
  throw new ZipError(
    `${matches.length} files in the archive match /${pattern}/: ${matches.map((m) => m.name).join(", ")}`,
  );
}
