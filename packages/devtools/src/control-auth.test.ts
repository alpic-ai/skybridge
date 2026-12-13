import http from "node:http";
import express from "express";
import { afterEach, describe, expect, it } from "vitest";
import { createControlGuard, isLocalRequest } from "./control-auth.js";

const TOKEN = "test-control-token";

const LOOPBACK_PEER = { remoteAddress: "127.0.0.1" };

describe("isLocalRequest", () => {
  it.each([
    "localhost",
    "localhost:3000",
    "127.0.0.1",
    "127.0.0.1:5173",
    "[::1]",
    "[::1]:3000",
    "LOCALHOST:3000",
  ])("accepts Host %j", (host) => {
    expect(isLocalRequest({ headers: { host }, socket: LOOPBACK_PEER })).toBe(
      true,
    );
  });

  it.each([
    "evil.com@localhost",
    "localhost@evil.com",
    "localhost.evil.com",
    "localhost.",
    "127.0.0.1.nip.io",
    "abc.alpic.dev",
    "evil.example",
    "evil.example:3000",
    "localhost:3000/path",
    "localhost:abc",
    "localhost:3000:3000",
    " localhost",
    "[::1]x",
    "[::2]:3000",
    "",
  ])("rejects Host %j", (host) => {
    expect(isLocalRequest({ headers: { host }, socket: LOOPBACK_PEER })).toBe(
      false,
    );
  });

  it("rejects a missing Host", () => {
    expect(isLocalRequest({ headers: {}, socket: LOOPBACK_PEER })).toBe(false);
  });

  it.each(["127.0.0.1", "127.8.9.10", "::1", "::ffff:127.0.0.1"])(
    "accepts loopback peer %j",
    (remoteAddress) => {
      expect(
        isLocalRequest({
          headers: { host: "localhost:3000" },
          socket: { remoteAddress },
        }),
      ).toBe(true);
    },
  );

  it.each([
    "192.168.1.5",
    "::ffff:192.168.1.5",
    "172.17.0.1",
    "10.0.0.2",
    "fe80::1",
    "::",
    "",
    undefined,
  ])("rejects peer %j even with a loopback Host", (remoteAddress) => {
    expect(
      isLocalRequest({
        headers: { host: "localhost:3000" },
        socket: { remoteAddress },
      }),
    ).toBe(false);
  });
});

type Reply = {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
};

const servers: http.Server[] = [];
afterEach(async () => {
  await Promise.all(
    servers
      .splice(0)
      .map((s) => new Promise<void>((resolve) => s.close(() => resolve()))),
  );
});

// Requests in these tests come from 127.0.0.1; `peer` pretends otherwise.
async function startGuarded(peer?: string): Promise<number> {
  const app = express();
  if (peer) {
    app.use((req, _res, next) => {
      Object.defineProperty(req.socket, "remoteAddress", { value: peer });
      next();
    });
  }
  app.use("/__skybridge/deploy", createControlGuard(TOKEN));
  app.all("/__skybridge/deploy{/*rest}", (_req, res) => {
    res.json({ handled: true });
  });
  const server = http.createServer(app);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return (server.address() as { port: number }).port;
}

// http.request rather than fetch, so the Host header can be set freely.
function request(
  port: number,
  path: string,
  options: { method?: string; headers?: http.OutgoingHttpHeaders } = {},
): Promise<Reply> {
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

describe("createControlGuard", () => {
  it("rejects a request without a token", async () => {
    const port = await startGuarded();
    const res = await request(port, "/__skybridge/deploy", { method: "POST" });
    expect(res.status).toBe(403);
    expect(JSON.parse(res.body)).toEqual({ message: expect.any(String) });
  });

  it("rejects a wrong token, including one of a different length", async () => {
    const port = await startGuarded();
    for (const token of ["x".repeat(TOKEN.length), "short", `${TOKEN}x`]) {
      const res = await request(port, "/__skybridge/deploy", {
        method: "POST",
        headers: { "x-skybridge-token": token },
      });
      expect(res.status).toBe(403);
    }
  });

  it("lets a local request with the right token through", async () => {
    const port = await startGuarded();
    const res = await request(port, "/__skybridge/deploy", {
      method: "POST",
      headers: { "x-skybridge-token": TOKEN },
    });
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ handled: true });
  });

  it("rejects the right token with a non-loopback Host", async () => {
    const port = await startGuarded();
    const res = await request(port, "/__skybridge/deploy/status", {
      headers: { host: "abc.alpic.dev", "x-skybridge-token": TOKEN },
    });
    expect(res.status).toBe(403);
  });

  it("rejects the right token and a loopback Host from a non-loopback peer", async () => {
    const port = await startGuarded("192.168.1.5");
    const res = await request(port, "/__skybridge/deploy", {
      method: "POST",
      headers: { "x-skybridge-token": TOKEN },
    });
    expect(res.status).toBe(403);
  });

  it("accepts ?token= on the SSE route only", async () => {
    const port = await startGuarded();
    const query = `?token=${encodeURIComponent(TOKEN)}`;
    expect(
      (await request(port, `/__skybridge/deploy/events${query}`)).status,
    ).toBe(200);
    expect(
      (await request(port, `/__skybridge/deploy${query}`, { method: "POST" }))
        .status,
    ).toBe(403);
    expect(
      (await request(port, `/__skybridge/deploy/status${query}`)).status,
    ).toBe(403);
    expect(
      (
        await request(port, `/__skybridge/deploy/events${query}`, {
          method: "POST",
        })
      ).status,
    ).toBe(403);
  });
});
