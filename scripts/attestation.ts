/**
 * Upstream attestation: checking a pinned release asset against what the
 * upstream project itself published for it, beyond the digest GitHub
 * computes. Pure logic with no I/O, so it can be tested on fixtures; the
 * fetching lives in verify-releases.ts.
 *
 * Supported:
 *   sha256sums  A SHA256SUMS-style text file (GNU `sha256sum` or BSD
 *               `SHA256 (name) = hex` lines). The pinned SHA-256 must equal
 *               the line for the asset.
 *   minisign    A minisign signature per asset, verified with Node's own
 *               Ed25519 and BLAKE2b-512 (no third-party code). Covers the
 *               `.sig` files the Tauri updater publishes, which are the
 *               minisign signature file wrapped in base64. The signing key
 *               id must match the pinned public key.
 *   gpg         Declared in the schema but not verifiable here: Node has no
 *               OpenPGP parser and the only mature JavaScript one (openpgp.js)
 *               is LGPL. The verifier reports it as unsupported and fails.
 */
import { createHash, createPublicKey, verify as edVerify } from "node:crypto";
import type { AttestationKind } from "../catalog/schema";

/* ------------------------------------------------------------------ */
/* SHA256SUMS                                                          */
/* ------------------------------------------------------------------ */

const GNU_LINE = /^\\?([0-9a-fA-F]{64})\s+[ *]?(.+?)\s*$/;
const BSD_LINE = /^SHA-?256\s*\((.+)\)\s*=\s*([0-9a-fA-F]{64})\s*$/;

/**
 * Parses a sums file into asset name -> lowercase SHA-256. Names keep their
 * path prefix stripped (`./dist/foo.zip` -> `foo.zip`) because projects
 * generate sums from a build directory and GitHub flattens assets. Lines
 * that are blank, comments or in neither format are ignored.
 */
export function parseSha256Sums(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    let name: string | undefined;
    let hash: string | undefined;
    const gnu = GNU_LINE.exec(line);
    if (gnu) {
      [, hash, name] = gnu;
    } else {
      const bsd = BSD_LINE.exec(line);
      if (bsd) [, name, hash] = bsd;
    }
    if (!name || !hash) continue;
    out.set(name.replace(/^.*[\\/]/, ""), hash.toLowerCase());
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* minisign                                                            */
/* ------------------------------------------------------------------ */

export type MinisignPublicKey = {
  /** Key id as 16 lowercase hex characters, as minisign prints it. */
  keyId: string;
  /** 32-byte Ed25519 public key. */
  key: Buffer;
};

export type MinisignSignature = {
  /** "Ed": the file itself was signed. "ED": BLAKE2b-512 of the file was. */
  algorithm: "Ed" | "ED";
  keyId: string;
  signature: Buffer;
  trustedComment: string;
  globalSignature: Buffer;
};

/** minisign stores the key id little-endian; it prints it as big-endian hex. */
function keyIdHex(bytes: Buffer): string {
  return Buffer.from(bytes).reverse().toString("hex").toUpperCase();
}

/**
 * Unwraps the base64 layer Tauri adds around minisign key and signature
 * files. Returns the input unchanged when it already is minisign text.
 */
function unwrapTauri(text: string): string {
  const t = text.trim();
  if (t.startsWith("untrusted comment:")) return t;
  if (/^[A-Za-z0-9+/=\s]+$/.test(t)) {
    const inner = Buffer.from(t, "base64").toString("utf8").trim();
    if (inner.startsWith("untrusted comment:")) return inner;
  }
  return t;
}

/**
 * Accepts the public key in any of the forms a project publishes it: the
 * bare base64 line, the full `minisign.pub` file, or Tauri's base64-wrapped
 * file.
 */
export function parseMinisignPublicKey(text: string): MinisignPublicKey {
  const unwrapped = unwrapTauri(text);
  const lines = unwrapped
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const line = lines.find((l) => !l.startsWith("untrusted comment:"));
  if (!line) throw new Error("minisign public key: no key line");
  const bytes = Buffer.from(line, "base64");
  if (bytes.length !== 42 || bytes.subarray(0, 2).toString("latin1") !== "Ed") {
    throw new Error("minisign public key: not an Ed25519 minisign key");
  }
  return {
    keyId: keyIdHex(bytes.subarray(2, 10)),
    key: Buffer.from(bytes.subarray(10, 42)),
  };
}

export function parseMinisignSignature(text: string): MinisignSignature {
  const lines = unwrapTauri(text)
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+$/, ""));
  const sigLine = lines[1];
  const commentLine = lines[2] ?? "";
  const globalLine = lines[3];
  if (!lines[0]?.startsWith("untrusted comment:") || !sigLine || !globalLine) {
    throw new Error("minisign signature: expected four lines");
  }
  if (!commentLine.startsWith("trusted comment: ")) {
    throw new Error("minisign signature: missing trusted comment");
  }
  const sig = Buffer.from(sigLine, "base64");
  if (sig.length !== 74) {
    throw new Error(`minisign signature: expected 74 bytes, got ${sig.length}`);
  }
  const algorithm = sig.subarray(0, 2).toString("latin1");
  if (algorithm !== "Ed" && algorithm !== "ED") {
    throw new Error(`minisign signature: unknown algorithm "${algorithm}"`);
  }
  const globalSignature = Buffer.from(globalLine, "base64");
  if (globalSignature.length !== 64) {
    throw new Error("minisign signature: global signature is not 64 bytes");
  }
  return {
    algorithm,
    keyId: keyIdHex(sig.subarray(2, 10)),
    signature: Buffer.from(sig.subarray(10, 74)),
    trustedComment: commentLine.slice("trusted comment: ".length),
    globalSignature,
  };
}

