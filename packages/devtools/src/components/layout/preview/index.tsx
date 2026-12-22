import {
  ChatgptShell,
  ClaudeShell,
  PhoneFrame,
  type ShellProps,
} from "@skybridge/renderer";
import { Suspense } from "react";
import { ToolPanelToolbar } from "@/components/layout/tool-panel/tool-panel-toolbar.js";
import { View } from "@/components/layout/tool-panel/view/index.js";
import {
  useInspectorPreferencesStore,
  useIsMobile,
} from "@/lib/inspector-preferences-store.js";
import {
  useSelectedToolOrNull,
  useServerInfo,
  useViewUi,
} from "@/lib/mcp/index.js";
import { useCallToolResult } from "@/lib/store.js";

export const Preview = () => {
  const tool = useSelectedToolOrNull();
  const data = useCallToolResult(tool?.name ?? "");
  const previewClient = useInspectorPreferencesStore((s) => s.previewClient);
  const theme = useInspectorPreferencesStore((s) => s.theme);
  const displayMode = useInspectorPreferencesStore((s) => s.displayMode);
  const setPreference = useInspectorPreferencesStore((s) => s.setPreference);
  const isMobile = useIsMobile();
  const templateUri = (tool?._meta?.ui as { resourceUri?: string } | undefined)
    ?.resourceUri;
  const hasWidget = Boolean(tool && data?.response && templateUri);
  const viewUi = useViewUi(hasWidget ? templateUri : undefined);
  const serverInfo = useServerInfo();
  const shellProps: ShellProps = {
    theme,
    displayMode,
    device: isMobile ? "mobile" : "desktop",
    onDisplayModeChange: (mode) => setPreference("displayMode", mode),
    appName: serverInfo?.title ?? serverInfo?.name,
    appIconUrl: serverInfo?.icons?.[0]?.src,
    children: hasWidget ? (
      <Suspense fallback={null}>
        <View />
      </Suspense>
    ) : null,
  };

  const shell =
    previewClient === "claude" ? (
      <ClaudeShell {...shellProps} />
    ) : (
      <ChatgptShell
        {...shellProps}
        preferredDisplayMode={viewUi?.preferredDisplayMode}
      />
    );

  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      <div className="flex h-11 shrink-0 items-center gap-3 bg-primary px-3 text-primary-foreground">
        <span className="font-medium text-xs">Preview mode</span>
        <div className="min-w-0 flex-1">
          <ToolPanelToolbar variant="preview" />
        </div>
      </div>
      <div className="min-h-0 flex-1">
        {isMobile ? <PhoneFrame theme={theme}>{shell}</PhoneFrame> : shell}
      </div>
    </div>
  );
};
