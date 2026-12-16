import { AppView } from "@skybridge/renderer";
import type { AppsSdkWidgetState } from "skybridge/web";
import { warnOnLargeViewState } from "@/lib/context-warnings.js";
import { readFileResource } from "@/lib/file-resources.js";
import {
  useInspectorPreferencesStore,
  useIsMobile,
} from "@/lib/inspector-preferences-store.js";
import mcpClient, {
  useSelectedTool,
  useSuspenseResource,
} from "@/lib/mcp/index.js";
import { useCallToolResult, useStore } from "@/lib/store.js";
import { cn } from "@/lib/utils.js";

const MOBILE_WIDTH_PX = 345;
const DESKTOP_WIDTH_PX = 770;
const PIP_MAX_HEIGHT_PX = 420;

type JsonObject = Record<string, unknown>;

export const View = () => {
  const tool = useSelectedTool();
  const toolResult = useCallToolResult(tool.name);
  const { openaiObject, modelContext } = toolResult ?? {};
  const { data: resource } = useSuspenseResource(
    (tool._meta?.ui as { resourceUri?: string } | undefined)?.resourceUri,
  );
  const { setToolData, pushOpenAiLog, updateOpenaiObject, setOpenInAppUrl } =
    useStore();
  const host = useInspectorPreferencesStore((s) => s.previewClient);
  const theme = useInspectorPreferencesStore((s) => s.theme);
  const locale = useInspectorPreferencesStore((s) => s.locale);
  const displayMode = useInspectorPreferencesStore((s) => s.displayMode);
  const maxHeight = useInspectorPreferencesStore((s) => s.maxHeight);
  const safeArea = useInspectorPreferencesStore((s) => s.safeArea);
  const userAgent = useInspectorPreferencesStore((s) => s.userAgent);
  const setPreference = useInspectorPreferencesStore((s) => s.setPreference);

  const inPreview = host !== null;
  const isMobile = useIsMobile() && !inPreview;
  // Mobile preview in fullscreen keeps the inline-mobile layout (centered 345px
  // widget with body-driven height) on top of the fullscreen overlay.
  const isFullscreenDesktop = displayMode === "fullscreen" && !isMobile;
  const fill = isFullscreenDesktop || displayMode === "modal";

  const resourceEntry = resource.contents[0] as {
    text: string;
    _meta?: JsonObject;
  };

  return (
    <AppView
      key={tool.name}
      html={resourceEntry.text}
      viewMeta={resourceEntry._meta}
      settings={{
        host,
        theme,
        locale,
        displayMode,
        maxHeight,
        safeArea,
        userAgent,
      }}
      toolInput={openaiObject?.toolInput as JsonObject | null | undefined}
      toolOutput={openaiObject?.toolOutput as JsonObject | null | undefined}
      toolResponseMetadata={
        openaiObject?.toolResponseMetadata as JsonObject | null | undefined
      }
      widgetState={openaiObject?.widgetState}
      modelContext={modelContext}
      deepLink={new URLSearchParams(window.location.search).get("deepLink")}
      callTool={(name, args) => mcpClient.callTool(name, args)}
      readResource={async (params) =>
        (await readFileResource(params)) ?? mcpClient.readResource(params)
      }
      onDisplayModeChange={(mode) => setPreference("displayMode", mode)}
      onOpenaiChange={(key, value) => {
        if (key === "widgetState") {
          warnOnLargeViewState(
            (value as AppsSdkWidgetState | null)?.modelContent,
            "setWidgetState",
          );
        }
        updateOpenaiObject(tool.name, key, value);
      }}
      onModelContextChange={(context) =>
        setToolData(tool.name, { modelContext: context })
      }
      onOpenInAppUrl={(href) => setOpenInAppUrl(tool.name, href)}
      onLog={(command, args, type = "default") =>
        pushOpenAiLog(tool.name, {
          timestamp: Date.now(),
          source: "view",
          command,
          args,
          type,
        })
      }
      fill={fill}
      width={
        fill || inPreview
          ? "100%"
          : `${isMobile ? MOBILE_WIDTH_PX : DESKTOP_WIDTH_PX}px`
      }
      maxContentHeight={
        displayMode === "pip" && !inPreview ? PIP_MAX_HEIGHT_PX : undefined
      }
      clampToContainer={!inPreview}
      className={cn(isFullscreenDesktop && !inPreview && "bg-background")}
    />
  );
};