const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

function ed25519Verify(key: Buffer, message: Buffer, signature: Buffer): boolean {
  const publicKey = createPublicKey({
    key: Buffer.concat([ED25519_SPKI_PREFIX, key]),
    format: "der",
    type: "spki",
  });
  return edVerify(null, message, publicKey, signature);
}

export type MinisignInput = {
  signature: MinisignSignature;
  publicKey: MinisignPublicKey;
  /** The whole file. Required for legacy "Ed" signatures. */
  message?: Buffer;
  /** BLAKE2b-512 of the file. Required for "ED" (prehashed) signatures. */
  blake2b512?: Buffer;
};

export type MinisignResult =
  | { ok: true; keyId: string }
  | { ok: false; reason: "key-mismatch" | "bad-signature" | "no-message"; detail: string };

/**
 * The minisign verification algorithm: the key id in the signature must be
 * the pinned key's, the signature must cover the file (or its BLAKE2b-512
 * for prehashed signatures), and the global signature must cover the
 * signature plus the trusted comment.
 */
export function verifyMinisign(input: MinisignInput): MinisignResult {
  const { signature, publicKey } = input;
  if (signature.keyId !== publicKey.keyId) {
    return {
      ok: false,
      reason: "key-mismatch",
      detail: `signed by key ${signature.keyId}, but key ${publicKey.keyId} is pinned`,
    };
  }
  let message: Buffer | undefined;
  if (signature.algorithm === "ED") {
    message = input.blake2b512 ?? (input.message && blake2b512(input.message));
  } else {
    message = input.message;
  }
  if (!message) {
    return {
      ok: false,
      reason: "no-message",
      detail:
        signature.algorithm === "ED"
          ? "prehashed signature needs the file's BLAKE2b-512"
          : "legacy signature needs the whole file",
    };
  }
  if (!ed25519Verify(publicKey.key, message, signature.signature)) {
    return {
      ok: false,
      reason: "bad-signature",
      detail: "signature does not match the file",
    };
  }
  const globalMessage = Buffer.concat([
    signature.signature,
    Buffer.from(signature.trustedComment, "utf8"),
  ]);
  if (!ed25519Verify(publicKey.key, globalMessage, signature.globalSignature)) {
    return {
      ok: false,
      reason: "bad-signature",
      detail: "global signature does not cover the trusted comment",
    };
  }
  return { ok: true, keyId: publicKey.keyId };
}

export function blake2b512(data: Buffer): Buffer {
  return createHash("blake2b512").update(data).digest();
}

/* ------------------------------------------------------------------ */
/* Decision                                                            */
/* ------------------------------------------------------------------ */

