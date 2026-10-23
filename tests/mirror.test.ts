import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import type { Build, Lock } from "../catalog/schema";
import {
  fetchToFile,
  mirrorBuild,
  mirrorKey,
  mirrorLock,
  mirrorUrlFor,
  type Fetcher,
  type MirrorDeps,
  type ObjectStore,
} from "../scripts/mirror";
import { s3Client, s3Store } from "../scripts/mirror-releases";
import { startMockS3, type MockS3 } from "../scripts/mock-s3";

const sha256 = (b: Buffer) => createHash("sha256").update(b).digest("hex");

/** A fake upstream: serves whatever bytes a test registers per URL. */
function startUpstream(files: Map<string, Buffer>): Promise<{
  base: string;
  close(): Promise<void>;
  hits: string[];
}> {
  const hits: string[] = [];
  const server: Server = createServer((req, res) => {
    const body = files.get(req.url ?? "");
    hits.push(req.url ?? "");
    if (!body) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "Content-Length": body.length }).end(body);
  });
  return new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      resolve({
        base: `http://127.0.0.1:${port}`,
        hits,
        close: () => new Promise((r) => server.close(() => r())),
      });
    }),
  );
}

function makeBuild(base: string, name: string, bytes: Buffer): Build {
  return {
    platform: "windows",
    assetName: name,
    url: `${base}/${name}`,
    size: bytes.length,
    sha256: sha256(bytes),
    hashSource: "downloaded",
  };
}

describe("mirror keys and URLs", () => {
  it("keys objects by kind, slug, tag and asset", () => {
    assert.equal(
      mirrorKey("game", "ship-of-harkinian", "9.3.1", "soh-win.zip"),
      "games/ship-of-harkinian/9.3.1/soh-win.zip",
    );
  });

  it("builds a public URL with each segment encoded", () => {
    assert.equal(
      mirrorUrlFor("https://mirror.example/", "games/x/v1.0/My App (x64).zip"),
      "https://mirror.example/games/x/v1.0/My%20App%20(x64).zip",
    );
  });
});

