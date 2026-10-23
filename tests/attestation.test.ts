import assert from "node:assert/strict";
import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  sign as edSign,
  type KeyObject,
} from "node:crypto";
import { describe, it } from "node:test";
import {
  blake2b512,
  decideGpg,
  decideMinisign,
  decideSha256Sums,
  isFatal,
  parseMinisignPublicKey,
  parseMinisignSignature,
  parseSha256Sums,
  signatureNamesFor,
  verifyMinisign,
} from "../scripts/attestation";

/* ------------------------------------------------------------------ */
/* Fixtures                                                            */
/* ------------------------------------------------------------------ */

/**
 * A real pair from the OpenGOAL launcher 2.11.2 release: the Tauri updater
 * public key from tauri.conf.json and the `.sig` published next to
 * OpenGOAL-Launcher_2.11.2_x64_en-US.msi, both base64-wrapped as Tauri
 * does. The BLAKE2b-512 below was computed from the downloaded installer.
 */
const OPENGOAL_PUBKEY_TAURI =
  "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IDM5Q0RCMDMyRkYwQTQxOTIKUldTU1FRci9NckROT1FERSs0UjhTNzRsTHU0cjZGdTZzN1FTWGF4aldYdGFlTG56eWc5Uko4YzkK";
const OPENGOAL_PUBKEY_LINE =
  "RWSSQQr/MrDNOQDE+4R8S74lLu4r6Fu6s7QSXaxjWXtaeLnzyg9RJ8c9";
const OPENGOAL_MSI_SIG_TAURI =
  "dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIHRhdXJpIHNlY3JldCBrZXkKUlVTU1FRci9NckROT1lVS1k2VXorRTlNRG1xTGxvVmFrMFdmNjBQSUpGVHB1NklYMlBLUDYvWjlwVHZyV1lxVjJhbjg5MFFMWTk2TzZTYTFUY0plVGh0a28wdzQweGJNQlEwPQp0cnVzdGVkIGNvbW1lbnQ6IHRpbWVzdGFtcDoxNzkxNTY5MjQ4CWZpbGU6T3BlbkdPQUwtTGF1bmNoZXJfMi4xMS4yX3g2NF9lbi1VUy5tc2kJdmVyc2lvbjoyLjExLjIKOE9EY1BxOGZKQlJ6Z0w2eDVZdmJZWTlYSzJpN0c3V3VsdzN3cnJWVUVvS1ZneFhtMWU3ejBVV2xlaXlZamd5K1RobDNab1EzWWZEYnhyYndoNEVuQ0E9PQo=";
const OPENGOAL_MSI_BLAKE2B = Buffer.from(
  "e96f666d6ded054ab867d2617615c5373ab8834a2746951b6a935ba22113171437a7ae8bd52cccaeb59cd332085534d9dd00ada9bf08a2d1ab19c95fc2747ed2",
  "hex",
);
const OPENGOAL_KEY_ID = "39CDB032FF0A4192";

/** A throwaway minisign identity built from Node's own Ed25519. */
type TestKey = {
  privateKey: KeyObject;
  keyIdBytes: Buffer;
  keyId: string;
  publicKeyText: string;
};

function makeKey(): TestKey {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const spki = publicKey.export({ format: "der", type: "spki" });
  const raw = spki.subarray(spki.length - 32);
  const keyIdBytes = randomBytes(8);
  const line = Buffer.concat([
    Buffer.from("Ed", "latin1"),
    keyIdBytes,
    raw,
  ]).toString("base64");
  return {
    privateKey,
    keyIdBytes,
    keyId: Buffer.from(keyIdBytes).reverse().toString("hex").toUpperCase(),
    publicKeyText: `untrusted comment: test key\n${line}\n`,
  };
}

