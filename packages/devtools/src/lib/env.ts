import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

export const env = createEnv({
  clientPrefix: "VITE_",
  client: {
    VITE_MCP_SERVER_URL: z.string().default(`${window.location.origin}/mcp`),
    // Dev-only fallback for the control-route token, see control-token.ts.
    VITE_SKYBRIDGE_CONTROL_TOKEN: z.string().optional(),
  },
  runtimeEnv: import.meta.env,
  emptyStringAsUndefined: true,
});
