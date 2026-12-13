import { timingSafeEqual } from "node:crypto";
import type { IncomingHttpHeaders } from "node:http";
import { BlockList, isIPv6 } from "node:net";
import type { RequestHandler } from "express";

export const CONTROL_TOKEN_HEADER = "x-skybridge-token";

const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);

// `host[:port]` and nothing else: no userinfo, path, spaces or extra colons.
const HOST_HEADER_PATTERN = /^(\[::1\]|[a-z0-9.-]+)(?::\d{1,5})?$/i;

// IPv4 rules also match IPv4-mapped IPv6 peers (`::ffff:127.0.0.1`), which is
// what a dual-stack server sees for an IPv4 client.
const LOOPBACK = new BlockList();
LOOPBACK.addSubnet("127.0.0.0", 8, "ipv4");
LOOPBACK.addAddress("::1", "ipv6");

/**
 * Whether the request came from this machine and was addressed to its
 * loopback interface. The socket peer must be a loopback address: the dev
 * server listens on all interfaces, and a client on the network can send any
 * Host header. The Host header must name a loopback host: a browser always
 * sends the hostname it resolved, so a DNS-rebound page or a public tunnel URL
 * (whose relay connects from loopback) does not pass. Kept as a single
 * function so the signals can change without touching its callers.
 */
export function isLocalRequest(req: {
  headers: IncomingHttpHeaders;
  socket: { remoteAddress?: string | undefined };
}): boolean {
  const peer = req.socket.remoteAddress;
  const host = req.headers.host;
  if (!peer || typeof host !== "string") {
    return false;
  }
  const hostname = HOST_HEADER_PATTERN.exec(host)?.[1]?.toLowerCase();
  return (
    hostname !== undefined &&
    LOCAL_HOSTNAMES.has(hostname) &&
    LOOPBACK.check(peer, isIPv6(peer) ? "ipv6" : "ipv4")
  );
}

function tokenMatches(expected: string, provided: unknown): boolean {
  if (typeof provided !== "string") {
    return false;
  }
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Express middleware guarding the dev-server control routes
 * (`/__skybridge/deploy*`, `/__skybridge/tunnel*`). Mount it on the route
 * prefix, ahead of the routes and of any CORS middleware. It rejects with 403
 * unless the request is local and carries the per-process token in the
 * `x-skybridge-token` header. `GET .../events` (SSE) may pass it as `?token=`
 * instead, because `EventSource` cannot set headers.
 *
 * @internal Used by `skybridge` to guard the tunnel routes; not a public API.
 */
export function createControlGuard(token: string): RequestHandler {
  return (req, res, next) => {
    const isSse = req.method === "GET" && req.path === "/events";
    const provided =
      req.get(CONTROL_TOKEN_HEADER) ?? (isSse ? req.query.token : undefined);
    if (!isLocalRequest(req) || !tokenMatches(token, provided)) {
      res.status(403).json({
        message: "Dev-server control routes are available on localhost only.",
      });
      return;
    }
    next();
  };
}