describe("mirrorBuild against the SDK and a mock bucket", () => {
  let mock: MockS3;
  let upstream: Awaited<ReturnType<typeof startUpstream>>;
  let tmpDir: string;
  const files = new Map<string, Buffer>();
  const good = randomBytes(64 * 1024 + 17);
  const bad = randomBytes(1024);
  let deps: MirrorDeps;

  before(async () => {
    mock = await startMockS3();
    files.set("/good.zip", good);
    files.set("/tampered.zip", bad);
    upstream = await startUpstream(files);
    tmpDir = await mkdtemp(path.join(tmpdir(), "mirror-test-"));
    const client = s3Client({
      endpoint: mock.endpoint,
      bucket: "recompiled",
      accessKeyId: "test",
      secretAccessKey: "test",
      publicUrl: "https://mirror.example",
      region: "auto",
    });
    deps = {
      store: s3Store(client, "recompiled"),
      fetchToFile,
      publicBase: "https://mirror.example",
      tmpDir,
    };
  });

  after(async () => {
    await mock.close();
    await upstream.close();
    await rm(tmpDir, { recursive: true, force: true });
  });

  it("uploads a verified build, reads it back, and records the URL", async () => {
    const build = makeBuild(upstream.base, "good.zip", good);
    const outcome = await mirrorBuild("game", "demo", "v1", build, deps);
    assert.deepEqual(outcome, {
      status: "uploaded",
      mirrorUrl: "https://mirror.example/games/demo/v1/good.zip",
    });
    const stored = mock.objects.get("games/demo/v1/good.zip");
    assert.ok(stored);
    assert.equal(sha256(stored.body), build.sha256);
    assert.deepEqual(
      mock.requests.map((r) => r.method),
      ["HEAD", "PUT", "GET"],
    );
  });

  it("is idempotent: a second run only HEADs and does not re-download", async () => {
    mock.requests.length = 0;
    upstream.hits.length = 0;
    const build = makeBuild(upstream.base, "good.zip", good);
    const outcome = await mirrorBuild("game", "demo", "v1", build, deps);
    assert.deepEqual(outcome, {
      status: "present",
      mirrorUrl: "https://mirror.example/games/demo/v1/good.zip",
    });
    assert.deepEqual(
      mock.requests.map((r) => r.method),
      ["HEAD"],
    );
    assert.deepEqual(upstream.hits, []);
  });

  it("re-uploads when the object is present with the wrong size", async () => {
    mock.objects.set("games/demo/v1/good.zip", {
      body: Buffer.from("stale"),
      etag: '"x"',
    });
    mock.requests.length = 0;
    const build = makeBuild(upstream.base, "good.zip", good);
    const outcome = await mirrorBuild("game", "demo", "v1", build, deps);
    assert.equal(outcome.status, "uploaded");
    assert.equal(
      sha256(mock.objects.get("games/demo/v1/good.zip")!.body),
      build.sha256,
    );
  });

  it("never uploads upstream bytes that do not match the pin", async () => {
    const build = makeBuild(upstream.base, "tampered.zip", bad);
    build.sha256 = sha256(Buffer.from("what we pinned"));
    const outcome = await mirrorBuild("game", "demo", "v1", build, deps);
    assert.equal(outcome.status, "failed");
    assert.match(
      outcome.status === "failed" ? outcome.reason : "",
      /not the pinned/,
    );
    assert.equal(mock.objects.has("games/demo/v1/tampered.zip"), false);
  });

  it("skips a build with no pinned hash", async () => {
    const build = { ...makeBuild(upstream.base, "good.zip", good), sha256: null };
    assert.deepEqual(await mirrorBuild("game", "demo", "v2", build, deps), {
      status: "unverified",
    });
    assert.equal(mock.objects.has("games/demo/v2/good.zip"), false);
  });

  it("reports without uploading in a dry run", async () => {
    const build = makeBuild(upstream.base, "good.zip", good);
    const outcome = await mirrorBuild("game", "demo", "v3", build, {
      ...deps,
      dryRun: true,
    });
    assert.equal(outcome.status, "dry-run");
    assert.equal(mock.objects.has("games/demo/v3/good.zip"), false);
  });

  it("removes and fails an object the bucket stored differently", async () => {
    const corrupting = await startMockS3({
      transformOnPut: (_key, body) => Buffer.concat([body, Buffer.from("!")]),
    });
    try {
      const client = s3Client({
        endpoint: corrupting.endpoint,
        bucket: "recompiled",
        accessKeyId: "test",
        secretAccessKey: "test",
        publicUrl: "https://mirror.example",
        region: "auto",
      });
      const build = makeBuild(upstream.base, "good.zip", good);
      const outcome = await mirrorBuild("game", "demo", "v1", build, {
        ...deps,
        store: s3Store(client, "recompiled"),
      });
      assert.equal(outcome.status, "failed");
      assert.match(
        outcome.status === "failed" ? outcome.reason : "",
        /object removed/,
      );
      assert.equal(corrupting.objects.has("games/demo/v1/good.zip"), false);
    } finally {
      await corrupting.close();
    }
  });
});

