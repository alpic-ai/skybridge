import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppView, type AppViewProps } from "./app-view.js";
import { ContentInsetsContext } from "./content-insets.js";

const html =
  '<html style="padding-top: 5px"><head></head><body><div id="root">view</div></body></html>';

const props: AppViewProps = {
  html,
  fill: true,
  settings: {
    host: "chatgpt",
    theme: "light",
    locale: "en-US",
    displayMode: "fullscreen",
    maxHeight: undefined,
    safeArea: { insets: { top: 0, bottom: 0, left: 0, right: 0 } },
    userAgent: {
      device: { type: "mobile" },
      capabilities: { hover: false, touch: true },
    },
  },
  callTool: vi.fn(),
  readResource: vi.fn(),
  onDisplayModeChange: vi.fn(),
};

describe("AppView content insets", () => {
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
  });

  const render = (
    insets: { top: number; bottom: number } | null,
    viewMeta?: Record<string, unknown>,
  ) =>
    act(async () =>
      root.render(
        createElement(
          ContentInsetsContext,
          { value: insets },
          createElement(AppView, { ...props, viewMeta }),
        ),
      ),
    );

  const paddingTop = () => {
    const view = document.querySelector("iframe")?.contentWindow;
    return view?.getComputedStyle(view.document.documentElement).paddingTop;
  };

  it("restores the view's own padding when the insets go away", async () => {
    await render({ top: 72, bottom: 92 });
    expect(paddingTop()).toBe("72px");

    await render(null);
    expect(paddingTop()).toBe("5px");
  });

  it("keeps the insets when a metadata change rewrites the document", async () => {
    await render({ top: 72, bottom: 92 });
    await render(
      { top: 72, bottom: 92 },
      { ui: { domain: "https://example.com" } },
    );
    expect(paddingTop()).toBe("72px");
  });
});
