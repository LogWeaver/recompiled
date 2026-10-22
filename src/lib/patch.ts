import type { PatchFormat } from "../../catalog/schema";

/**
 * Binary patch formats, implemented in plain TypeScript so they run the same
 * in the browser (where patching happens) and in Node (where the verifier
 * inspects a pinned patch and the tests run).
 *
 * IPS: "PATCH" + records + "EOF". No checksums.
 * UPS: "UPS1" + sizes + XOR blocks + CRC32 of input, output and patch.
 * BPS: "BPS1" + sizes + metadata + actions + CRC32 of source, target, patch.
 * xdelta (VCDIFF) is recognised but not applied; see `applyPatch`.
 *
 * Nothing here touches the network or the file system.
 */

export class PatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PatchError";
  }
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

/** Standard CRC-32 (IEEE 802.3), as used by zip, UPS and BPS. */
export function crc32(bytes: Uint8Array, seed = 0): number {
  let c = (seed ^ 0xffffffff) >>> 0;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function crc32Hex(bytes: Uint8Array): string {
  return crc32(bytes).toString(16).padStart(8, "0");
}

function readU32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

function hex8(n: number): string {
  return n.toString(16).padStart(8, "0");
}

function startsWith(bytes: Uint8Array, ascii: string): boolean {
  if (bytes.length < ascii.length) return false;
  for (let i = 0; i < ascii.length; i++) {
    if (bytes[i] !== ascii.charCodeAt(i)) return false;
  }
  return true;
}

export function detectFormat(bytes: Uint8Array): PatchFormat | null {
  if (startsWith(bytes, "PATCH")) return "ips";
  if (startsWith(bytes, "UPS1")) return "ups";
  if (startsWith(bytes, "BPS1")) return "bps";
  if (
    bytes.length >= 4 &&
    bytes[0] === 0xd6 &&
    bytes[1] === 0xc3 &&
    bytes[2] === 0xc4
  ) {
    return "xdelta";
  }
  return null;
}

export type PatchSide = { size: number; crc32: string };

export type PatchInfo = {
  format: PatchFormat;
  /** What the patch expects as input. Null for IPS and xdelta. */
  source: PatchSide | null;
  /** What the patch produces. Null for IPS and xdelta. */
  target: PatchSide | null;
  /** BPS metadata (usually empty or XML written by the patch tool). */
  metadata?: string;
};

/**
 * Reads the headers and checksums of a patch without applying it. Throws a
 * PatchError when the file is not a patch or its own checksum fails.
 */
export function inspectPatch(bytes: Uint8Array): PatchInfo {
  const format = detectFormat(bytes);
  if (!format) throw new PatchError("Not an IPS, UPS, BPS or xdelta patch.");
  switch (format) {
    case "ips": {
      parseIps(bytes); // validates structure
      return { format, source: null, target: null };
    }
    case "ups": {
      const h = parseUps(bytes);
      return {
        format,
        source: { size: h.inputSize, crc32: hex8(h.inputCrc) },
        target: { size: h.outputSize, crc32: hex8(h.outputCrc) },
      };
    }
    case "bps": {
      const h = parseBps(bytes);
      return {
        format,
        source: { size: h.sourceSize, crc32: hex8(h.sourceCrc) },
        target: { size: h.targetSize, crc32: hex8(h.targetCrc) },
        metadata: h.metadata,
      };
    }
    case "xdelta":
      return { format, source: null, target: null };
  }
}

export type ApplyResult = {
  format: PatchFormat;
  output: Uint8Array;
  /** CRC32 of the output, in hex, computed after patching. */
  outputCrc32: string;
  /** Present when the format carries a target checksum. */
  expectedCrc32: string | null;
};

/**
 * Applies `patch` to `source` entirely in memory. Refuses to produce output
 * when a format's own checksum says the base is wrong or the result is
 * corrupt, so a player never ends up with a silently broken file.
 */
export function applyPatch(patch: Uint8Array, source: Uint8Array): ApplyResult {
  const format = detectFormat(patch);
  if (!format) throw new PatchError("Not an IPS, UPS, BPS or xdelta patch.");
  switch (format) {
    case "ips": {
      const output = applyIps(patch, source);
      return { format, output, outputCrc32: crc32Hex(output), expectedCrc32: null };
    }
    case "ups": {
      const h = parseUps(patch);
      const output = applyUps(h, source);
      return {
        format,
        output,
        outputCrc32: crc32Hex(output),
        expectedCrc32: hex8(h.reversed ? h.inputCrc : h.outputCrc),
      };
    }
    case "bps": {
      const h = parseBps(patch);
      const output = applyBps(h, source);
      return { format, output, outputCrc32: crc32Hex(output), expectedCrc32: hex8(h.targetCrc) };
    }
    case "xdelta":
      throw new PatchError(
        "xdelta patches are not supported in the browser yet. Apply this one with xdelta3 on your own machine.",
      );
  }
}

/* ----------------------------------------------------------------------- */
/* IPS                                                                       */
/* ----------------------------------------------------------------------- */

type IpsRecord =
  | { offset: number; data: Uint8Array }
  | { offset: number; rle: { size: number; value: number } };

type IpsPatch = { records: IpsRecord[]; truncate: number | null };

function parseIps(bytes: Uint8Array): IpsPatch {
  if (!startsWith(bytes, "PATCH")) throw new PatchError("Not an IPS patch.");
  const records: IpsRecord[] = [];
  let i = 5;
  for (;;) {
    if (i + 3 > bytes.length) throw new PatchError("IPS patch is truncated.");
    if (bytes[i] === 0x45 && bytes[i + 1] === 0x4f && bytes[i + 2] === 0x46) {
      // "EOF". An optional 3-byte truncation length may follow.
      i += 3;
      break;
    }
    const offset = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    i += 3;
    if (i + 2 > bytes.length) throw new PatchError("IPS patch is truncated.");
    const size = (bytes[i] << 8) | bytes[i + 1];
    i += 2;
    if (size === 0) {
      if (i + 3 > bytes.length) throw new PatchError("IPS patch is truncated.");
      const rleSize = (bytes[i] << 8) | bytes[i + 1];
      const value = bytes[i + 2];
      i += 3;
      records.push({ offset, rle: { size: rleSize, value } });
    } else {
      if (i + size > bytes.length) throw new PatchError("IPS patch is truncated.");
      records.push({ offset, data: bytes.subarray(i, i + size) });
      i += size;
    }
  }
  let truncate: number | null = null;
  if (i + 3 === bytes.length) {
    truncate = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
  } else if (i !== bytes.length) {
    throw new PatchError("IPS patch has trailing data after EOF.");
  }
  return { records, truncate };
}

function applyIps(patch: Uint8Array, source: Uint8Array): Uint8Array {
  const { records, truncate } = parseIps(patch);
  let size = source.length;
  for (const r of records) {
    const end = r.offset + ("data" in r ? r.data.length : r.rle.size);
    if (end > size) size = end;
  }
  const output = new Uint8Array(size);
  output.set(source);
  for (const r of records) {
    if ("data" in r) output.set(r.data, r.offset);
    else output.fill(r.rle.value, r.offset, r.offset + r.rle.size);
  }
  return truncate !== null && truncate < output.length
    ? output.slice(0, truncate)
    : output;
}

/* ----------------------------------------------------------------------- */
/* Variable-length integers shared by UPS and BPS                           */
/* ----------------------------------------------------------------------- */

class Reader {
  pos: number;
  constructor(
    readonly bytes: Uint8Array,
    start: number,
    readonly end: number,
  ) {
    this.pos = start;
  }
  byte(): number {
    if (this.pos >= this.end) throw new PatchError("Patch is truncated.");
    return this.bytes[this.pos++];
  }
  /** beat's varint: 7 bits per byte, high bit terminates, biased per byte. */
  varint(): number {
    let data = 0;
    let shift = 1;
    for (;;) {
      const x = this.byte();
      data += (x & 0x7f) * shift;
      if (x & 0x80) break;
      shift *= 128;
      data += shift;
      if (data > Number.MAX_SAFE_INTEGER) throw new PatchError("Patch length overflow.");
    }
    return data;
  }
}

/* ----------------------------------------------------------------------- */
/* UPS                                                                       */
/* ----------------------------------------------------------------------- */

type UpsPatch = {
  inputSize: number;
  outputSize: number;
  inputCrc: number;
  outputCrc: number;
  /** XOR blocks: absolute offset and bytes. */
  blocks: { offset: number; data: Uint8Array }[];
  /** Set by applyUps when the file given is the patch's output. */
  reversed: boolean;
};

function parseUps(bytes: Uint8Array): UpsPatch {
  if (!startsWith(bytes, "UPS1")) throw new PatchError("Not a UPS patch.");
  if (bytes.length < 4 + 12) throw new PatchError("UPS patch is truncated.");
  const patchCrc = readU32LE(bytes, bytes.length - 4);
  if (crc32(bytes.subarray(0, bytes.length - 4)) !== patchCrc) {
    throw new PatchError("UPS patch failed its own CRC32 check; the download is corrupt.");
  }
  const inputCrc = readU32LE(bytes, bytes.length - 12);
  const outputCrc = readU32LE(bytes, bytes.length - 8);
  const r = new Reader(bytes, 4, bytes.length - 12);
  const inputSize = r.varint();
  const outputSize = r.varint();
  const blocks: UpsPatch["blocks"] = [];
  let offset = 0;
  while (r.pos < r.end) {
    offset += r.varint();
    const start = r.pos;
    while (r.byte() !== 0) {
      /* scan to the terminator */
    }
    blocks.push({ offset, data: bytes.subarray(start, r.pos - 1) });
    offset += r.pos - start; // data bytes plus the terminator
  }
  return { inputSize, outputSize, inputCrc, outputCrc, blocks, reversed: false };
}

function applyUps(h: UpsPatch, source: Uint8Array): Uint8Array {
  const sourceCrc = crc32(source);
  if (sourceCrc !== h.inputCrc || source.length !== h.inputSize) {
    if (sourceCrc === h.outputCrc && source.length === h.outputSize) {
      // UPS is symmetric: XOR against the output restores the input.
      h.reversed = true;
    } else {
      throw new PatchError(
        `This file is not the base the patch expects (CRC32 ${hex8(sourceCrc)}, expected ${hex8(h.inputCrc)}).`,
      );
    }
  }
  const outSize = h.reversed ? h.inputSize : h.outputSize;
  const output = new Uint8Array(outSize);
  output.set(source.subarray(0, Math.min(source.length, outSize)));
  for (const b of h.blocks) {
    for (let i = 0; i < b.data.length; i++) {
      const at = b.offset + i;
      if (at < outSize) output[at] ^= b.data[i];
    }
  }
  const expected = h.reversed ? h.inputCrc : h.outputCrc;
  const got = crc32(output);
  if (got !== expected) {
    throw new PatchError(
      `Patched output failed its CRC32 check (got ${hex8(got)}, expected ${hex8(expected)}).`,
    );
  }
  return output;
}

/* ----------------------------------------------------------------------- */
/* BPS                                                                       */
/* ----------------------------------------------------------------------- */

type BpsPatch = {
  sourceSize: number;
  targetSize: number;
  metadata: string;
  sourceCrc: number;
  targetCrc: number;
  /** Offsets of the action stream within the patch bytes. */
  actionsStart: number;
  actionsEnd: number;
  bytes: Uint8Array;
};

function parseBps(bytes: Uint8Array): BpsPatch {
  if (!startsWith(bytes, "BPS1")) throw new PatchError("Not a BPS patch.");
  if (bytes.length < 4 + 12) throw new PatchError("BPS patch is truncated.");
  const patchCrc = readU32LE(bytes, bytes.length - 4);
  if (crc32(bytes.subarray(0, bytes.length - 4)) !== patchCrc) {
    throw new PatchError("BPS patch failed its own CRC32 check; the download is corrupt.");
  }
  const sourceCrc = readU32LE(bytes, bytes.length - 12);
  const targetCrc = readU32LE(bytes, bytes.length - 8);
  const r = new Reader(bytes, 4, bytes.length - 12);
  const sourceSize = r.varint();
  const targetSize = r.varint();
  const metadataSize = r.varint();
  if (r.pos + metadataSize > r.end) throw new PatchError("BPS patch is truncated.");
  const metadata = new TextDecoder().decode(
    bytes.subarray(r.pos, r.pos + metadataSize),
  );
  r.pos += metadataSize;
  return {
    sourceSize,
    targetSize,
    metadata,
    sourceCrc,
    targetCrc,
    actionsStart: r.pos,
    actionsEnd: r.end,
    bytes,
  };
}

function applyBps(h: BpsPatch, source: Uint8Array): Uint8Array {
  const sourceCrc = crc32(source);
  if (sourceCrc !== h.sourceCrc || source.length !== h.sourceSize) {
    throw new PatchError(
      `This file is not the base the patch expects (CRC32 ${hex8(sourceCrc)}, expected ${hex8(h.sourceCrc)}).`,
    );
  }
  const output = new Uint8Array(h.targetSize);
  const r = new Reader(h.bytes, h.actionsStart, h.actionsEnd);
  let outputOffset = 0;
  let sourceRelative = 0;
  let targetRelative = 0;

  while (r.pos < r.end) {
    const data = r.varint();
    const command = data & 3;
    let length = Math.floor(data / 4) + 1;
    if (outputOffset + length > h.targetSize) {
      throw new PatchError("BPS action writes past the end of the target.");
    }
    switch (command) {
      case 0: {
        // SourceRead
        if (outputOffset + length > source.length) {
          throw new PatchError("BPS SourceRead past the end of the source.");
        }
        output.set(source.subarray(outputOffset, outputOffset + length), outputOffset);
        outputOffset += length;
        break;
      }
      case 1: {
        // TargetRead
        if (r.pos + length > r.end) throw new PatchError("BPS patch is truncated.");
        output.set(h.bytes.subarray(r.pos, r.pos + length), outputOffset);
        r.pos += length;
        outputOffset += length;
        break;
      }
      case 2: {
        // SourceCopy
        const d = r.varint();
        sourceRelative += (d & 1 ? -1 : 1) * Math.floor(d / 2);
        if (sourceRelative < 0 || sourceRelative + length > source.length) {
          throw new PatchError("BPS SourceCopy out of range.");
        }
        output.set(source.subarray(sourceRelative, sourceRelative + length), outputOffset);
        sourceRelative += length;
        outputOffset += length;
        break;
      }
      case 3: {
        // TargetCopy: byte by byte on purpose, the ranges may overlap (RLE).
        const d = r.varint();
        targetRelative += (d & 1 ? -1 : 1) * Math.floor(d / 2);
        if (targetRelative < 0 || targetRelative >= outputOffset) {
          throw new PatchError("BPS TargetCopy out of range.");
        }
        while (length--) output[outputOffset++] = output[targetRelative++];
        break;
      }
    }
  }
  if (outputOffset !== h.targetSize) {
    throw new PatchError("BPS patch ended before the target was complete.");
  }
  const got = crc32(output);
  if (got !== h.targetCrc) {
    throw new PatchError(
      `Patched output failed its CRC32 check (got ${hex8(got)}, expected ${hex8(h.targetCrc)}).`,
    );
  }
  return output;
}