describe("mirrorLock", () => {
  /** An in-memory store and fetcher, to test the lock update on its own. */
  function memory(initial: Record<string, number> = {}) {
    const objects = new Map<string, Buffer>();
    for (const [k, n] of Object.entries(initial)) objects.set(k, randomBytes(n));
    const store: ObjectStore = {
      head: async (key) => {
        const o = objects.get(key);
        return o ? { size: o.length } : null;
      },
      put: async (key, filePath) => {
        objects.set(key, await readFile(filePath));
      },
      get: async (key) =>
        (async function* () {
          yield objects.get(key)!;
        })(),
      delete: async (key) => {
        objects.delete(key);
      },
    };
    return { objects, store };
  }

  const bytes = randomBytes(2048);
  const fetcher: Fetcher = async (_url, dest) => {
    await writeFile(dest, bytes);
    return sha256(bytes);
  };

  function lockWith(builds: Partial<Build>[]): Lock {
    return {
      kind: "emulator",
      history: [],
      slug: "demo",
      repo: "x/y",
      repoUrl: "https://github.com/x/y",
      license: null,
      stars: 0,
      checkedAt: "2026-01-01T00:00:00.000Z",
      release: {
        tag: "v1",
        name: null,
        publishedAt: null,
        url: "https://github.com/x/y/releases/tag/v1",
        prerelease: false,
      },
      builds: builds.map((b) => ({
        platform: "linux",
        assetName: "a.AppImage",
        url: "https://example/a.AppImage",
        size: bytes.length,
        sha256: sha256(bytes),
        hashSource: "downloaded",
        ...b,
      })),
    };
  }

  it("sets mirror URLs for uploaded and present builds and clears unverified ones", async () => {
    const tmpDir = await mkdtemp(path.join(tmpdir(), "mirror-lock-"));
    try {
      const { store } = memory({ "emulators/demo/v1/present.zip": bytes.length });
      const lock = lockWith([
        { assetName: "new.zip" },
        { assetName: "present.zip" },
        { assetName: "nohash.zip", sha256: null, mirrorUrl: "https://stale/x" },
      ]);
      const result = await mirrorLock(lock, {
        store,
        fetchToFile: fetcher,
        publicBase: "https://m",
        tmpDir,
      });
      assert.equal(result.changed, true);
      assert.deepEqual(
        result.lock.builds.map((b) => b.mirrorUrl),
        ["https://m/emulators/demo/v1/new.zip", "https://m/emulators/demo/v1/present.zip", undefined],
      );
      assert.deepEqual(
        result.outcomes.map((o) => o.outcome.status),
        ["uploaded", "present", "unverified"],
      );

      // Running again over the updated lock changes nothing.
      const again = await mirrorLock(result.lock, {
        store,
        fetchToFile: fetcher,
        publicBase: "https://m",
        tmpDir,
      });
      assert.equal(again.changed, false);
      assert.deepEqual(
        again.outcomes.map((o) => o.outcome.status),
        ["present", "present", "unverified"],
      );
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("never mirrors a build the scan flagged, and drops its old mirror URL", async () => {
    const tmpDir = await mkdtemp(path.join(tmpdir(), "mirror-lock-"));
    try {
      const { store, objects } = memory();
      const lock = lockWith([
        {
          mirrorUrl: "https://m/emulators/demo/v1/a.AppImage",
          scan: {
            provider: "virustotal",
            analysisId: null,
            verdict: "malicious",
            detections: 3,
            engines: 70,
            scannedAt: "2026-01-02T00:00:00.000Z",
            reportUrl: "https://www.virustotal.com/gui/file/x",
          },
        },
      ]);
      const result = await mirrorLock(lock, {
        store,
        fetchToFile: fetcher,
        publicBase: "https://m",
        tmpDir,
      });
      assert.equal(result.outcomes[0].outcome.status, "withheld");
      assert.equal(result.changed, true);
      assert.equal(result.lock.builds[0].mirrorUrl, undefined);
      assert.equal(objects.size, 0);
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("keeps an existing mirror URL when a build fails this run", async () => {
    const tmpDir = await mkdtemp(path.join(tmpdir(), "mirror-lock-"));
    try {
      const { store } = memory();
      const failing: Fetcher = async () => {
        throw new Error("upstream down");
      };
      const lock = lockWith([{ mirrorUrl: "https://m/emulators/demo/v1/a.AppImage" }]);
      const result = await mirrorLock(lock, {
        store,
        fetchToFile: failing,
        publicBase: "https://m",
        tmpDir,
      });
      assert.equal(result.changed, false);
      assert.equal(result.outcomes[0].outcome.status, "failed");
      assert.equal(result.lock.builds[0].mirrorUrl, "https://m/emulators/demo/v1/a.AppImage");
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });
});
