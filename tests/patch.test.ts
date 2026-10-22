import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applyPatch,
  crc32,
  crc32Hex,
  detectFormat,
  inspectPatch,
  PatchError,
} from "../src/lib/patch";

/* ----------------------------------------------------------------------- */
/* Fixture builders: tiny encoders for each format, written independently  */
/* of the decoder so a shared misunderstanding cannot make both agree.      */
/* ----------------------------------------------------------------------- */

const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function u32le(n: number): Uint8Array {
  return Uint8Array.of(n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff);
}

/** beat's varint encoder, as in the UPS and BPS specifications. */
function varint(value: number): number[] {
  const out: number[] = [];
  let data = value;
  for (;;) {
    const x = data & 0x7f;
    data = Math.floor(data / 128);
    if (data === 0) {
      out.push(0x80 | x);
      return out;
    }
    out.push(x);
    data -= 1;
  }
}

function ipsPatch(
  records: ({ offset: number; data: Uint8Array } | { offset: number; rle: [number, number] })[],
  truncate?: number,
): Uint8Array {
  const parts: Uint8Array[] = [ascii("PATCH")];
  for (const r of records) {
    const o = r.offset;
    parts.push(Uint8Array.of((o >>> 16) & 0xff, (o >>> 8) & 0xff, o & 0xff));
    if ("data" in r) {
      parts.push(Uint8Array.of(r.data.length >>> 8, r.data.length & 0xff), r.data);
    } else {
      const [size, value] = r.rle;
      parts.push(Uint8Array.of(0, 0, size >>> 8, size & 0xff, value));
    }
  }
  parts.push(ascii("EOF"));
  if (truncate !== undefined) {
    parts.push(Uint8Array.of((truncate >>> 16) & 0xff, (truncate >>> 8) & 0xff, truncate & 0xff));
  }
  return concat(...parts);
}

function upsPatch(input: Uint8Array, output: Uint8Array): Uint8Array {
  const body: number[] = [...varint(input.length), ...varint(output.length)];
  const n = Math.max(input.length, output.length);
  let last = 0;
  let i = 0;
  while (i < n) {
    const a = input[i] ?? 0;
    const b = output[i] ?? 0;
    if (a === b) {
      i++;
      continue;
    }
    body.push(...varint(i - last));
    while (i < n && (input[i] ?? 0) !== (output[i] ?? 0)) {
      body.push((input[i] ?? 0) ^ (output[i] ?? 0));
      i++;
    }
    body.push(0);
    i++;
    last = i;
  }
  const head = concat(ascii("UPS1"), Uint8Array.from(body), u32le(crc32(input)), u32le(crc32(output)));
  return concat(head, u32le(crc32(head)));
}

type BpsAction =
  | { sourceRead: number }
  | { targetRead: Uint8Array }
  | { sourceCopy: [length: number, offset: number] }
  | { targetCopy: [length: number, offset: number] };

/**
 * Builds a BPS patch from an explicit action list, tracking the relative
 * offsets the way an encoder would, and returns the target it produces so a
 * test can compare the decoder's output against an independent model.
 */
function bpsPatch(
  source: Uint8Array,
  actions: BpsAction[],
  metadata = "",
): { patch: Uint8Array; target: Uint8Array } {
  const target: number[] = [];
  const body: number[] = [];
  let sourceRel = 0;
  let targetRel = 0;
  const cmd = (command: number, length: number) => varint((length - 1) * 4 + command);
  for (const a of actions) {
    if ("sourceRead" in a) {
      body.push(...cmd(0, a.sourceRead));
      for (let i = 0; i < a.sourceRead; i++) target.push(source[target.length]);
    } else if ("targetRead" in a) {
      body.push(...cmd(1, a.targetRead.length), ...a.targetRead);
      target.push(...a.targetRead);
    } else if ("sourceCopy" in a) {
      const [length, offset] = a.sourceCopy;
      const delta = offset - sourceRel;
      body.push(...cmd(2, length), ...varint(Math.abs(delta) * 2 + (delta < 0 ? 1 : 0)));
      for (let i = 0; i < length; i++) target.push(source[offset + i]);
      sourceRel = offset + length;
    } else {
      const [length, offset] = a.targetCopy;
      const delta = offset - targetRel;
      body.push(...cmd(3, length), ...varint(Math.abs(delta) * 2 + (delta < 0 ? 1 : 0)));
      for (let i = 0; i < length; i++) target.push(target[offset + i]);
      targetRel = offset + length;
    }
  }
  const t = Uint8Array.from(target);
  const meta = new TextEncoder().encode(metadata);
  const head = concat(
    ascii("BPS1"),
    Uint8Array.from([...varint(source.length), ...varint(t.length), ...varint(meta.length)]),
    meta,
    Uint8Array.from(body),
    u32le(crc32(source)),
    u32le(crc32(t)),
  );
  return { patch: concat(head, u32le(crc32(head))), target: t };
}

