import type {
  AppsSdkContext,
  AppsSdkMethods,
  AppsSdkWidgetState,
  CallToolArgs,
  CallToolResponse,
  RequestDisplayMode,
  RequestModalOptions,
  UnknownObject,
} from "skybridge/web";
import { SET_GLOBALS_EVENT_TYPE, SetGlobalsEvent } from "skybridge/web";
import {
  chatgptHostContextExtras,
  chatgptStyleVariables,
} from "./chatgpt-host-context.js";
import { claudeHostContextExtras } from "./claude-host-context.js";

export type HostName = "chatgpt" | "claude";

export type HostSettings = Pick<
  AppsSdkContext,
  "theme" | "locale" | "displayMode" | "maxHeight" | "safeArea" | "userAgent"
> & {
  host: HostName | null;
};

export type DisplayMode = HostSettings["displayMode"];

export type ViewUi = {
  availableDisplayModes?: RequestDisplayMode[];
  preferredDisplayMode?: RequestDisplayMode;
};

export type ToolData = {
  toolInput?: Record<string, unknown> | null;
  toolOutput?: Record<string, unknown> | null;
  toolResponseMetadata?: Record<string, unknown> | null;
  widgetState?: AppsSdkWidgetState | null;
  modelContext?: Record<string, unknown> | null;
};

export type ReadResourceParams = {
  uri: string;
  _meta?: Record<string, unknown>;
};

export type HostLog = (
  command: string,
  args: UnknownObject,
  type?: "default" | "response",
) => void;

export type HostOptions = {
  settings: HostSettings;
  viewUi?: ViewUi;
  deepLink?: string | null;
  getToolData: () => ToolData;
  callTool: (name: string, args: CallToolArgs) => Promise<CallToolResponse>;
  readResource: (params: ReadResourceParams) => Promise<unknown>;
  onDisplayModeChange: (mode: DisplayMode) => void;
  onOpenaiChange?: (key: keyof AppsSdkContext, value: unknown) => void;
  onModelContextChange?: (modelContext: Record<string, unknown>) => void;
  onOpenInAppUrl?: (href: string) => void;
  onLog?: HostLog;
};

export type ViewToolData = Pick<
  ToolData,
  "toolInput" | "toolOutput" | "toolResponseMetadata" | "widgetState"
>;

export type Host = {
  update: (settings: HostSettings) => void;
  /** Pushes tool data that differs from what the view has, to both runtimes. */
  setToolData: (data: ViewToolData) => void;
  dispose: () => void;
};

type HostContext = {
  theme?: string;
  locale?: string;
  displayMode?: string;
  safeAreaInsets?: { top: number; right: number; bottom: number; left: number };
  platform?: string;
  deviceCapabilities?: { hover?: boolean; touch?: boolean };
  [key: string]: unknown;
};

type PostFn = (msg: unknown) => void;

const OPENAI_SYNCED_SETTINGS = [
  "theme",
  "locale",
  "displayMode",
  "userAgent",
] as const;

const OPENAI_GLOBAL_KEYS: (keyof AppsSdkContext)[] = [
  "theme",
  "userAgent",
  "locale",
  "maxHeight",
  "displayMode",
  "safeArea",
  "toolInput",
  "toolOutput",
  "toolResponseMetadata",
  "view",
  "widgetState",
];

const isSame = (a: unknown, b: unknown) =>
  a === b || JSON.stringify(a) === JSON.stringify(b);

export const isMobileDevice = (
  userAgent: HostSettings["userAgent"] | undefined,
): boolean => userAgent?.device?.type === "mobile";

export const resolveDisplayModeRequest = (
  requested: RequestDisplayMode,
  settings: Pick<HostSettings, "displayMode" | "userAgent" | "host">,
): RequestDisplayMode => {
  if (requested !== "pip") {
    return requested;
  }
  if (settings.host === "claude") {
    return settings.displayMode === "modal" ? "inline" : settings.displayMode;
  }
  if (settings.host === "chatgpt" && isMobileDevice(settings.userAgent)) {
    return "fullscreen";
  }
  return requested;
};

const openaiToolData = (data: ViewToolData) => ({
  toolInput: data.toolInput ?? {},
  toolOutput: data.toolOutput ?? null,
  toolResponseMetadata: data.toolResponseMetadata ?? null,
  widgetState: data.widgetState ?? null,
});

function respond(post: PostFn, id: number, result: unknown) {
  post({ jsonrpc: "2.0", id, result });
}

