import {
  act,
  cleanup,
  render,
  renderHook,
  waitFor,
} from "@testing-library/react";
import { createElement, StrictMode } from "react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from "vitest";
import { HostAdaptor } from "../bridges/adaptor.js";
import { McpAppBridge } from "../bridges/mcp-app/index.js";
import { DataLLM, VIEW_CONTEXT_KEY } from "../data-llm.js";
import {
  fireToolResultNotification,
  getMcpAppHostPostMessageMock,
  MockResizeObserver,
} from "./test/utils.js";
import { useViewState } from "./use-view-state.js";

describe("useViewState", () => {
  let OpenaiMock: { widgetState: unknown; setWidgetState: Mock };

  beforeEach(() => {
    OpenaiMock = {
      widgetState: null,
      setWidgetState: vi.fn().mockResolvedValue(undefined),
    };
    vi.stubGlobal("openai", OpenaiMock);
    vi.stubGlobal("skybridge", {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetAllMocks();
    HostAdaptor.resetInstance();
    McpAppBridge.resetInstance();
  });

  const defaultState = { count: 0, name: "test" };
  const windowState = { count: 5, name: "window" };

  it("should initialize with default state when window.openai.widgetState is null", () => {
    OpenaiMock.widgetState = null;
    const { result } = renderHook(() => useViewState(defaultState));

    expect(result.current[0]).toEqual(defaultState);
  });

  it("should initialize with window.openai.widgetState when available", () => {
    OpenaiMock.widgetState = { modelContent: windowState };
    const { result } = renderHook(() => useViewState(defaultState));

    expect(result.current[0]).toEqual(windowState);
  });

  it("should initialize with default state when window.openai.widgetState only holds the DataLLM narration", () => {
    OpenaiMock.widgetState = {
      modelContent: { [VIEW_CONTEXT_KEY]: "- Cart" },
    };
    const { result } = renderHook(() => useViewState(defaultState));

    expect(result.current[0]).toEqual(defaultState);
  });

  it("should call window.openai.setWidgetState when setViewState is called with a new state", async () => {
    const { result } = renderHook(() => useViewState(defaultState));
    const newState = { count: 10, name: "updated" };

    act(() => {
      result.current[1](newState);
    });

    expect(OpenaiMock.setWidgetState).toHaveBeenCalledWith({
      modelContent: newState,
      privateContent: {},
    });
    expect(result.current[0]).toEqual(newState);
  });

  it("should call window.openai.setWidgetState when setViewState is called with a function updater", async () => {
    const { result } = renderHook(() => useViewState(defaultState));

    act(() => {
      result.current[1]((prev) => ({ ...prev, count: prev.count + 1 }));
    });

    expect(OpenaiMock.setWidgetState).toHaveBeenCalledWith({
      modelContent: { count: 1, name: "test" },
      privateContent: {},
    });
    expect(result.current[0]).toEqual({ count: 1, name: "test" });
  });

  it("should call window.openai.setWidgetState once per update under StrictMode", () => {
    const { result } = renderHook(() => useViewState(defaultState), {
      wrapper: StrictMode,
    });

    act(() => {
      result.current[1]({ count: 10, name: "updated" });
    });

    expect(OpenaiMock.setWidgetState).toHaveBeenCalledTimes(1);
  });

  it("should not persist anything on mount", () => {
    renderHook(() => useViewState(defaultState), { wrapper: StrictMode });

    expect(OpenaiMock.setWidgetState).not.toHaveBeenCalled();
  });

  it("should persist state when setViewState and unmount happen in the same tick", () => {
    const { result, unmount } = renderHook(() => useViewState(defaultState));

    act(() => {
      result.current[1]({ count: 10, name: "updated" });
      unmount();
    });

    expect(OpenaiMock.setWidgetState).toHaveBeenCalledTimes(1);
  });

  it("should not persist state when setViewState is called after unmount", () => {
    const { result, unmount } = renderHook(() => useViewState(defaultState));
    const setViewState = result.current[1];

    unmount();

    act(() => {
      setViewState({ count: 10, name: "updated" });
    });

    expect(OpenaiMock.setWidgetState).not.toHaveBeenCalled();
  });

  it("should update state when window.openai.widgetState changes", () => {
    OpenaiMock.widgetState = { modelContent: defaultState };
    const { result, rerender } = renderHook(() => useViewState(defaultState));

    expect(result.current[0]).toEqual(defaultState);

    // Simulate window.openai.widgetState changing
    OpenaiMock.widgetState = { modelContent: windowState };
    // Trigger re-render to simulate the useEffect running
    rerender();

    expect(result.current[0]).toEqual(windowState);
  });

  it("should keep the current state when window.openai.widgetState is reset, then only holds the DataLLM narration", () => {
    OpenaiMock.widgetState = { modelContent: windowState };
    const { result, rerender } = renderHook(() => useViewState(defaultState));

    OpenaiMock.widgetState = null;
    rerender();
    OpenaiMock.widgetState = { modelContent: { [VIEW_CONTEXT_KEY]: "- Cart" } };
    rerender();

    expect(result.current[0]).toEqual(windowState);
  });
});

describe("useViewState (mcp-app host — localStorage persistence)", () => {
  beforeEach(() => {
    vi.stubGlobal("parent", { postMessage: getMcpAppHostPostMessageMock() });
    vi.stubGlobal("skybridge", {});
    vi.stubGlobal("openai", undefined);
    vi.stubGlobal("ResizeObserver", MockResizeObserver);
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetAllMocks();
    HostAdaptor.resetInstance();
    McpAppBridge.resetInstance();
    localStorage.clear();
  });

  it("should persist state to localStorage when viewUUID is available", async () => {
    const viewUUID = "test-uuid-123";
    const { result } = renderHook(() => useViewState({ page: 1, zoom: 100 }));

    await act(async () => {
      fireToolResultNotification({
        content: [{ type: "text", text: "result" }],
        structuredContent: {},
        _meta: { viewUUID },
      });
    });

    act(() => {
      result.current[1]({ page: 3, zoom: 150 });
    });

    expect(result.current[0]).toEqual({ page: 3, zoom: 150 });
    expect(localStorage.length).toBe(1);
  });

  it("should restore state from localStorage when viewUUID arrives", async () => {
    const viewUUID = "test-uuid-456";
    // Pre-seed with the sb:{timestamp}:{viewUUID} format
    localStorage.setItem(
      `sb:1700000000000:${viewUUID}`,
      JSON.stringify({ page: 5, zoom: 200 }),
    );

    const { result } = renderHook(() => useViewState({ page: 1, zoom: 100 }));

    act(() => {
      fireToolResultNotification({
        content: [{ type: "text", text: "result" }],
        structuredContent: {},
        _meta: { viewUUID },
      });
    });

    await waitFor(() => {
      expect(result.current[0]).toEqual({ page: 5, zoom: 200 });
    });
  });

  it("should not persist when no viewUUID is available", () => {
    const { result } = renderHook(() => useViewState({ page: 1 }));

    act(() => {
      result.current[1]({ page: 2 });
    });

    expect(result.current[0]).toEqual({ page: 2 });
    expect(localStorage.length).toBe(0);
  });

  it("should handle corrupted localStorage data gracefully", async () => {
    const viewUUID = "test-uuid-corrupt";
    localStorage.setItem(`sb:1700000000000:${viewUUID}`, "not valid json{{{");

    const { result } = renderHook(() => useViewState({ page: 1 }));

    act(() => {
      fireToolResultNotification({
        content: [{ type: "text", text: "result" }],
        structuredContent: {},
        _meta: { viewUUID },
      });
    });

    await waitFor(() => {
      expect(result.current[0]).toEqual({ page: 1 });
    });
  });

  it("should refresh localStorage timestamp on each persist (LRU)", async () => {
    const viewUUID = "lru-test-uuid";
    const oldKey = `sb:1000000000000:${viewUUID}`;
    localStorage.setItem(oldKey, JSON.stringify({ page: 1 }));

    const { result } = renderHook(() => useViewState({ page: 1 }));

    await act(async () => {
      fireToolResultNotification({
        content: [{ type: "text", text: "result" }],
        structuredContent: {},
        _meta: { viewUUID },
      });
    });

    act(() => {
      result.current[1]({ page: 2 });
    });

    // Old key removed, replaced with a new one (still just 1 entry)
    expect(localStorage.getItem(oldKey)).toBeNull();
    expect(localStorage.length).toBe(1);
  });

  it("should evict oldest entries when exceeding max storage entries", async () => {
    // Fill localStorage with 200 entries (the max)
    for (let i = 0; i < 200; i++) {
      localStorage.setItem(
        `sb:${String(1000000000000 + i)}:old-uuid-${String(i).padStart(4, "0")}`,
        JSON.stringify({ i }),
      );
    }
    expect(localStorage.length).toBe(200);

    const viewUUID = "eviction-test-uuid";
    const { result } = renderHook(() => useViewState({ page: 1 }));

    await act(async () => {
      fireToolResultNotification({
        content: [{ type: "text", text: "result" }],
        structuredContent: {},
        _meta: { viewUUID },
      });
    });

    act(() => {
      result.current[1]({ page: 99 });
    });

    // Should have evicted the oldest entry to stay at 200
    expect(localStorage.length).toBe(200);
    expect(localStorage.getItem("sb:1000000000000:old-uuid-0000")).toBeNull();
  });
});

describe("useViewState (next to DataLLM)", () => {
  beforeEach(() => {
    vi.stubGlobal("parent", { postMessage: getMcpAppHostPostMessageMock() });
    vi.stubGlobal("skybridge", {});
    vi.stubGlobal("openai", undefined);
    vi.stubGlobal("ResizeObserver", MockResizeObserver);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.resetAllMocks();
    HostAdaptor.resetInstance();
    McpAppBridge.resetInstance();
  });

  const narrate = (content: string) =>
    render(createElement(DataLLM, { content }));

  it("should keep the default state when DataLLM writes its narration", () => {
    const { result } = renderHook(() => useViewState({ ids: ["a", "b"] }));

    narrate("Cart");

    expect(result.current[0]).toEqual({ ids: ["a", "b"] });
  });

  it("should initialize with default state when DataLLM wrote its narration first", () => {
    narrate("Loading");

    const { result } = renderHook(() => useViewState({ ids: ["a", "b"] }));

    expect(result.current[0]).toEqual({ ids: ["a", "b"] });
  });

  it("should stay null without a default state when DataLLM writes its narration", () => {
    const { result } = renderHook(() => useViewState());

    narrate("Cart");

    expect(result.current[0]).toBeNull();
  });

  it("should empty the state when another component sets it to an empty object", () => {
    type Filters = { category?: string };
    narrate("Filters");
    const form = renderHook(() => useViewState<Filters>({}));
    const list = renderHook(() => useViewState<Filters>({}));

    act(() => form.result.current[1]({ category: "shoes" }));
    expect(list.result.current[0]).toEqual({ category: "shoes" });

    act(() => form.result.current[1]({}));
    expect(list.result.current[0]).toEqual({});
  });
});