function bytes(n: number, seed = 1): Uint8Array {
  const out = new Uint8Array(n);
  let x = seed;
  for (let i = 0; i < n; i++) {
    x = (x * 1103515245 + 12345) & 0x7fffffff;
    out[i] = x >>> 16;
  }
  return out;
}

/* ----------------------------------------------------------------------- */

test("crc32 matches the IEEE reference values", () => {
  assert.equal(crc32Hex(ascii("")), "00000000");
  assert.equal(crc32Hex(ascii("123456789")), "cbf43926");
  assert.equal(crc32Hex(ascii("The quick brown fox jumps over the lazy dog")), "414fa339");
});

test("detectFormat recognises the four formats", () => {
  assert.equal(detectFormat(ascii("PATCHxxx")), "ips");
  assert.equal(detectFormat(ascii("UPS1xxxx")), "ups");
  assert.equal(detectFormat(ascii("BPS1xxxx")), "bps");
  assert.equal(detectFormat(Uint8Array.of(0xd6, 0xc3, 0xc4, 0x00)), "xdelta");
  assert.equal(detectFormat(ascii("hello")), null);
});

/* IPS */

test("IPS: data records, RLE records, extension past the source and truncation", () => {
  const source = ascii("0123456789abcdef");
  const patch = ipsPatch([
    { offset: 2, data: ascii("XY") },
    { offset: 8, rle: [4, 0x2d] },
    { offset: 16, data: ascii("++") }, // grows the file
  ]);
  const r = applyPatch(patch, source);
  assert.equal(r.format, "ips");
  assert.equal(new TextDecoder().decode(r.output), "01XY4567----cdef++");
  assert.equal(r.expectedCrc32, null);
  assert.equal(r.outputCrc32, crc32Hex(r.output));

  const truncated = applyPatch(ipsPatch([{ offset: 0, data: ascii("Z") }], 4), source);
  assert.equal(new TextDecoder().decode(truncated.output), "Z123");

  const info = inspectPatch(patch);
  assert.deepEqual(info, { format: "ips", source: null, target: null });
});

test("IPS: refuses truncated and trailing-garbage patches", () => {
  const good = ipsPatch([{ offset: 0, data: ascii("AB") }]);
  assert.throws(() => applyPatch(good.subarray(0, good.length - 2), ascii("xx")), PatchError);
  assert.throws(() => applyPatch(concat(good, ascii("junk")), ascii("xx")), PatchError);
});

/* UPS */

test("UPS: applies XOR blocks, grows the output and verifies both checksums", () => {
  const input = bytes(300, 7);
  const output = bytes(340, 7);
  output.set(ascii("changed!"), 10);
  output.fill(0, 250, 260);
  for (let i = 300; i < 340; i++) output[i] = i & 0xff;
  const patch = upsPatch(input, output);

  const info = inspectPatch(patch);
  assert.equal(info.format, "ups");
  assert.deepEqual(info.source, { size: 300, crc32: crc32Hex(input) });
  assert.deepEqual(info.target, { size: 340, crc32: crc32Hex(output) });

  const r = applyPatch(patch, input);
  assert.deepEqual(r.output, output);
  assert.equal(r.expectedCrc32, crc32Hex(output));
  assert.equal(r.outputCrc32, crc32Hex(output));
});