function respondError(post: PostFn, id: number, code: number, message: string) {
  post({ jsonrpc: "2.0", id, error: { code, message } });
}

function hostContextExtras(settings: HostSettings): Partial<HostContext> {
  const isMobile = isMobileDevice(settings.userAgent);
  switch (settings.host) {
    case "chatgpt":
      return chatgptHostContextExtras(settings.theme, isMobile);
    case "claude":
      return claudeHostContextExtras(isMobile);
    case null:
      return {};
  }
}

function buildHostContext(settings: HostSettings): HostContext {
  return {
    ...hostContextExtras(settings),
    theme: settings.theme,
    locale: settings.locale,
    displayMode: settings.displayMode,
    safeAreaInsets: settings.safeArea?.insets ?? {
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    },
    platform: isMobileDevice(settings.userAgent) ? "mobile" : "web",
    deviceCapabilities: settings.userAgent?.capabilities,
  };
}

function createOpenaiObject(initialValues: object, iframeWindow: Window) {
  return new Proxy(initialValues, {
    set(target, prop, value, receiver) {
      const result = Reflect.set(target, prop, value, receiver);
      if (OPENAI_GLOBAL_KEYS.includes(prop as keyof AppsSdkContext)) {
        iframeWindow.dispatchEvent(
          new SetGlobalsEvent(SET_GLOBALS_EVENT_TYPE, {
            detail: { globals: { [prop]: value } },
          }),
        );
      }
      return result;
    },
  }) as AppsSdkContext & AppsSdkMethods;
}

/**
 * Makes `iframe` behave like a ChatGPT or Claude host for the view it loads:
 * injects `window.openai` and answers the MCP Apps JSON-RPC protocol.
 * Call it before writing the view's HTML into the iframe.
 */
