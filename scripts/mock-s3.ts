/**
 * A tiny in-memory S3-compatible server: enough of the path-style API
 * (PUT, HEAD, GET, DELETE on /<bucket>/<key>) for the mirror script and its
 * tests to run without a real bucket. Signatures are not checked.
 *
 * Standalone:
 *
 *   npx tsx scripts/mock-s3.ts            # listens on 127.0.0.1:9000
 *   MIRROR_ENDPOINT=http://127.0.0.1:9000 MIRROR_BUCKET=recompiled \
 *   MIRROR_ACCESS_KEY_ID=x MIRROR_SECRET_ACCESS_KEY=x \
 *   MIRROR_PUBLIC_URL=http://127.0.0.1:9000/recompiled \
 *   npm run mirror-releases -- --only ship --dry-run
 */
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

export type MockObject = { body: Buffer; etag: string };

export type MockS3 = {
  server: Server;
  /** http://127.0.0.1:<port> */
  endpoint: string;
  objects: Map<string, MockObject>;
  /** Observed method and key, in order; tests use it to prove idempotence. */
  requests: { method: string; key: string }[];
  close(): Promise<void>;
};

export type MockS3Options = {
  port?: number;
  /** Lets a test corrupt what gets stored, to exercise the read-back check. */
  transformOnPut?: (key: string, body: Buffer) => Buffer;
};

export function startMockS3(opts: MockS3Options = {}): Promise<MockS3> {
  const objects = new Map<string, MockObject>();
  const requests: MockS3["requests"] = [];

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    // Path-style: /<bucket>/<key...>. The bucket name is not checked.
    const key = decodeURIComponent(url.pathname.split("/").slice(2).join("/"));
    const method = req.method ?? "GET";
    requests.push({ method, key });

    if (!key) {
      res.writeHead(400).end();
      return;
    }

    if (method === "PUT") {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        let body: Buffer = Buffer.concat(chunks);
        if (opts.transformOnPut) body = opts.transformOnPut(key, body);
        const etag = `"${createHash("md5").update(body).digest("hex")}"`;
        objects.set(key, { body, etag });
        res.writeHead(200, { ETag: etag }).end();
      });
      return;
    }

    const obj = objects.get(key);
    if (method === "DELETE") {
      objects.delete(key);
      res.writeHead(204).end();
      return;
    }
    if (!obj) {
      res.writeHead(404, { "Content-Type": "application/xml" });
      res.end(
        method === "HEAD"
          ? undefined
          : "<Error><Code>NoSuchKey</Code><Message>not found</Message></Error>",
      );
      return;
    }
    res.writeHead(200, {
      "Content-Length": obj.body.length,
      "Content-Type": "application/octet-stream",
      ETag: obj.etag,
      "Last-Modified": new Date().toUTCString(),
    });
    res.end(method === "HEAD" ? undefined : obj.body);
  });

  return new Promise((resolve) => {
    server.listen(opts.port ?? 0, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      resolve({
        server,
        endpoint: `http://127.0.0.1:${port}`,
        objects,
        requests,
        close: () =>
          new Promise((r) => {
            server.closeAllConnections();
            server.close(() => r());
          }),
      });
    });
  });
}

// Run directly: keep a server up for a local mirror run.
if (process.argv[1] && /mock-s3\.(ts|js)$/.test(process.argv[1])) {
  const port = Number(process.env.PORT ?? 9000);
  startMockS3({ port }).then((s) => {
    console.log(`mock S3 listening on ${s.endpoint} (objects kept in memory)`);
  });
}
