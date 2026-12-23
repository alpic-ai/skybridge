# @skybridge/renderer

React components that render MCP Apps and ChatGPT apps views the way ChatGPT and Claude do. Skybridge devtools is built on them.

- `AppView` loads a view's HTML in an iframe and acts as its host: it injects `window.openai` and answers the MCP Apps protocol (`ui/initialize`, `tools/call`, `ui/request-display-mode`…).
- `ChatgptShell`, `ClaudeShell` and `PhoneFrame` draw the chat around it.
- `createHost` is the same host without React.

## Usage

```tsx
import { AppView, ChatgptShell, type HostSettings } from "@skybridge/renderer";

const settings: HostSettings = {
  host: "chatgpt",
  theme: "light",
  locale: "en-US",
  displayMode,
  maxHeight: undefined,
  safeArea: { insets: { top: 0, right: 0, bottom: 0, left: 0 } },
  userAgent: { device: { type: "desktop" }, capabilities: { hover: true, touch: false } },
};

<ChatgptShell theme="light" displayMode={displayMode} device="desktop" onDisplayModeChange={setDisplayMode}>
  <AppView
    html={resource.contents[0].text}
    viewMeta={resource.contents[0]._meta}
    settings={settings}
    toolInput={args}
    toolOutput={result.structuredContent}
    toolResponseMetadata={result._meta}
    callTool={(name, args) => callTool(name, args)}
    readResource={(params) => client.readResource(params)}
    onDisplayModeChange={setDisplayMode}
  />
</ChatgptShell>
```

`html` and `viewMeta` come from reading the tool's UI resource (`_meta.ui.resourceUri`). `callTool` resolves to skybridge's `CallToolResponse` (`{ content, structuredContent, isError, meta }`). Pass `fill` to make the view fill its parent, as in fullscreen.

Pass `appName` and `appIconUrl` to show the app's identity in the chat, and the view's `preferredDisplayMode` (from its `openai/ui` metadata) to `ChatgptShell`: on mobile, a view that prefers fullscreen shows as an "Open" button until it is opened.

The shells fill the conversation with placeholders. Pass `before` and `after` to show your own messages around the view instead. Keep the same shell mounted when the display mode changes, so the view keeps its state.

Inline, a shell grows with its content when its parent has no fixed height, and scrolls otherwise. Fullscreen needs a parent with a fixed height.

## Forms

`ClaudeForm` and `ChatgptForm` draw the native forms the hosts show when the model asks the user for information. Both take the same questions, in the format of Claude's `AskUserQuestion` tool:

```tsx
const form = {
  title: "Your quote",
  questions: [
    { kind: "choice", question: "Do you rent or own?", options: [{ label: "Rent" }, { label: "Own" }] },
    { kind: "number", question: "How many rooms?", min: 1, max: 12, defaultValue: 3 },
    { kind: "text", question: "What is the address?", placeholder: "12 Example Street" },
  ],
} satisfies Pick<FormProps, "title" | "questions">;

<ClaudeShell {...shellProps} before={<ClaudeForm theme="light" {...form} />}>…</ClaudeShell>
<ChatgptShell {...shellProps} before={<ChatgptForm theme="light" submitLabel="Get my price" {...form} />}>…</ChatgptShell>
```

Pass `answers`, keyed by question, to show an answered form: Claude replaces the form with a recap, ChatGPT keeps it filled in. `onSubmit` receives the answers. ChatGPT also sends them as a user message, which is up to you to render.

`ChatgptForm` shows a single choice as radios up to four options, and as a dropdown beyond that.

Like Claude, `ClaudeForm` takes numbers as free text: it shows `min` and `max` but does not enforce them, and ignores `defaultValue`.

ChatGPT's model writes the layout of each form itself, so `ChatgptForm` is a typical one, not an exact copy.

## Styling

The shells and forms use Tailwind CSS v4 classes. Add the package to your sources:

```css
@source "../node_modules/@skybridge/renderer/dist/**/*.js";
```

## Security

The view runs in a same-origin iframe (`allow-scripts allow-same-origin`), so the host can inject `window.openai` and measure the view. Only render views from MCP servers you trust.