/** What the verifier concludes about one build against one attestation. */
export type AttestationOutcome =
  /** The build matches what upstream published. Record it. */
  | { status: "verified"; kind: AttestationKind; keyId?: string }
  /** Upstream published nothing for this asset. Leave the build unattested and warn. */
  | { status: "missing"; reason: string }
  /** The check could not run this time (e.g. no download). Keep any prior result. */
  | { status: "skipped"; reason: string }
  /** Upstream contradicts the pinned hash or signature. Hard failure. */
  | { status: "mismatch"; reason: string }
  /** The pinned key is not the one that signed. Hard failure until a human re-pins. */
  | { status: "key-changed"; reason: string }
  /** The declared kind cannot be verified by this code. Hard failure. */
  | { status: "unsupported"; reason: string };

/** True for outcomes that must fail the refresh and leave the lockfile alone. */
export function isFatal(
  outcome: AttestationOutcome,
): outcome is Extract<
  AttestationOutcome,
  { status: "mismatch" | "key-changed" | "unsupported" }
> {
  return (
    outcome.status === "mismatch" ||
    outcome.status === "key-changed" ||
    outcome.status === "unsupported"
  );
}

export function decideSha256Sums(input: {
  assetName: string;
  /** The pinned hash, or null when none is known yet. */
  sha256: string | null;
  sums: Map<string, string>;
}): AttestationOutcome {
  const published = input.sums.get(input.assetName);
  if (!published) {
    return {
      status: "missing",
      reason: `${input.assetName} is not listed in the upstream sums file`,
    };
  }
  if (!input.sha256) {
    return {
      status: "skipped",
      reason: `${input.assetName} has no pinned SHA-256 to compare`,
    };
  }
  if (published !== input.sha256) {
    return {
      status: "mismatch",
      reason: `${input.assetName}: pinned ${input.sha256} but upstream sums say ${published}`,
    };
  }
  return { status: "verified", kind: "sha256sums" };
}

export function decideMinisign(input: {
  assetName: string;
  /** Raw signature file text, or null when the release has none for this asset. */
  signatureText: string | null;
  publicKeyText: string | undefined;
  message?: Buffer;
  blake2b512?: Buffer;
}): AttestationOutcome {
  if (!input.publicKeyText) {
    return {
      status: "unsupported",
      reason: "minisign attestation declared without a publicKey",
    };
  }
  if (input.signatureText === null) {
    return {
      status: "missing",
      reason: `${input.assetName} has no signature in the upstream release`,
    };
  }
  let publicKey: MinisignPublicKey;
  let signature: MinisignSignature;
  try {
    publicKey = parseMinisignPublicKey(input.publicKeyText);
  } catch (err) {
    return { status: "unsupported", reason: (err as Error).message };
  }
  try {
    signature = parseMinisignSignature(input.signatureText);
  } catch (err) {
    return {
      status: "mismatch",
      reason: `${input.assetName}: ${(err as Error).message}`,
    };
  }
  const result = verifyMinisign({
    signature,
    publicKey,
    message: input.message,
    blake2b512: input.blake2b512,
  });
  if (result.ok) {
    return { status: "verified", kind: "minisign", keyId: result.keyId };
  }
  switch (result.reason) {
    case "key-mismatch":
      return {
        status: "key-changed",
        reason: `${input.assetName}: ${result.detail}. Confirm the new key with the project out of band, then update project.attestation.publicKey.`,
      };
    case "no-message":
      return {
        status: "skipped",
        reason: `${input.assetName}: ${result.detail} (run with downloads enabled)`,
      };
    case "bad-signature":
      return { status: "mismatch", reason: `${input.assetName}: ${result.detail}` };
  }
}

export function decideGpg(input: { assetName: string }): AttestationOutcome {
  return {
    status: "unsupported",
    reason: `${input.assetName}: gpg attestation cannot be verified here. Node has no OpenPGP support and openpgp.js is LGPL; declare "sha256sums" or "minisign" instead, or add a verifier before declaring gpg.`,
  };
}

/**
 * The names a per-asset signature file may have. Projects use minisign's
 * own `.minisig`, Tauri's `.sig`, or GPG's `.asc`/`.sig`.
 */
export function signatureNamesFor(assetName: string): string[] {
  return [`${assetName}.minisig`, `${assetName}.sig`, `${assetName}.asc`];
}
