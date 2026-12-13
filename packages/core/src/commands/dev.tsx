import { Command, Flags } from "@oclif/core";
import { Box, render, Text } from "ink";
import { generateControlToken } from "../cli/control-token.js";
import { resolvePort } from "../cli/detect-port.js";
import { Header } from "../cli/header.js";
import { resolveSkybridgeConfig } from "../cli/resolve-skybridge-config.js";
import { runPlain } from "../cli/run-plain.js";
import { startTunnelControlServer } from "../cli/tunnel-control-server.js";
import { useMessages } from "../cli/use-messages.js";
import { CRASH_MESSAGE, useNodemon } from "../cli/use-nodemon.js";
import { useOpenBrowser } from "../cli/use-open-browser.js";
import { useTunnel } from "../cli/use-tunnel.js";
import { useTypeScriptCheck } from "../cli/use-typescript-check.js";
import { scanAndWriteViewsDts } from "../views/index.js";

export default class Dev extends Command {
  static override description = "Start development server";
  static override examples = ["skybridge"];
  static override flags = {
    port: Flags.integer({
      char: "p",
      description: "Port to run the server on",
      min: 1,
    }),
    tunnel: Flags.boolean({
      description: "Open an Alpic tunnel for remote testing",
      default: false,
    }),
    open: Flags.boolean({
      description: "Open DevTools in the browser when the server is ready",
      default: process.env.SKYBRIDGE_OPEN !== "false",
      allowNo: true,
    }),
    verbose: Flags.boolean({
      char: "v",
      description: "Show tunnel logs",
      default: false,
    }),
    plain: Flags.boolean({
      description:
        "Disable the interactive UI and stream raw server logs to stdout, so you can pipe them through a formatter (e.g. `skybridge dev --plain | bunyan`).",
      default: false,
    }),
  };

