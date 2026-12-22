import type { AppsSdkContext } from "skybridge/web";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createHost, type Host, type HostSettings } from "./host.js";

const settings: HostSettings = {
  host: null,
  theme: "light",
  locale: "en-US",
  displayMode: "inline",
  maxHeight: undefined,
  safeArea: { insets: { top: 0, bottom: 0, left: 0, right: 0 } },
  userAgent: {
    device: { type: "desktop" },
    capabilities: { hover: true, touch: false },
  },
};

const createIframe = () => {
  const iframe = document.createElement("iframe");
  document.body.appendChild(iframe);
  return iframe;
};

describe("createHost", () => {
  let host: Host | undefined;

  afterEach(() => {
    host?.dispose();
    document.body.innerHTML = "";
  });

  it("returns to inline and resets openai.view when requestClose is called from modal mode", async () => {
    const iframe = createIframe();
    const onDisplayModeChange = vi.fn();
    const onOpenaiChange = vi.fn();
    host = createHost(iframe, {
      settings,
      getToolData: () => ({}),
      callTool: vi.fn(),
      readResource: vi.fn(),
      onDisplayModeChange,
      onOpenaiChange,
    });
    const openai = (iframe.contentWindow as Window & { openai: AppsSdkContext })
      .openai as AppsSdkContext & {
      requestClose: () => Promise<void>;
      requestModal: (args: { params?: unknown }) => Promise<void>;
    };

    await openai.requestModal({ params: { id: 1 } });
    expect(openai.view).toEqual({ mode: "modal", params: { id: 1 } });
    expect(onDisplayModeChange).toHaveBeenLastCalledWith("modal");

    await openai.requestClose();

    expect(onDisplayModeChange).toHaveBeenLastCalledWith("inline");
    expect(openai.view).toEqual({ mode: "inline" });
    expect(onOpenaiChange).toHaveBeenCalledWith("view", { mode: "inline" });
  });

  it("pushes only changed settings to the view and window.openai", () => {
    const iframe = createIframe();
    const postMessage = vi.spyOn(iframe.contentWindow as Window, "postMessage");
    host = createHost(iframe, {
      settings,
      getToolData: () => ({}),
      callTool: vi.fn(),
      readResource: vi.fn(),
      onDisplayModeChange: vi.fn(),
    });

    host.update({
      ...settings,
      safeArea: structuredClone(settings.safeArea),
    });
    expect(postMessage).not.toHaveBeenCalled();

    host.update({ ...settings, theme: "dark" });
    expect(postMessage).toHaveBeenCalledWith(
      {
        jsonrpc: "2.0",
        method: "ui/notifications/host-context-changed",
        params: { theme: "dark" },
      },
      "*",
    );
    const openai = (iframe.contentWindow as Window & { openai: AppsSdkContext })
      .openai;
    expect(openai.theme).toBe("dark");
  });

  it("syncs changed tool data into window.openai and the MCP Apps view", () => {
    const iframe = createIframe();
    const postMessage = vi.spyOn(iframe.contentWindow as Window, "postMessage");
    host = createHost(iframe, {
      settings,
      getToolData: () => ({ toolInput: { q: "a" }, toolOutput: { n: 1 } }),
      callTool: vi.fn(),
      readResource: vi.fn(),
      onDisplayModeChange: vi.fn(),
    });
    const openai = (iframe.contentWindow as Window & { openai: AppsSdkContext })
      .openai;

    host.setToolData({ toolInput: { q: "a" }, toolOutput: { n: 1 } });
    expect(postMessage).not.toHaveBeenCalled();

    host.setToolData({ toolInput: { q: "b" }, toolOutput: { n: 2 } });
    expect(openai.toolInput).toEqual({ q: "b" });
    expect(openai.toolOutput).toEqual({ n: 2 });
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ method: "ui/notifications/tool-input" }),
      "*",
    );
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ method: "ui/notifications/tool-result" }),
      "*",
    );
  });

  it.each([
    { device: "desktop", initial: "inline", changes: [["fullscreen"]] },
    { device: "mobile", initial: "inline", changes: [] },
    { device: "mobile", initial: "fullscreen", changes: [] },
  ] as const)(
    "opens a view that prefers fullscreen on its own only on desktop ($device, $initial)",
    ({ device, initial, changes }) => {
      const iframe = createIframe();
      const onDisplayModeChange = vi.fn();
      host = createHost(iframe, {
        settings: {
          ...settings,
          host: "chatgpt",
          displayMode: initial,
          userAgent: { ...settings.userAgent, device: { type: device } },
        },
        viewUi: { preferredDisplayMode: "fullscreen" },
        getToolData: () => ({}),
        callTool: vi.fn(),
        readResource: vi.fn(),
        onDisplayModeChange,
      });

      window.dispatchEvent(
        new MessageEvent("message", {
          source: iframe.contentWindow,
          data: { jsonrpc: "2.0", id: 1, method: "ui/initialize" },
        }),
      );

      expect(onDisplayModeChange.mock.calls).toEqual(changes);
    },
  );
});