/** Produces a minisign signature file the way minisign and Tauri do. */
function signWith(
  key: TestKey,
  message: Buffer,
  opts: { legacy?: boolean; trustedComment?: string } = {},
): string {
  const algorithm = opts.legacy ? "Ed" : "ED";
  const signed = opts.legacy ? message : blake2b512(message);
  const signature = edSign(null, signed, key.privateKey);
  const trustedComment = opts.trustedComment ?? "timestamp:1700000000";
  const globalSignature = edSign(
    null,
    Buffer.concat([signature, Buffer.from(trustedComment, "utf8")]),
    key.privateKey,
  );
  const sigLine = Buffer.concat([
    Buffer.from(algorithm, "latin1"),
    key.keyIdBytes,
    signature,
  ]).toString("base64");
  return [
    "untrusted comment: signature from test key",
    sigLine,
    `trusted comment: ${trustedComment}`,
    globalSignature.toString("base64"),
    "",
  ].join("\n");
}

const sha256 = (data: string) => createHash("sha256").update(data).digest("hex");

/* ------------------------------------------------------------------ */
/* SHA256SUMS                                                          */
/* ------------------------------------------------------------------ */

describe("parseSha256Sums", () => {
  it("reads GNU sha256sum output, with text and binary markers", () => {
    const a = sha256("a");
    const b = sha256("b");
    const sums = parseSha256Sums(`${a}  app-win.zip\n${b} *app-linux.tar.gz\n`);
    assert.equal(sums.get("app-win.zip"), a);
    assert.equal(sums.get("app-linux.tar.gz"), b);
    assert.equal(sums.size, 2);
  });

  it("reads BSD-style lines and lowercases the digest", () => {
    const a = sha256("a").toUpperCase();
    const sums = parseSha256Sums(`SHA256 (app.dmg) = ${a}\n`);
    assert.equal(sums.get("app.dmg"), a.toLowerCase());
  });

  it("ignores comments, blank lines, CRLF and non-sum lines", () => {
    const a = sha256("a");
    const text = `# generated\r\n\r\n${a}  app.exe\r\nnot a sum line\r\n${"0".repeat(40)}  sha1-not-sha256\r\n`;
    const sums = parseSha256Sums(text);
    assert.deepEqual([...sums.entries()], [["app.exe", a]]);
  });

  it("strips directory prefixes, since GitHub flattens asset names", () => {
    const a = sha256("a");
    const sums = parseSha256Sums(`${a}  ./dist/release/app.zip\n`);
    assert.equal(sums.get("app.zip"), a);
  });

  it("handles the real Project Reclaimer layout", () => {
    const text = [
      "517ee179292ca60ffade7f31f6baffef95981467b522981613250f3dff55f6c9  project-reclaimer-client-v0.9.22.exe",
      "75ddfd0fb10b3f5f06a0d57f37e1c071143221964acb06fdd6b7ccf7cae3c647  project-reclaimer-dedicated-v0.9.22.exe",
      "4da6eb66f71132653a52b818454c680306fc604ef469a29c164d9a564c7f57c9  RCON.md",
    ].join("\n");
    const sums = parseSha256Sums(text);
    assert.equal(sums.size, 3);
    assert.equal(
      sums.get("project-reclaimer-client-v0.9.22.exe"),
      "517ee179292ca60ffade7f31f6baffef95981467b522981613250f3dff55f6c9",
    );
  });
});

describe("decideSha256Sums", () => {
  const sums = new Map([["app.zip", sha256("app")]]);

  it("verifies when the pinned hash matches the published line", () => {
    const outcome = decideSha256Sums({
      assetName: "app.zip",
      sha256: sha256("app"),
      sums,
    });
    assert.deepEqual(outcome, { status: "verified", kind: "sha256sums" });
    assert.equal(isFatal(outcome), false);
  });

  it("is a hard failure when upstream lists a different hash", () => {
    const outcome = decideSha256Sums({
      assetName: "app.zip",
      sha256: sha256("tampered"),
      sums,
    });
    assert.equal(outcome.status, "mismatch");
    assert.equal(isFatal(outcome), true);
  });

  it("leaves an asset upstream did not list unattested, without failing", () => {
    const outcome = decideSha256Sums({
      assetName: "other.zip",
      sha256: sha256("other"),
      sums,
    });
    assert.equal(outcome.status, "missing");
    assert.equal(isFatal(outcome), false);
  });

  it("skips when no hash is pinned yet", () => {
    const outcome = decideSha256Sums({ assetName: "app.zip", sha256: null, sums });
    assert.equal(outcome.status, "skipped");
  });
});

