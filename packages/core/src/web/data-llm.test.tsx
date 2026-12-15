import { act, cleanup, render } from "@testing-library/react";
import { useState } from "react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from "vitest";
import { VIEW_STATE_WARNING_TOKENS } from "../context-warnings.js";
import { HostAdaptor } from "./bridges/adaptor.js";
import { getAdaptor } from "./bridges/get-adaptor.js";
import { McpAppBridge } from "./bridges/mcp-app/index.js";
import { DataLLM } from "./data-llm.js";
import {
  getMcpAppHostPostMessageMock,
  MockResizeObserver,
} from "./hooks/test/utils.js";

describe("DataLLM", () => {
  afterEach(() => {
    // Clean up React components BEFORE unstubbing globals
    cleanup();
    HostAdaptor.resetInstance();
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  describe("apps-sdk mode", () => {
    let OpenaiMock: { widgetState: unknown; setWidgetState: Mock };

    beforeEach(() => {
      OpenaiMock = {
        widgetState: { modelContent: {} },
        setWidgetState: vi.fn(),
      };
      // Use Object.defineProperty to ensure it persists
      Object.defineProperty(globalThis, "openai", {
        value: OpenaiMock,
        writable: true,
        configurable: true,
      });
      // Also set on window for browser-like environment
      if (typeof window !== "undefined") {
        Object.defineProperty(window, "openai", {
          value: OpenaiMock,
          writable: true,
          configurable: true,
        });
      }
      vi.stubGlobal("openai", OpenaiMock);
      vi.stubGlobal("skybridge", {});
    });

    afterEach(() => {
      // Keep the mock available for React cleanup, but reset it
      if (typeof window !== "undefined" && window.openai) {
        window.openai.setWidgetState = vi.fn();
        window.openai.widgetState = { modelContent: {}, privateContent: {} };
      }
    });

    it("does not publish context when content-less nodes mount, change or unmount", () => {
      const { rerender, unmount } = render(
        <DataLLM content={undefined}>
          <div>Child</div>
        </DataLLM>,
      );
      rerender(
        <DataLLM content="">
          <div>Child</div>
        </DataLLM>,
      );
      unmount();
      expect(OpenaiMock.setWidgetState).not.toHaveBeenCalled();
    });

    it("keeps children of a content-less grouping parent", () => {
      render(
        <DataLLM content={undefined}>
          <DataLLM content="Sort: price" />
          <DataLLM content="Page: 2" />
        </DataLLM>,
      );
      const lastCall = OpenaiMock.setWidgetState.mock.calls.at(-1)?.[0];
      expect(lastCall?.modelContent?.__view_context).toBe(
        "- Sort: price\n- Page: 2",
      );
    });

    it("keeps the on-screen order after a keyed list is reordered", async () => {
      const Item = ({ label }: { label: string }) => {
        const [mountedAs] = useState(label);
        return (
          <DataLLM content={label}>
            <span data-testid={label}>{mountedAs}</span>
          </DataLLM>
        );
      };
      const List = ({ items }: { items: string[] }) => (
        <>
          {items.map((item) => (
            <Item key={item} label={item} />
          ))}
        </>
      );
      const lastContext = () =>
        OpenaiMock.setWidgetState.mock.calls.at(-1)?.[0]?.modelContent
          ?.__view_context;

      const { rerender, getByTestId } = render(
        <List items={["A", "B", "C"]} />,
      );
      await act(async () => {});
      expect(lastContext()).toBe("- A\n- B\n- C");

      rerender(<List items={["C", "B", "A"]} />);
      await act(async () => {});
      expect(lastContext()).toBe("- C\n- B\n- A");
      // Keyed instances were moved, not remounted: their state is preserved.
      expect(getByTestId("A").textContent).toBe("A");
      expect(getByTestId("C").textContent).toBe("C");
    });

    it("does not move a node when only that node re-renders", async () => {
      const Item = ({ label }: { label: string }) => {
        const [text, setText] = useState(label);
        return (
          <DataLLM content={text}>
            <button type="button" onClick={() => setText(`${label}!`)}>
              {label}
            </button>
          </DataLLM>
        );
      };
      const { getByText } = render(
        <>
          <Item label="A" />
          <Item label="B" />
          <Item label="C" />
        </>,
      );
      await act(async () => {
        getByText("A").click();
      });
      expect(
        OpenaiMock.setWidgetState.mock.calls.at(-1)?.[0]?.modelContent
          ?.__view_context,
      ).toBe("- A!\n- B\n- C");
    });

    it("should register a node with content and call setViewState", () => {
      render(
        <DataLLM content="Test content">
          <div>Child</div>
        </DataLLM>,
      );

      expect(OpenaiMock.setWidgetState).toHaveBeenCalled();
      const callArgs =
        OpenaiMock.setWidgetState.mock.calls[0]?.[0]?.modelContent;
      expect(callArgs).toHaveProperty("__view_context");
      expect(callArgs?.__view_context).toContain("- Test content");
    });
    it("should preserve existing viewState when updating context", () => {
      OpenaiMock.widgetState = {
        modelContent: { existingKey: "existingValue" },
      };

      render(
        <DataLLM content="Test content">
          <div>Child</div>
        </DataLLM>,
      );

      const callArgs =
        OpenaiMock.setWidgetState.mock.calls[0]?.[0]?.modelContent;
      expect(callArgs).toHaveProperty("existingKey", "existingValue");
      expect(callArgs).toHaveProperty("__view_context");
    });

    it("warns when DataLLM content reaches the 20K token warning threshold", async () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      render(
        <DataLLM content={"x".repeat(VIEW_STATE_WARNING_TOKENS * 4)}>
          <div>Child</div>
        </DataLLM>,
      );

      await vi.waitFor(() => {
        expect(warnSpy).toHaveBeenCalledWith(
          expect.stringContaining("setWidgetState is persisting"),
        );
      });

      warnSpy.mockRestore();
    });

    it("should handle deeply nested DataLLM components", () => {
      render(
        <DataLLM content="Level 1">
          <DataLLM content="Level 2A" />
          <DataLLM content="Level 2B">
            <DataLLM content="Level 3">
              <div>Content</div>
            </DataLLM>
          </DataLLM>
        </DataLLM>,
      );

      const callArgs =
        OpenaiMock.setWidgetState.mock.calls[
          OpenaiMock.setWidgetState.mock.calls.length - 1
        ]?.[0]?.modelContent;
      const context = callArgs?.__view_context as string;
      expect(context).toContain("- Level 1");
      expect(context).toContain("  - Level 2A");
      expect(context).toContain("  - Level 2B");
      expect(context).toContain("    - Level 3");
    });

    it("should update context when content changes", () => {
      const { rerender } = render(
        <DataLLM content="Initial content">
          <div>Child</div>
        </DataLLM>,
      );

      const initialCalls = OpenaiMock.setWidgetState.mock.calls.length;

      rerender(
        <DataLLM content="Updated content">
          <div>Child</div>
        </DataLLM>,
      );

      expect(OpenaiMock.setWidgetState.mock.calls.length).toBeGreaterThan(
        initialCalls,
      );
      const lastCallArgs =
        OpenaiMock.setWidgetState.mock.calls[
          OpenaiMock.setWidgetState.mock.calls.length - 1
        ]?.[0]?.modelContent;
      expect(lastCallArgs?.__view_context).toContain("- Updated content");
    });

    it("should remove node and update context when component unmounts", () => {
      const { unmount } = render(
        <DataLLM content="Content to remove">
          <div>Child</div>
        </DataLLM>,
      );

      const callsBeforeUnmount = OpenaiMock.setWidgetState.mock.calls.length;

      unmount();

      expect(OpenaiMock.setWidgetState.mock.calls.length).toBeGreaterThan(
        callsBeforeUnmount,
      );
      const lastCallArgs =
        OpenaiMock.setWidgetState.mock.calls[
          OpenaiMock.setWidgetState.mock.calls.length - 1
        ]?.[0]?.modelContent;
      expect(lastCallArgs?.__view_context).not.toContain("Content to remove");
    });
  });

  describe("mcp-app mode", () => {
    let postMessageMock: ReturnType<typeof getMcpAppHostPostMessageMock>;

    beforeEach(() => {
      vi.stubGlobal("skybridge", {});
      vi.stubGlobal("openai", undefined);
      vi.stubGlobal("ResizeObserver", MockResizeObserver);
      postMessageMock = getMcpAppHostPostMessageMock();
      vi.stubGlobal("parent", { postMessage: postMessageMock });
    });

    afterEach(() => {
      cleanup();
      McpAppBridge.resetInstance();
      HostAdaptor.resetInstance();
    });

    it("should register a node and update view state via adaptor", async () => {
      const adaptor = getAdaptor();

      render(
        <DataLLM content="Test content">
          <div>Child</div>
        </DataLLM>,
      );

      await vi.waitFor(() => {
        const viewState = adaptor
          .getHostContextStore("viewState")
          .getSnapshot();
        expect(viewState?.__view_context).toContain("- Test content");
      });
    });

    it("should preserve existing view state when updating context", async () => {
      const adaptor = getAdaptor();
      await adaptor.setViewState({ existingKey: "existingValue" });

      render(
        <DataLLM content="Test content">
          <div>Child</div>
        </DataLLM>,
      );

      await vi.waitFor(() => {
        const viewState = adaptor
          .getHostContextStore("viewState")
          .getSnapshot();
        expect(viewState?.existingKey).toBe("existingValue");
        expect(viewState?.__view_context).toContain("- Test content");
      });
    });

    it("should handle multiple DataLLM components sharing state through adaptor", async () => {
      const adaptor = getAdaptor();

      render(
        <>
          <DataLLM content="First component">
            <div>First</div>
          </DataLLM>
          <DataLLM content="Second component">
            <div>Second</div>
          </DataLLM>
        </>,
      );

      await vi.waitFor(() => {
        const viewState = adaptor
          .getHostContextStore("viewState")
          .getSnapshot();
        const context = viewState?.__view_context as string;
        expect(context).toContain("- First component");
        expect(context).toContain("- Second component");
      });
    });

    it("should call ui/update-model-context when view state changes", async () => {
      render(
        <DataLLM content="Test content">
          <div>Child</div>
        </DataLLM>,
      );

      await vi.waitFor(() => {
        expect(postMessageMock).toHaveBeenCalledWith(
          expect.objectContaining({ method: "ui/update-model-context" }),
          "*",
        );
      });
    });
  });
});
