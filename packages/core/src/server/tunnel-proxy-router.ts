import express, { type RequestHandler, type Router } from "express";
import { CONTROL_TOKEN_HEADER } from "../cli/control-token.js";

/**
 * Builds an Express router that forwards `/__skybridge/tunnel` (POST/DELETE)
 * and `/__skybridge/tunnel/events` (GET, SSE) to the cli's loopback control
 * server. The `/__skybridge/` prefix avoids colliding with user-defined routes.
 *
 * Every request first goes through `guard` (local Host + control token), and
 * the token is forwarded to the control server, which checks it too. Mount
 * this router before any CORS middleware.
 */
export function createTunnelProxyRouter(
  controlPort: number,
  { token, guard }: { token: string; guard: RequestHandler },
): Router {
  const router = express.Router();
  const upstream = `http://127.0.0.1:${controlPort}/__skybridge/tunnel`;
  const upstreamHeaders = { [CONTROL_TOKEN_HEADER]: token };

  router.use("/__skybridge/tunnel", guard);

  const forwardJson = async (
    method: "POST" | "DELETE",
    res: express.Response,
  ): Promise<void> => {
    try {
      const upstreamRes = await fetch(upstream, {
        method,
        headers: upstreamHeaders,
      });
      const body = await upstreamRes.text();
      res
        .status(upstreamRes.status)
        .type(upstreamRes.headers.get("content-type") ?? "application/json")
        .send(body);
    } catch (err) {
      res.status(502).json({
        status: "error",
        message:
          err instanceof Error ? err.message : "Tunnel control unavailable",
      });
    }
  };

  router.post("/__skybridge/tunnel", (_req, res) => {
    void forwardJson("POST", res);
  });

  router.delete("/__skybridge/tunnel", (_req, res) => {
    void forwardJson("DELETE", res);
  });

  router.get("/__skybridge/tunnel/events", async (req, res) => {
    // Abort the upstream fetch when the client disconnects (or when the dev
    // server shuts down and destroys the response).
    const controller = new AbortController();
    const onClose = () => controller.abort();
    req.on("close", onClose);

    let upstreamRes: Response;
    try {
      upstreamRes = await fetch(`${upstream}/events`, {
        signal: controller.signal,
        headers: upstreamHeaders,
      });
    } catch (err) {
      req.off("close", onClose);
      if (!res.headersSent) {
        res.status(502).json({
          status: "error",
          message:
            err instanceof Error ? err.message : "Tunnel control unavailable",
        });
      }
      return;
    }

    const upstreamBody = upstreamRes.body;
    if (!upstreamRes.ok || !upstreamBody) {
      req.off("close", onClose);
      res.status(upstreamRes.status).end();
      return;
    }

    res.setHeader(
      "Content-Type",
      upstreamRes.headers.get("content-type") ?? "text/event-stream",
    );
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    const reader = upstreamBody.getReader();
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) {
          break;
        }
        if (!res.write(value)) {
          // Race "drain" against "close": Node does not emit "drain" on a
          // destroyed socket, so without the close listener this hangs
          // forever when the client disconnects under backpressure, leaking
          // the upstream fetch and TunnelManager listeners.
          await new Promise<void>((resolve) => {
            const onDrain = () => {
              res.off("close", onClose);
              resolve();
            };
            const onClose = () => {
              res.off("drain", onDrain);
              resolve();
            };
            res.once("drain", onDrain);
            res.once("close", onClose);
          });
        }
      }
    } catch {
      // upstream aborted (typically because the client disconnected) —
      // fall through to end()
    } finally {
      req.off("close", onClose);
      // Release the reader so the upstream stream's lifecycle isn't held by
      // a lingering lock on the clean-done path.
      try {
        await reader.cancel();
      } catch {
        // ignore — the reader may already be closed
      }
      res.end();
    }
  });

  return router;
}