/* ------------------------------------------------------------------ */
/* minisign                                                            */
/* ------------------------------------------------------------------ */

describe("parseMinisignPublicKey", () => {
  it("accepts the bare key line, the key file and Tauri's base64 wrapping", () => {
    const fromLine = parseMinisignPublicKey(OPENGOAL_PUBKEY_LINE);
    const fromFile = parseMinisignPublicKey(
      `untrusted comment: minisign public key: ${OPENGOAL_KEY_ID}\n${OPENGOAL_PUBKEY_LINE}\n`,
    );
    const fromTauri = parseMinisignPublicKey(OPENGOAL_PUBKEY_TAURI);
    for (const k of [fromLine, fromFile, fromTauri]) {
      assert.equal(k.keyId, OPENGOAL_KEY_ID);
      assert.equal(k.key.length, 32);
      assert.ok(k.key.equals(fromLine.key));
    }
  });

  it("rejects something that is not a minisign key", () => {
    assert.throws(() => parseMinisignPublicKey("not a key"));
    assert.throws(() =>
      parseMinisignPublicKey(Buffer.from("Rd" + "x".repeat(40)).toString("base64")),
    );
  });
});

describe("parseMinisignSignature", () => {
  it("reads a real Tauri updater signature", () => {
    const sig = parseMinisignSignature(OPENGOAL_MSI_SIG_TAURI);
    assert.equal(sig.algorithm, "ED");
    assert.equal(sig.keyId, OPENGOAL_KEY_ID);
    assert.equal(sig.signature.length, 64);
    assert.equal(sig.globalSignature.length, 64);
    assert.match(sig.trustedComment, /file:OpenGOAL-Launcher_2\.11\.2_x64_en-US\.msi/);
  });

  it("rejects a truncated file", () => {
    assert.throws(() => parseMinisignSignature("untrusted comment: x\nabc\n"));
  });
});

describe("verifyMinisign", () => {
  const key = makeKey();
  const publicKey = parseMinisignPublicKey(key.publicKeyText);
  const file = randomBytes(4096);

  it("verifies a prehashed signature from the file or its BLAKE2b-512", () => {
    const signature = parseMinisignSignature(signWith(key, file));
    assert.deepEqual(verifyMinisign({ signature, publicKey, message: file }), {
      ok: true,
      keyId: key.keyId,
    });
    assert.equal(
      verifyMinisign({ signature, publicKey, blake2b512: blake2b512(file) }).ok,
      true,
    );
  });

  it("verifies a legacy signature over the whole file", () => {
    const signature = parseMinisignSignature(signWith(key, file, { legacy: true }));
    assert.equal(verifyMinisign({ signature, publicKey, message: file }).ok, true);
  });

  it("verifies the real OpenGOAL installer signature against the Tauri key", () => {
    const result = verifyMinisign({
      signature: parseMinisignSignature(OPENGOAL_MSI_SIG_TAURI),
      publicKey: parseMinisignPublicKey(OPENGOAL_PUBKEY_TAURI),
      blake2b512: OPENGOAL_MSI_BLAKE2B,
    });
    assert.deepEqual(result, { ok: true, keyId: OPENGOAL_KEY_ID });
  });

  it("rejects a file that changed after signing", () => {
    const signature = parseMinisignSignature(signWith(key, file));
    const tampered = Buffer.from(file);
    tampered[100] ^= 0xff;
    const result = verifyMinisign({ signature, publicKey, message: tampered });
    assert.equal(result.ok, false);
    assert.equal(!result.ok && result.reason, "bad-signature");
  });

  it("rejects a signature whose trusted comment was edited", () => {
    const text = signWith(key, file, { trustedComment: "file:app.zip" });
    const edited = text.replace("file:app.zip", "file:other.zip");
    const signature = parseMinisignSignature(edited);
    const result = verifyMinisign({ signature, publicKey, message: file });
    assert.equal(result.ok, false);
    assert.equal(!result.ok && result.reason, "bad-signature");
  });

  it("refuses a signature from a key other than the pinned one", () => {
    const other = makeKey();
    const signature = parseMinisignSignature(signWith(other, file));
    const result = verifyMinisign({ signature, publicKey, message: file });
    assert.equal(result.ok, false);
    assert.equal(!result.ok && result.reason, "key-mismatch");
  });

  it("cannot verify a legacy signature without the file", () => {
    const signature = parseMinisignSignature(signWith(key, file, { legacy: true }));
    const result = verifyMinisign({
      signature,
      publicKey,
      blake2b512: blake2b512(file),
    });
    assert.equal(!result.ok && result.reason, "no-message");
  });
});

