import { env } from "@/lib/env.js";

/**
 * Token for the dev-server control routes (`/__skybridge/deploy*`,
 * `/__skybridge/tunnel*`). The dev server injects it into index.html as
 * `<meta name="skybridge-control-token">`, only for requests made to
 * localhost. Without it (e.g. DevTools opened through the tunnel), the deploy
 * and tunnel controls are shown as unavailable.
 *
 * When developing DevTools itself with `pnpm dev`, Vite serves index.html, so
 * there is no meta tag. Pin the same token on both sides instead:
 *
 *   __SKYBRIDGE_CONTROL_TOKEN=dev-token skybridge dev   # the MCP server
 *   VITE_SKYBRIDGE_CONTROL_TOKEN=dev-token pnpm dev     # DevTools
 *
 * The VITE_ fallback is only read in Vite dev mode, never in the built app.
 */
let cachedToken: string | null | undefined;

export function getControlToken(): string | null {
  if (cachedToken === undefined) {
    const meta = document.querySelector<HTMLMetaElement>(
      'meta[name="skybridge-control-token"]',
    )?.content;
    cachedToken =
      meta ||
      (import.meta.env.DEV ? (env.VITE_SKYBRIDGE_CONTROL_TOKEN ?? null) : null);
  }
  return cachedToken;
}

export function controlTokenHeaders(token: string): Record<string, string> {
  return { "x-skybridge-token": token };
}

/** `EventSource` cannot send headers, so SSE routes accept `?token=`. */
export function withControlToken(url: string, token: string): string {
  return `${url}?token=${encodeURIComponent(token)}`;
}
