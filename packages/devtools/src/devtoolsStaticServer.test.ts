import http from "node:http";
import cors from "cors";
import express from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import { devtoolsStaticServer } from "./devtoolsStaticServer.js";

vi.mock("./alpic-sdk.js", () => ({ alpic: {} }));

// The built index.html only exists after `vite build`.
vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return {
    ...actual,
    readFile: vi.fn(async () => "<html><head><title>t</title></head></html>"),
  };
});

const TOKEN = "test-control-token";
const META = `<meta name="skybridge-control-token" content="${TOKEN}" />`;

const servers: http.Server[] = [];
afterEach(async () => {
  await Promise.all(
    servers
      .splice(0)
      .map((s) => new Promise<void>((resolve) => s.close(() => resolve()))),
  );
});

// Requests in these tests come from 127.0.0.1; `peer` pretends otherwise.
// `globalCors` mounts cors() for every path ahead of DevTools, as app code may.
async function start(
  peer?: string,
  { globalCors = false } = {},
): Promise<number> {
  const app = express();
  if (globalCors) {
    app.use(cors());
  }
  if (peer) {
    app.use((req, _res, next) => {
      Object.defineProperty(req.socket, "remoteAddress", { value: peer });
      next();
    });
  }
  app.use(await devtoolsStaticServer({ controlToken: TOKEN }));
  const server = http.createServer(app);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return (server.address() as { port: number }).port;
}

function request(
  port: number,
  path: string,
  options: { method?: string; headers?: http.OutgoingHttpHeaders } = {},
): Promise<{
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
}> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port,
        path,
        method: options.method ?? "GET",
        headers: { host: `localhost:${port}`, ...options.headers },
      },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          body += chunk;
        });
        res.on("end", () =>
          resolve({ status: res.statusCode ?? 0, headers: res.headers, body }),
        );
      },
    );
    req.on("error", reject);
    req.end();
  });
}

describe("devtoolsStaticServer", () => {
  it.each(["/", "/index.html"])(
    "injects the control token into %s for a loopback Host",
    async (path) => {
      const port = await start();
      const res = await request(port, path);
      expect(res.status).toBe(200);
      expect(res.body).toContain(META);
      expect(res.headers["cache-control"]).toBe("no-store");
    },
  );

  it.each(["/", "/index.html"])(
    "serves %s without the token for a non-loopback Host",
    async (path) => {
      const port = await start();
      for (const host of ["abc.alpic.dev", "evil.example:3000"]) {
        const res = await request(port, path, { headers: { host } });
        expect(res.status).toBe(200);
        expect(res.body).toContain("<head>");
        expect(res.body).not.toContain(TOKEN);
      }
    },
  );

  it("serves the page without the token to a non-loopback peer", async () => {
    const port = await start("192.168.1.5");
    const res = await request(port, "/");
    expect(res.status).toBe(200);
    expect(res.body).toContain("<head>");
    expect(res.body).not.toContain(TOKEN);
  });

  it.each(["https://evil.example", "null"])(
    "serves the page without the token to a request with Origin %j",
    async (origin) => {
      const port = await start();
      const res = await request(port, "/", { headers: { origin } });
      expect(res.status).toBe(200);
      expect(res.body).toContain("<head>");
      expect(res.body).not.toContain(TOKEN);
    },
  );

  it("never sends CORS headers on the page, even behind a global cors()", async () => {
    const port = await start(undefined, { globalCors: true });

    const crossOrigin = await request(port, "/", {
      headers: { origin: "https://evil.example" },
    });
    expect(crossOrigin.status).toBe(200);
    expect(crossOrigin.body).not.toContain(TOKEN);
    expect(
      Object.keys(crossOrigin.headers).filter((name) =>
        name.startsWith("access-control-allow-"),
      ),
    ).toEqual([]);

    const navigation = await request(port, "/index.html");
    expect(navigation.body).toContain(META);
    expect(navigation.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("sends no CORS headers on deploy routes or DevTools paths", async () => {
    const port = await start();
    const origin = "https://evil.example";
    const preflight = await request(port, "/__skybridge/deploy", {
      method: "OPTIONS",
      headers: { origin, "access-control-request-method": "POST" },
    });
    expect(preflight.status).toBe(403);
    expect(preflight.headers["access-control-allow-origin"]).toBeUndefined();

    const project = await request(port, "/__skybridge/devtools/project", {
      headers: { origin },
    });
    expect(project.status).toBe(200);
    expect(project.headers["access-control-allow-origin"]).toBeUndefined();
  });
});