test("UPS: shrinking the file and reverse application", () => {
  const input = bytes(64, 3);
  const output = bytes(40, 3);
  output[5] ^= 0xff;
  const patch = upsPatch(input, output);
  assert.deepEqual(applyPatch(patch, input).output, output);
  // UPS is symmetric: feeding the output back restores the input.
  const back = applyPatch(patch, output);
  assert.deepEqual(back.output, input);
  assert.equal(back.expectedCrc32, crc32Hex(input));
});

test("UPS: refuses the wrong base and a corrupt patch", () => {
  const input = bytes(100, 11);
  const output = bytes(100, 12);
  const patch = upsPatch(input, output);
  assert.throws(() => applyPatch(patch, bytes(100, 13)), /not the base the patch expects/);
  const corrupt = patch.slice();
  corrupt[8] ^= 0x01;
  assert.throws(() => applyPatch(corrupt, input), /failed its own CRC32/);
  assert.throws(() => inspectPatch(corrupt), PatchError);
});

/* BPS */

test("BPS: all four actions, metadata, and both checksums", () => {
  const source = bytes(200, 5);
  const { patch, target } = bpsPatch(
    source,
    [
      { sourceRead: 20 },
      { targetRead: ascii("hello, world") },
      { sourceCopy: [30, 100] }, // forward seek
      { sourceCopy: [10, 50] }, // backward seek
      { targetCopy: [5, 20] }, // copies "hello"
      { targetCopy: [12, 70] }, // overlapping run (RLE style)
      { sourceRead: 8 },
    ],
    "<test/>",
  );

  const info = inspectPatch(patch);
  assert.equal(info.format, "bps");
  assert.deepEqual(info.source, { size: 200, crc32: crc32Hex(source) });
  assert.deepEqual(info.target, { size: target.length, crc32: crc32Hex(target) });
  assert.equal(info.metadata, "<test/>");

  const r = applyPatch(patch, source);
  assert.equal(r.format, "bps");
  assert.deepEqual(r.output, target);
  assert.equal(r.expectedCrc32, crc32Hex(target));
  assert.equal(r.outputCrc32, r.expectedCrc32);
});

test("BPS: a run that reads past the source or the target is refused", () => {
  const source = bytes(16, 2);
  const { patch } = bpsPatch(source, [{ sourceRead: 16 }, { sourceRead: 4 }]);
  // The encoder model happily wrote undefined bytes; the decoder must refuse.
  assert.throws(() => applyPatch(patch, source), PatchError);
});

test("BPS: refuses the wrong base, a modified size, and a corrupt patch", () => {
  const source = bytes(128, 9);
  const { patch } = bpsPatch(source, [{ sourceRead: 64 }, { targetRead: ascii("!") }]);
  assert.throws(() => applyPatch(patch, bytes(128, 10)), /not the base the patch expects/);
  assert.throws(() => applyPatch(patch, source.subarray(0, 100)), /not the base/);
  const corrupt = patch.slice();
  corrupt[corrupt.length - 20] ^= 0x40;
  assert.throws(() => applyPatch(corrupt, source), /failed its own CRC32/);
});

test("BPS: a patch whose target checksum lies is refused after applying", () => {
  const source = bytes(32, 4);
  const { patch } = bpsPatch(source, [{ sourceRead: 32 }]);
  // Flip the target CRC and re-sign the patch so only the target check fails.
  const forged = patch.slice();
  forged[forged.length - 8] ^= 0x01;
  forged.set(u32le(crc32(forged.subarray(0, forged.length - 4))), forged.length - 4);
  assert.throws(() => applyPatch(forged, source), /Patched output failed its CRC32/);
});

/* xdelta */

test("xdelta is recognised but reported as unsupported", () => {
  const vcdiff = Uint8Array.of(0xd6, 0xc3, 0xc4, 0x00, 0x00);
  assert.deepEqual(inspectPatch(vcdiff), { format: "xdelta", source: null, target: null });
  assert.throws(() => applyPatch(vcdiff, ascii("abc")), /not supported in the browser yet/);
});

test("unknown data is refused", () => {
  assert.throws(() => inspectPatch(ascii("not a patch")), /Not an IPS, UPS, BPS or xdelta/);
});
