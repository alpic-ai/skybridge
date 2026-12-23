import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DisplayMode } from "../host.js";
import { ChatgptShell } from "./chatgpt-shell.js";
import { ClaudeShell } from "./claude-shell.js";
import type { Device } from "./types.js";

describe.each([
  ["ChatgptShell", ChatgptShell],
  ["ClaudeShell", ClaudeShell],
])("%s", (_name, Shell) => {
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
    const container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
  });

  const render = (device: Device, displayMode: DisplayMode) =>
    act(async () =>
      root.render(
        createElement(
          Shell,
          {
            theme: "light",
            device,
            displayMode,
            onDisplayModeChange: vi.fn(),
            before: "Question",
            after: "Answer",
          },
          createElement("iframe"),
        ),
      ),
    );

  it.each<Device>(["mobile", "desktop"])(
    "keeps the view and messages mounted across display modes on %s",
    async (device) => {
      await render(device, "inline");
      const view = document.querySelector("iframe");
      expect(view).not.toBeNull();

      for (const mode of ["fullscreen", "inline"] as const) {
        await render(device, mode);
        expect(document.querySelector("iframe")).toBe(view);
        expect(document.body.textContent).toMatch(/Question.*Answer/s);
      }
    },
  );
});
