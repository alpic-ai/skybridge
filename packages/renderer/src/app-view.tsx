import { useEffect, useRef, useState } from "react";
import { cn } from "./cn.js";
import { useContentInsets } from "./content-insets.js";
import {
  createHost,
  type Host,
  type HostOptions,
  type HostSettings,
  type ToolData,
  type ViewUi,
} from "./host.js";
import { injectWaitForOpenai } from "./iframe.js";
import { useIframeAutoHeight } from "./use-iframe-auto-height.js";
import { useIframeMounted } from "./use-iframe-mounted.js";
import { useSyncHostStyles } from "./use-sync-host-styles.js";

export type AppViewProps = Omit<
  HostOptions,
  "settings" | "viewUi" | "getToolData"
> &
  ToolData & {
    /** The view's HTML: the `text` of the tool's UI resource. */
    html: string;
    /** The `_meta` of the tool's UI resource. */
    viewMeta?: Record<string, unknown>;
    settings: HostSettings;
    /** Fill the parent instead of sizing to the view's content. */
    fill?: boolean;
    width?: string;
    maxContentHeight?: number;
    clampToContainer?: boolean;
    className?: string;
  };

const asString = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

export function AppView(props: AppViewProps) {
  const {
    html,
    viewMeta,
    settings,
    toolInput,
    toolOutput,
    toolResponseMetadata,
    widgetState,
    fill = false,
    width = "100%",
    maxContentHeight,
    clampToContainer = true,
    className,
  } = props;
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<Host | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const [contentHeight, setContentHeight] = useState<number | null>(null);
  const [documentVersion, setDocumentVersion] = useState(0);
  const documentKey = html && String(documentVersion);

  const viewUi = viewMeta?.["openai/ui"] as ViewUi | undefined;
  const viewDomain = asString(
    (viewMeta?.ui as { domain?: unknown } | undefined)?.domain ??
      viewMeta?.["openai/widgetDomain"],
  );

  const previousWidthRef = useRef(width);
  useEffect(() => {
    if (previousWidthRef.current === width) {
      return;
    }
    previousWidthRef.current = width;
    // Collapse the iframe so the view can re-layout at the new width.
    setContentHeight(null);
  }, [width]);

  useEffect(() => {
    const iframe = iframeRef.current;
    const doc = iframe?.contentDocument;
    if (!iframe || !doc) {
      return;
    }
    const current = () => propsRef.current;
    if (viewDomain) {
      current().onOpenInAppUrl?.(viewDomain);
    }
    const host = createHost(iframe, {
      settings: current().settings,
      viewUi,
      deepLink: current().deepLink,
      getToolData: current,
      callTool: (name, args) => current().callTool(name, args),
      readResource: (params) => current().readResource(params),
      onDisplayModeChange: (mode) => current().onDisplayModeChange(mode),
      onOpenaiChange: (key, value) => current().onOpenaiChange?.(key, value),
      onModelContextChange: (modelContext) =>
        current().onModelContextChange?.(modelContext),
      onOpenInAppUrl: (href) => current().onOpenInAppUrl?.(href),
      onLog: (...args) => current().onLog?.(...args),
    });
    hostRef.current = host;

    doc.open();
    doc.write(injectWaitForOpenai(html));
    doc.close();
    setDocumentVersion((version) => version + 1);

    return () => {
      host.dispose();
      hostRef.current = null;
    };
  }, [html, viewUi, viewDomain]);

  useEffect(() => {
    hostRef.current?.update(settings);
  });

  useEffect(() => {
    hostRef.current?.setToolData({
      toolInput,
      toolOutput,
      toolResponseMetadata,
      widgetState,
    });
  }, [toolInput, toolOutput, toolResponseMetadata, widgetState]);

  useIframeAutoHeight({
    iframeRef,
    containerRef,
    enabled: Boolean(html) && !fill,
    onHeightChange: setContentHeight,
    documentKey,
    clampToContainer,
  });

  const mounted = useIframeMounted({ iframeRef, documentKey });

  useSyncHostStyles({
    iframeRef,
    theme: settings.theme,
    host: settings.host,
    documentKey,
  });

  useContentInsets({ iframeRef, documentKey });

  const height =
    contentHeight != null && maxContentHeight != null
      ? Math.min(contentHeight, maxContentHeight)
      : contentHeight;

  return (
    <div
      ref={containerRef}
      className={cn(
        "relative transition-[width] duration-150 ease-out",
        fill ? "h-full w-full" : "mx-auto",
        className,
      )}
      style={{
        width: fill ? undefined : width,
        height: fill ? "100%" : height != null ? `${height}px` : "auto",
        opacity: mounted ? 1 : 0,
      }}
    >
      <iframe
        ref={iframeRef}
        src="about:blank"
        style={{
          width: "100%",
          height: fill ? "100%" : height != null ? `${height}px` : "100%",
          border: "none",
          display: "block",
        }}
        // Same origin so the host can inject window.openai and measure the view:
        // only render views from MCP servers you trust.
        sandbox="allow-scripts allow-same-origin allow-forms"
        title="html-preview"
      />
    </div>
  );
}