  public async run(): Promise<void> {
    const { flags } = await this.parse(Dev);

    // Generate .skybridge/views.d.ts before render() spawns `tsc --noEmit
    // --watch`. Vite's plugin config hook writes the same file when nodemon
    // boots the server, but tsc starts in parallel — if .skybridge/ doesn't
    // exist at tsc startup, its watcher never picks up the late-created file
    // and the dev UI reports phantom TS errors forever.
    const root = process.cwd();
    try {
      scanAndWriteViewsDts(root, (await resolveSkybridgeConfig(root)).viewsDir);
    } catch {
      // Best-effort: if the scan fails (e.g. broken vite config, duplicate
      // view names) tsc may show phantom errors, but the dev server should
      // still start so the developer can fix the underlying issue.
    }

    const { port, fallback, envWarning } = await resolvePort(flags.port);
    if (envWarning) {
      this.warn(envWarning);
    }

    // Shared by the cli, the dev server and its control routes. Reuses a
    // pinned value so the DevTools dev workflow can set the same token.
    const controlToken =
      process.env.__SKYBRIDGE_CONTROL_TOKEN || generateControlToken();

    const {
      port: controlPort,
      manager: tunnelManager,
      close: closeTunnelControl,
    } = await startTunnelControlServer(() => port, { token: controlToken });

    const env = {
      ...process.env,
      __PORT: String(port),
      __TUNNEL_CONTROL_PORT: String(controlPort),
      __SKYBRIDGE_CONTROL_TOKEN: controlToken,
    };

    if (flags.plain) {
      const teardown = runPlain({
        env,
        port,
        fallback,
        version: this.config.version,
        tunnel: flags.tunnel,
        tunnelManager,
      });

      // Synchronous-first shutdown: kill the alpic subprocess up front so we
      // can't leave it orphaned even if another SIGINT listener (e.g.
      // nodemon's) exits the process before our async cleanup completes.
      const shutdown = (code: number) => () => {
        tunnelManager.stop();
        teardown();
        void closeTunnelControl()
          .catch((err) => {
            console.error("Failed to close tunnel control server", err);
          })
          .finally(() => {
            process.exit(code);
          });
      };
      process.once("SIGINT", shutdown(130));
      process.once("SIGTERM", shutdown(143));
      return;
    }

    const App = () => {
      const tsErrors = useTypeScriptCheck();
      const [messages, pushMessage] = useMessages();
      const crashed = useNodemon(env, pushMessage);
      useOpenBrowser(port, flags.open);
      const tunnelState = useTunnel(
        port,
        controlToken,
        pushMessage,
        flags.verbose,
        flags.tunnel,
      );

      return (
        <Box flexDirection="column" padding={1} marginLeft={1}>
          <Header version={this.config.version} />

          {crashed ? (
            <Box marginBottom={1}>
              <Text color="red">{CRASH_MESSAGE}</Text>
            </Box>
          ) : (
            <>
              <Box>
                <Text>🏠{"  "}</Text>
                {fallback ? (
                  <Text color="yellow">3000 in use, running on </Text>
                ) : (
                  <Text>Running on </Text>
                )}
                <Text color="green">{`http://localhost:${port}/mcp`}</Text>
              </Box>
              <Box marginBottom={1}>
                <Text color="#20a832">→{"  "}</Text>
                <Text color="white" bold>
                  Test locally with DevTools:{" "}
                </Text>
                <Text color="green">{`http://localhost:${port}/`}</Text>
              </Box>
            </>
          )}

          {tunnelState.status === "idle" && (
            <Box>
              <Text>🌍{"  "}</Text>
              <Text>Get a public URL and LLM Playground access with </Text>
              <Text color="cyan" bold>
                --tunnel
              </Text>
              <Text>.</Text>
            </Box>
          )}
          {tunnelState.status === "starting" && (
            <Box>
              <Text>🌍{"  "}</Text>
              <Text color="yellow">{tunnelState.message}</Text>
            </Box>
          )}
          {tunnelState.status === "connected" && !crashed && (
            <Box flexDirection="column" marginBottom={1}>
              <Box>
                <Text>🌍{"  "}</Text>
                <Text>Exposed on </Text>
                <Text color="green">{`${tunnelState.url}/mcp`}</Text>
              </Box>
              <Box>
                <Text color="#20a832">→{"  "}</Text>
                <Text color="white" bold>
                  Test with an LLM on Playground:{" "}
                </Text>
                <Text color="green">{`${tunnelState.url}/try`}</Text>
              </Box>
            </Box>
          )}
          {tunnelState.status === "error" && (
            <Box flexDirection="column" marginBottom={1}>
              <Box>
                <Text>🌍{"  "}</Text>
                <Text color="red">
                  Cannot open tunnel: {tunnelState.message}
                </Text>
              </Box>
              <Box>
                <Text color="#20a832">→{"  "}</Text>
                <Text color="red">{`Try manually: npx alpic tunnel --port ${port}`}</Text>
              </Box>
            </Box>
          )}

          <Box>
            <Text>🛟{"  "}</Text>
            <Text>Need help? Reach us on </Text>
            <Text color="white" underline>
              https://discord.alpic.ai
            </Text>
          </Box>

          {tsErrors.length > 0 && (
            <Box marginTop={1} flexDirection="column">
              <Text color="red" bold>
                ⚠️ TypeScript errors found:
              </Text>
              {tsErrors.map((error) => (
                <Box
                  key={`${error.file}:${error.line}:${error.col}`}
                  marginLeft={2}
                  flexDirection="column"
                >
                  <Box>
                    <Text color="white">{error.file}</Text>
                    <Text color="grey">
                      ({error.line},{error.col}):{" "}
                    </Text>
                  </Box>
                  <Box marginLeft={2}>
                    <Text color="red">{error.message}</Text>
                  </Box>
                </Box>
              ))}
            </Box>
          )}
          {messages.length > 0 && (
            <Box marginTop={1} flexDirection="column">
              <Text color="white" bold>
                Logs:
              </Text>
              {messages.map((message) => (
                <Box key={message.id} marginLeft={2}>
                  {message.type === "restart" ? (
                    <>
                      <Text color="green">✓{"  "}</Text>
                      <Text color="white">{message.text}</Text>
                    </>
                  ) : message.type === "error" ? (
                    <Text color="red">{message.text}</Text>
                  ) : (
                    <Text>{message.text}</Text>
                  )}
                </Box>
              ))}
            </Box>
          )}
        </Box>
      );
    };

    // Note: `exitOnCtrlC: false` because we own SIGINT below to guarantee
    // alpic gets killed before we exit. If anything ever calls `useInput` or
    // puts stdin into raw mode, also wire an explicit `\x03` keypress to the
    // shutdown function — Ink will otherwise swallow Ctrl-C without ever
    // delivering SIGINT.
    const ink = render(<App />, { exitOnCtrlC: false, patchConsole: true });

    // Synchronous-first shutdown: kill the alpic subprocess up front so we
    // can't leave it orphaned even if another SIGINT listener (e.g. nodemon's)
    // exits the process before our async cleanup completes.
    const shutdown = (code: number) => () => {
      tunnelManager.stop();
      void closeTunnelControl()
        .catch((err) => {
          console.error("Failed to close tunnel control server", err);
        })
        .finally(() => {
          ink.unmount();
          process.exit(code);
        });
    };
    process.once("SIGINT", shutdown(130));
    process.once("SIGTERM", shutdown(143));
  }
}