describe("decideMinisign", () => {
  const key = makeKey();
  const file = randomBytes(1024);

  it("verifies and records the key id", () => {
    const outcome = decideMinisign({
      assetName: "app.zip",
      signatureText: signWith(key, file),
      publicKeyText: key.publicKeyText,
      blake2b512: blake2b512(file),
    });
    assert.deepEqual(outcome, {
      status: "verified",
      kind: "minisign",
      keyId: key.keyId,
    });
  });

  it("fails closed when the entry declares no key", () => {
    const outcome = decideMinisign({
      assetName: "app.zip",
      signatureText: signWith(key, file),
      publicKeyText: undefined,
      message: file,
    });
    assert.equal(outcome.status, "unsupported");
    assert.equal(isFatal(outcome), true);
  });

  it("is a key change, and fatal, when another key signed the release", () => {
    const other = makeKey();
    const outcome = decideMinisign({
      assetName: "app.zip",
      signatureText: signWith(other, file),
      publicKeyText: key.publicKeyText,
      message: file,
    });
    assert.equal(outcome.status, "key-changed");
    assert.equal(isFatal(outcome), true);
    assert.match(
      outcome.status === "key-changed" ? outcome.reason : "",
      /update project\.attestation\.publicKey/,
    );
  });

  it("is a mismatch, and fatal, when the bytes do not match the signature", () => {
    const outcome = decideMinisign({
      assetName: "app.zip",
      signatureText: signWith(key, file),
      publicKeyText: key.publicKeyText,
      message: randomBytes(1024),
    });
    assert.equal(outcome.status, "mismatch");
    assert.equal(isFatal(outcome), true);
  });

  it("treats an unparseable signature file as a mismatch", () => {
    const outcome = decideMinisign({
      assetName: "app.zip",
      signatureText: "garbage",
      publicKeyText: key.publicKeyText,
      message: file,
    });
    assert.equal(outcome.status, "mismatch");
  });

  it("leaves an unsigned asset unattested without failing", () => {
    const outcome = decideMinisign({
      assetName: "app.dmg",
      signatureText: null,
      publicKeyText: key.publicKeyText,
    });
    assert.equal(outcome.status, "missing");
    assert.equal(isFatal(outcome), false);
  });

  it("skips, keeping any prior result, when the file was not downloaded", () => {
    const outcome = decideMinisign({
      assetName: "app.zip",
      signatureText: signWith(key, file),
      publicKeyText: key.publicKeyText,
    });
    assert.equal(outcome.status, "skipped");
  });
});

describe("gpg and helpers", () => {
  it("reports gpg as unsupported, which is fatal", () => {
    const outcome = decideGpg({ assetName: "app.zip" });
    assert.equal(outcome.status, "unsupported");
    assert.equal(isFatal(outcome), true);
  });

  it("knows the signature file names projects use", () => {
    assert.deepEqual(signatureNamesFor("app.zip"), [
      "app.zip.minisig",
      "app.zip.sig",
      "app.zip.asc",
    ]);
  });
});