export function createHost(
  iframe: HTMLIFrameElement,
  options: HostOptions,
): Host {
  const iframeWindow = iframe.contentWindow as
    | (Window & { openai?: unknown })
    | null;
  if (!iframeWindow) {
    throw new Error("createHost needs an iframe attached to the document");
  }

  let settings = options.settings;
  const log: HostLog = (...args) => options.onLog?.(...args);
  const post: PostFn = (msg) => iframeWindow.postMessage(msg, "*");
  const setOpenaiValue = (key: keyof AppsSdkContext, value: unknown) =>
    options.onOpenaiChange?.(key, value);

  const viewUi = options.viewUi ?? {};
  const modes = viewUi.availableDisplayModes;
  const supports = (mode: string) => !modes || modes.some((m) => m === mode);
  const chatgptViewContext = {
    ...(modes && { availableDisplayModes: modes }),
    ...(options.deepLink && { "openai/deepLink": { url: options.deepLink } }),
  };

  const openai = createOpenaiObject(
    structuredClone({
      theme: settings.theme,
      locale: settings.locale,
      displayMode: settings.displayMode,
      maxHeight: settings.maxHeight,
      safeArea: settings.safeArea,
      userAgent: settings.userAgent,
      view: { mode: settings.displayMode },
      ...openaiToolData(options.getToolData()),
    }),
    iframeWindow,
  );

  const setToolData = (data: ViewToolData) => {
    const next = openaiToolData(data);
    const changed = (key: keyof typeof next) => {
      if (isSame(openai[key], next[key])) {
        return false;
      }
      (openai as Record<string, unknown>)[key] = next[key];
      return true;
    };
    const inputChanged = changed("toolInput");
    const outputChanged = changed("toolOutput");
    const metadataChanged = changed("toolResponseMetadata");
    changed("widgetState");
    if (inputChanged && data.toolInput != null) {
      pushToolInput(iframe, data.toolInput);
    }
    if (
      (outputChanged || metadataChanged) &&
      (data.toolOutput != null || data.toolResponseMetadata != null)
    ) {
      pushToolResult(iframe, data);
    }
  };

  const notifySettingsChanged = (
    next: HostSettings,
    previous: HostSettings,
  ) => {
    const changed: HostContext = {};
    if (next.theme !== previous.theme) {
      changed.theme = next.theme;
      if (next.host === "chatgpt") {
        changed.styles = { variables: chatgptStyleVariables(next.theme) };
      }
    }
    if (
      next.host !== previous.host ||
      (next.host !== null && !isSame(next.userAgent, previous.userAgent))
    ) {
      Object.assign(
        changed,
        hostContextExtras(next),
        next.host === "chatgpt" && chatgptViewContext,
      );
    }
    if (next.locale !== previous.locale) {
      changed.locale = next.locale;
    }
    if (next.displayMode !== previous.displayMode) {
      changed.displayMode = next.displayMode;
    }
    if (!isSame(next.safeArea, previous.safeArea)) {
      changed.safeAreaInsets = next.safeArea?.insets;
    }
    if (!isSame(next.userAgent, previous.userAgent)) {
      changed.platform = isMobileDevice(next.userAgent) ? "mobile" : "web";
      changed.deviceCapabilities = next.userAgent?.capabilities;
    }
    if (Object.keys(changed).length > 0) {
      post({
        jsonrpc: "2.0",
        method: "ui/notifications/host-context-changed",
        params: changed,
      });
    }

    for (const key of OPENAI_SYNCED_SETTINGS) {
      if (!isSame(openai[key], next[key])) {
        (openai as Record<string, unknown>)[key] = next[key];
        setOpenaiValue(key, next[key]);
      }
    }

    if (next.displayMode !== "modal" && openai.view?.mode === "modal") {
      openai.view = { mode: next.displayMode };
      setOpenaiValue("view", { mode: next.displayMode });
    }
  };

  const update = (next: HostSettings) => {
    const previous = settings;
    settings = next;
    notifySettingsChanged(next, previous);
  };

  const setDisplayMode = (mode: DisplayMode) => {
    if (mode === settings.displayMode) {
      return;
    }
    update({ ...settings, displayMode: mode });
    options.onDisplayModeChange(mode);
  };

  const methods = {
    callTool: async <
      ToolArgs extends CallToolArgs = null,
      ToolResponse extends CallToolResponse = CallToolResponse,
    >(
      name: string,
      args: ToolArgs,
    ): Promise<ToolResponse> => {
      log("callTool", { name, args });
      const response = await options.callTool(name, args ?? {});
      log("← callTool response", response, "response");
      return response as unknown as ToolResponse;
    },
    sendFollowUpMessage: async (args: { prompt: string }) => {
      log("sendFollowUpMessage", args);
    },
    requestClose: async () => {
      log("requestClose", {});
      if (settings.displayMode === "modal") {
        setDisplayMode("inline");
      }
    },
    openExternal: (args: { href: string; redirectUrl?: false }) => {
      window.open(args.href, "_blank", "noopener,noreferrer");
      log("openExternal", args);
    },
    requestDisplayMode: async (args: { mode: RequestDisplayMode }) => {
      log("requestDisplayMode", args);
      const mode = resolveDisplayModeRequest(args.mode, settings);
      openai.displayMode = mode;
      setOpenaiValue("displayMode", mode);
      setDisplayMode(mode);
      return { mode };
    },
    setWidgetState: async (state: AppsSdkWidgetState) => {
      log("setWidgetState", state);
      openai.widgetState = state;
      setOpenaiValue("widgetState", state);
    },
    requestModal: async (args: RequestModalOptions) => {
      log("requestModal", args);
      openai.view = { mode: "modal", params: args.params };
      setOpenaiValue("displayMode", "modal");
      setDisplayMode("modal");
    },
    uploadFile: async (file: File) => {
      log("uploadFile", { name: file.name, size: file.size });
      return { fileId: "123" };
    },
    getFileDownloadUrl: async (file: { fileId: string }) => {
      log("getFileDownloadUrl", file);
      return { downloadUrl: "https://example.com/file.pdf" };
    },
    setOpenInAppUrl: async (args: { href: string }) => {
      log("setOpenInAppUrl", args);
      options.onOpenInAppUrl?.(args.href);
    },
  } satisfies AppsSdkMethods;
  Object.assign(openai, methods);
  iframeWindow.openai = openai;

  const handleMessage = async (event: MessageEvent) => {
    if (event.source !== iframeWindow) {
      return;
    }
    const msg = event.data as {
      jsonrpc?: string;
      id?: number;
      method?: string;
      params?: Record<string, unknown>;
    };
    if (msg?.jsonrpc !== "2.0") {
      return;
    }

    const { id, method, params } = msg;
    if (id === undefined) {
      return;
    }

    switch (method) {
      case "ui/initialize": {
        const { modelContext } = options.getToolData();
        const isChatGpt = settings.host === "chatgpt";
        if (isChatGpt) {
          const opensFromLauncher =
            isMobileDevice(settings.userAgent) &&
            viewUi.preferredDisplayMode === "fullscreen";
          if (!opensFromLauncher) {
            setDisplayMode(
              viewUi.preferredDisplayMode ??
                (modes && !supports(settings.displayMode)
                  ? modes[0]
                  : settings.displayMode),
            );
          }
        }
        respond(post, id, {
          protocolVersion: "2025-06-18",
          hostInfo: {
            name: isChatGpt ? "chatgpt" : "skybridge-devtools",
            version: "0.0.1",
          },
          hostCapabilities: {
            openLinks: {},
            serverTools: {},
            serverResources: {},
            message: { text: {}, image: {}, resourceLink: {}, resource: {} },
            updateModelContext: {
              text: {},
              image: {},
              resourceLink: {},
              resource: {},
              structuredContent: {},
            },
            ...(isChatGpt && {
              experimental: {
                "openai/message": {},
                "openai/modelContext": {},
                "openai/resource": {},
                "openai/files": {},
              },
            }),
          },
          hostContext: {
            ...buildHostContext(settings),
            ...(isChatGpt && chatgptViewContext),
            ...(isChatGpt &&
              modelContext && { "openai/modelContext": modelContext }),
          },
        });
        const snapshot = options.getToolData();
        if (snapshot.toolInput != null) {
          pushToolInput(iframe, snapshot.toolInput);
        }
        if (
          snapshot.toolOutput != null ||
          snapshot.toolResponseMetadata != null
        ) {
          pushToolResult(iframe, snapshot);
        }
        break;
      }
      case "ui/update-model-context": {
        log("mcp:updateModelContext", params ?? {});
        if (settings.host !== "chatgpt") {
          respond(post, id, {});
          break;
        }
        const updateId = crypto.randomUUID();
        options.onModelContextChange?.({ ...params, updateId });
        respond(post, id, { _meta: { "openai/modelContext": { updateId } } });
        break;
      }
      case "ui/message": {
        log("mcp:ui/message", params ?? {});
        respond(post, id, {});
        break;
      }
      case "resources/read": {
        log("mcp:resources/read", params ?? {});
        try {
          const result = await options.readResource(
            params as ReadResourceParams,
          );
          log(
            "mcp:resources/read response",
            result as Record<string, unknown>,
            "response",
          );
          respond(post, id, result);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          respondError(post, id, -32603, message);
        }
        break;
      }
      case "resources/subscribe":
      case "resources/unsubscribe": {
        respond(post, id, {});
        break;
      }
      case "openai/files/open": {
        log("openai:files/open", params ?? {});
        respond(post, id, {});
        break;
      }
      case "ui/request-display-mode": {
        const requested = (params as { mode?: string })?.mode ?? "inline";
        const resolved = resolveDisplayModeRequest(
          requested as RequestDisplayMode,
          settings,
        );
        const mode =
          settings.host === "chatgpt" && !supports(resolved)
            ? settings.displayMode
            : resolved;
        setDisplayMode(mode);
        respond(post, id, { mode });
        break;
      }
      case "ui/open-link": {
        const url = (params as { url?: string })?.url;
        if (url) {
          window.open(url, "_blank", "noopener,noreferrer");
        }
        respond(post, id, {});
        break;
      }
      case "ui/download-file": {
        respondError(post, id, -32603, "downloadFile capability disabled");
        break;
      }
      case "tools/call": {
        const name = (params as { name?: string })?.name ?? "";
        const args =
          (params as { arguments?: Record<string, unknown> })?.arguments ?? {};
        log("mcp:tools/call", { name, args });
        try {
          const result = await options.callTool(name, args);
          log(
            "mcp:tools/call response",
            result as unknown as Record<string, unknown>,
            "response",
          );
          respond(post, id, result);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          respondError(post, id, -32603, message);
        }
        break;
      }
      default: {
        respondError(post, id, -32601, `Method not found: ${method}`);
      }
    }
  };

  window.addEventListener("message", handleMessage);

  return {
    update,
    setToolData,
    dispose: () => window.removeEventListener("message", handleMessage),
  };
}

function pushToolInput(
  iframe: HTMLIFrameElement,
  args: Record<string, unknown>,
) {
  iframe.contentWindow?.postMessage(
    {
      jsonrpc: "2.0",
      method: "ui/notifications/tool-input",
      params: { arguments: args },
    },
    "*",
  );
}

function pushToolResult(
  iframe: HTMLIFrameElement,
  result: Pick<ToolData, "toolOutput" | "toolResponseMetadata">,
) {
  iframe.contentWindow?.postMessage(
    {
      jsonrpc: "2.0",
      method: "ui/notifications/tool-result",
      params: {
        content: [],
        structuredContent: result.toolOutput ?? {},
        isError: false,
        _meta: result.toolResponseMetadata ?? {},
      },
    },
    "*",
  );
}
