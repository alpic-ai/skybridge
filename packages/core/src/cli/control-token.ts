import { randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Per-process token guarding the dev-server control routes
 * (`/__skybridge/deploy*`, `/__skybridge/tunnel*`) and the cli's loopback
 * tunnel control server. `skybridge dev` passes it to the dev server as
 * `__SKYBRIDGE_CONTROL_TOKEN`.
 */
export const CONTROL_TOKEN_HEADER = "x-skybridge-token";

export function generateControlToken(): string {
  return randomBytes(32).toString("base64url");
}

export function controlTokenMatches(
  expected: string,
  provided: string | string[] | undefined,
): boolean {
  if (typeof provided !== "string") {
    return false;
  }
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
