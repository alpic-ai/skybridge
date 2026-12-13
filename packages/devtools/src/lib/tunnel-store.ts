import { useEffect } from "react";
import { z } from "zod";
import { create } from "zustand";
import {
  controlTokenHeaders,
  getControlToken,
  withControlToken,
} from "@/lib/control-token.js";

const tunnelStateSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("idle") }),
  z.object({ status: z.literal("starting"), message: z.string() }),
  z.object({ status: z.literal("connected"), url: z.string() }),
  z.object({ status: z.literal("error"), message: z.string() }),
  // The dev server refused the control routes (DevTools not opened on
  // localhost): the tunnel controls are disabled, nothing is retried.
  z.object({ status: z.literal("unavailable") }),
]);

export type TunnelState = z.infer<typeof tunnelStateSchema>;

type TunnelStore = {
  state: TunnelState;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  connect: () => () => void;
};

const TUNNEL_PATH = "/__skybridge/tunnel";

export const useTunnelStore = create<TunnelStore>()((set, get) => ({
  state: { status: "idle" },

  async start() {
    const { status } = get().state;
    if (
      status === "starting" ||
      status === "connected" ||
      status === "unavailable"
    ) {
      return;
    }
    const token = getControlToken();
    if (!token) {
      set({ state: { status: "unavailable" } });
      return;
    }
    set({ state: { status: "starting", message: "Starting tunnel…" } });
    try {
      const res = await fetch(TUNNEL_PATH, {
        method: "POST",
        headers: controlTokenHeaders(token),
      });
      if (res.status === 403) {
        set({ state: { status: "unavailable" } });
        return;
      }
      if (!res.ok) {
        throw new Error(`Tunnel start failed (${res.status})`);
      }
    } catch (err) {
      if (get().state.status !== "connected") {
        set({
          state: {
            status: "error",
            message:
              err instanceof Error ? err.message : "Failed to start tunnel",
          },
        });
      }
    }
  },

  async stop() {
    const token = getControlToken();
    if (!token) {
      return;
    }
    try {
      await fetch(TUNNEL_PATH, {
        method: "DELETE",
        headers: controlTokenHeaders(token),
      });
    } catch {
      // ignore — SSE will reconcile state
    }
  },

  connect() {
    const token = getControlToken();
    if (!token) {
      set({ state: { status: "unavailable" } });
      return () => {};
    }
    const source = new EventSource(
      withControlToken(`${TUNNEL_PATH}/events`, token),
    );

    source.addEventListener("state", (event) => {
      if (!(event instanceof MessageEvent)) {
        return;
      }
      try {
        const parsed = tunnelStateSchema.safeParse(JSON.parse(event.data));
        if (parsed.success) {
          set({ state: parsed.data });
        }
      } catch {
        // ignore malformed frame
      }
    });

    source.addEventListener("error", () => {
      if (
        source.readyState === EventSource.CLOSED &&
        get().state.status !== "unavailable"
      ) {
        set({
          state: {
            status: "error",
            message: "Lost tunnel connection",
          },
        });
      }
    });

    return () => {
      source.close();
    };
  },
}));

export function useConnectTunnel() {
  const connect = useTunnelStore((s) => s.connect);
  useEffect(() => connect(), [connect]);
}
