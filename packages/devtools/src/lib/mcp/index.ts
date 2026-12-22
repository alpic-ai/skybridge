import {
  auth,
  discoverOAuthProtectedResourceMetadata,
  SdkHttpError,
  type Tool,
  UnauthorizedError,
} from "@modelcontextprotocol/client";
import type { ViewUi } from "@skybridge/renderer";
import { useMutation, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import type { AppsSdkContext, CallToolArgs } from "skybridge/web";
import { useAuthStore } from "@/lib/auth-store.js";
import { warnOnLargeToolOutput } from "@/lib/context-warnings.js";
import { requestElicitation } from "@/lib/elicitation-store.js";
import { env } from "@/lib/env.js";
import { getInspectorPreferences } from "@/lib/inspector-preferences-store.js";
import { useSelectedToolName } from "@/lib/nuqs.js";
import { queryClient } from "@/lib/query-client.js";
import { type OpenAiLog, type ToolEntrypoint, useStore } from "@/lib/store.js";
import { BrowserOAuthProvider } from "./browser-oauth-provider.js";
import { McpClient } from "./client.js";

let elicitingTool: string | null = null;

const client = new McpClient(async (params, signal) => {
  const toolName = elicitingTool;
  const log = (
    command: string,
    args: Record<string, unknown>,
    type: OpenAiLog["type"],
  ) => {
    if (toolName) {
      useStore.getState().pushOpenAiLog(toolName, {
        timestamp: Date.now(),
        source: "server",
        command,
        args,
        type,
      });
    }
  };
  log("elicitation/create", params, "default");
  const result = await requestElicitation(params, signal);
  log("elicitation/create response", result, "response");
  return result;
});
let currentAuthProvider: BrowserOAuthProvider | null = null;

const getServerUrl = () => {
  return env.VITE_MCP_SERVER_URL;
};

// SEP-1488 mirrors per-tool security requirements under `_meta.securitySchemes`.
// A tool "requires auth" when it declares schemes and none of them is `noauth`.
export function toolRequiresAuth(tool: Tool): boolean {
  const schemes = tool._meta?.securitySchemes as
    | Array<{ type?: string }>
    | undefined;
  return !!schemes?.length && schemes.every((s) => s?.type !== "noauth");
}

function isUnauthorized(error: unknown): boolean {
  return (
    error instanceof UnauthorizedError ||
    (error instanceof SdkHttpError && error.status === 401)
  );
}

export async function connectToServer(): Promise<void> {
  const serverUrl = getServerUrl();
  const {
    setStatus,
    setRequiresAuth,
    setHasAuthRequiredTools,
    setIsSignedIn,
    setError,
  } = useAuthStore.getState();
  setStatus("connecting");
  setError(null);

  await client.close();

  let requiresAuth = false;
  try {
    const resourceMetadata =
      await discoverOAuthProtectedResourceMetadata(serverUrl);
    if (resourceMetadata?.authorization_servers?.length) {
      requiresAuth = true;
    }
  } catch {
    // 404 or network error means no OAuth available
  }

  setRequiresAuth(requiresAuth);

  // Attach the provider only when we already hold a token. Otherwise stay
  // anonymous so the SDK doesn't preemptively redirect to /authorize: in
  // mixed-auth mode the server happily serves anonymous requests.
  const provider = requiresAuth ? new BrowserOAuthProvider() : null;
  const hasToken = !!provider?.tokens();
  currentAuthProvider = provider;

  const failConnection = (
    error: unknown,
    status: "unauthenticated" | "error",
  ) => {
    setIsSignedIn(false);
    setHasAuthRequiredTools(false);
    setStatus(status);
    if (status === "error") {
      setError(error instanceof Error ? error.message : "Connection failed");
    }
  };

  try {
    await client.connect(
      serverUrl,
      hasToken && provider ? provider : undefined,
    );
  } catch (error) {
    if (!isUnauthorized(error) || !provider) {
      failConnection(error, "error");
      return;
    }
    // Server requires auth for the initial handshake. Retry with the provider
    // so the SDK runs the OAuth flow.
    try {
      await client.close();
      await client.connect(serverUrl, provider);
    } catch (retryError) {
      failConnection(
        retryError,
        isUnauthorized(retryError) ? "unauthenticated" : "error",
      );
      return;
    }
  }

  // Detect auth-required tools from the live tool list so the UI can gate
  // them behind sign-in without round-tripping through a 401. Done before the
  // authenticated status flips so the header CTA never flashes off.
  let tools: Tool[] | null = null;
  try {
    tools = await client.listTools();
  } catch {
    // listTools failure is non-fatal here; fall back to invalidate so the
    // consumer's query can surface the error.
  }

  // Re-read tokens: the retry path may have completed a silent refresh.
  setIsSignedIn(!!provider?.tokens());
  setHasAuthRequiredTools((tools ?? []).some(toolRequiresAuth));
  setStatus("authenticated");
  if (tools) {
    queryClient.setQueryData(["list-tools"], tools);
  } else {
    queryClient.invalidateQueries({ queryKey: ["list-tools"] });
  }
}

export async function signIn(): Promise<void> {
  const serverUrl = getServerUrl();
  const provider = currentAuthProvider ?? new BrowserOAuthProvider();
  currentAuthProvider = provider;
  // Drop any stale client/token state so the SDK runs a fresh DCR + redirect.
  provider.invalidateCredentials("all");
  await auth(provider, { serverUrl });
}

export async function finishOAuthCallback(
  code: string,
  iss?: string,
  state?: string,
): Promise<void> {
  const serverUrl = getServerUrl();
  const provider = new BrowserOAuthProvider();
  const expectedState = provider.expectedState();
  if (!expectedState || state !== expectedState) {
    provider.invalidateCredentials("verifier");
    throw new Error(
      "OAuth callback state mismatch: the response does not match the sign-in this browser started. Retry signing in.",
    );
  }
  await auth(provider, {
    serverUrl: serverUrl,
    authorizationCode: code,
    iss,
  });
  provider.invalidateCredentials("verifier");
  await connectToServer();
}

export async function logout(): Promise<void> {
  currentAuthProvider?.invalidateCredentials("all");
  currentAuthProvider = null;
  await client.close();
  useAuthStore.getState().reset();
  queryClient.invalidateQueries({ queryKey: ["list-tools"] });
}

const buildInitialOpenaiObject = (): AppsSdkContext => {
  const preferences = getInspectorPreferences();
  return {
    ...preferences,
    view: { mode: preferences.displayMode },
    toolInput: {},
    toolOutput: null,
    toolResponseMetadata: null,
    widgetState: null,
  };
};

export const useSuspenseTools = () => {
  const { data } = useSuspenseQuery<Tool[]>({
    queryKey: ["list-tools"],
    queryFn: () => client.listTools(),
  });
  return data;
};

export const useServerInfo = () => {
  const status = useAuthStore((s) => s.status);
  if (status !== "authenticated") {
    return undefined;
  }
  return client.getServerInfo();
};

export const useCallTool = () => {
  const { setToolData } = useStore();

  return useMutation({
    mutationFn: async ({
      toolName,
      args,
      entrypoint = null,
    }: {
      toolName: string;
      args: CallToolArgs;
      entrypoint?: ToolEntrypoint | null;
    }) => {
      setToolData(toolName, {
        input: args ?? {},
        response: undefined,
        durationMs: null,
        openaiLogs: [
          {
            id: crypto.randomUUID(),
            timestamp: Date.now(),
            source: "server",
            command: "callTool",
            args: { name: toolName, args: args ?? {} },
            type: "default",
          },
        ],
        openaiObject: null,
        openInAppUrl: null,
        entrypoint,
        modelContext: null,
      });
      const startedAt = performance.now();
      const response = await client.callTool(toolName, args, {
        onprogress: () => {
          elicitingTool = toolName;
          setTimeout(() => {
            elicitingTool = null;
          });
        },
      });
      warnOnLargeToolOutput(response, toolName);
      const durationMs = Math.round(performance.now() - startedAt);
      const completedAt = Date.now();
      setToolData(toolName, {
        input: args ?? {},
        response,
        durationMs,
        openaiLogs: [
          ...(useStore.getState().tools[toolName]?.openaiLogs ?? []),
          {
            id: crypto.randomUUID(),
            timestamp: completedAt,
            source: "server",
            command: "callTool response",
            args: response as unknown as Record<string, unknown>,
            type: "response",
          },
        ],
        openaiObject: {
          ...buildInitialOpenaiObject(),
          toolInput: args ?? {},
          toolOutput: response.structuredContent,
          toolResponseMetadata: response.meta ?? null,
          widgetState: null,
        },
        openInAppUrl: null,
        entrypoint,
      });
      return response;
    },
  });
};

export const useSelectedToolOrNull = () => {
  const [selectedTool] = useSelectedToolName();
  const tools = useSuspenseTools();

  return tools.find((t) => t.name === selectedTool) ?? null;
};

export const useSelectedTool = () => {
  const tool = useSelectedToolOrNull();
  if (!tool) {
    throw new Error("No tool is currently selected");
  }
  return tool;
};

const resourceQuery = (uri?: string) => ({
  queryKey: ["resource", uri],
  queryFn: async () => {
    if (!uri) {
      throw new Error("Resource URI is required");
    }
    const resource = await client.readResource({ uri });
    return resource;
  },
});

export const useSuspenseResource = (uri?: string) =>
  useSuspenseQuery(resourceQuery(uri));

export const useViewUi = (uri?: string): ViewUi | undefined => {
  const { data } = useQuery({ ...resourceQuery(uri), enabled: Boolean(uri) });
  return data?.contents[0]?._meta?.["openai/ui"] as ViewUi | undefined;
};

export default client;
