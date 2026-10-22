import assert from "node:assert/strict";
import { test } from "node:test";
import { deflateRawSync } from "node:zlib";
import { crc32 } from "../src/lib/patch";
import { findZipEntry, listZip, readZipEntry, ZipError } from "../src/lib/zip";

/** Writes a plain zip (no zip64) with stored or deflated entries. */
function makeZip(files: { name: string; data: Uint8Array; deflate?: boolean }[]): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const u16 = (n: number) => [n & 0xff, (n >>> 8) & 0xff];
  const u32 = (n: number) => [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff];
  for (const f of files) {
    const name = enc.encode(f.name);
    const method = f.deflate ? 8 : 0;
    const payload = f.deflate ? new Uint8Array(deflateRawSync(f.data)) : f.data;
    const crc = crc32(f.data);
    const local = Uint8Array.from([
      ...u32(0x04034b50), ...u16(20), ...u16(0x800), ...u16(method), ...u16(0), ...u16(0),
      ...u32(crc), ...u32(payload.length), ...u32(f.data.length), ...u16(name.length), ...u16(0),
    ]);
    chunks.push(local, name, payload);
    central.push(
      Uint8Array.from([
        ...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x800), ...u16(method), ...u16(0), ...u16(0),
        ...u32(crc), ...u32(payload.length), ...u32(f.data.length), ...u16(name.length), ...u16(0),
        ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset),
      ]),
      name,
    );
    offset += local.length + name.length + payload.length;
  }
  const dir = central.reduce((n, c) => n + c.length, 0);
  const eocd = Uint8Array.from([
    ...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length),
    ...u32(dir), ...u32(offset), ...u16(0),
  ]);
  const all = [...chunks, ...central, eocd];
  const out = new Uint8Array(all.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of all) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

const text = (s: string) => new TextEncoder().encode(s);

test("lists entries and extracts stored and deflated files", async () => {
  const big = new Uint8Array(5000).fill(0x41);
  const zip = makeZip([
    { name: "Patches/README.md", data: text("read me") },
    { name: "Patches/Version USA/Game_USA_1.0_Patch.bps", data: big, deflate: true },
    { name: "Patches/Version EU/Game_EU_Patch.bps", data: text("BPS1..."), deflate: true },
  ]);
  const entries = listZip(zip);
  assert.deepEqual(
    entries.map((e) => [e.name, e.size, e.method]),
    [
      ["Patches/README.md", 7, 0],
      ["Patches/Version USA/Game_USA_1.0_Patch.bps", 5000, 8],
      ["Patches/Version EU/Game_EU_Patch.bps", 7, 8],
    ],
  );
  assert.deepEqual(await readZipEntry(zip, entries[0]), text("read me"));
  assert.deepEqual(await readZipEntry(zip, entries[1]), big);

  const usa = findZipEntry(entries, "/Version USA/.*_1\\.0_Patch\\.bps$");
  assert.equal(usa.name, "Patches/Version USA/Game_USA_1.0_Patch.bps");
  assert.throws(() => findZipEntry(entries, "\\.bps$"), /2 files in the archive match/);
  assert.throws(() => findZipEntry(entries, "\\.ips$"), /No file in the archive/);
});

test("a corrupted entry fails its CRC32 check", async () => {
  const zip = makeZip([{ name: "a.bin", data: text("hello world") }]);
  const entries = listZip(zip);
  const broken = zip.slice();
  broken[30 + 5 + 1] ^= 0xff; // first payload byte, after the 30-byte header and 5-byte name
  await assert.rejects(readZipEntry(broken, entries[0]), ZipError);
});

test("non-zip data is refused", () => {
  assert.throws(() => listZip(text("BPS1 not a zip")), /Not a zip archive/);
});
