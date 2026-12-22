# Fetch and render data

- Fetch structured data and render with custom UI → `view`
- Fetch textual data or trigger actions → `tool`
- Tool can be triggered by user interaction within a view UI

## Project Structure

```
my-app/
├── src/
│   ├── server.ts         # Skybridge app: tool + view registration in `handler`
│   ├── index.ts          # runs the app
│   ├── helpers.ts        # Type-safe hooks via generateHelpers
│   ├── index.css         # Global CSS, must be imported in every view
│   └── views/            # React components (filename = view component name)
│       └── search-flights.tsx
└── package.json
```

**Naming convention**: View filename must match the `view.component` name using kebab-case.
`search_flights` → register with `view.component: "search-flights"` → file `views/search-flights.tsx`

## Server Handlers

Output:
- **`structuredContent`**: concise JSON the view uses and the model reads. Include only what the model should see.
- **`content`** (optional): concise narration (Markdown or plaintext) shown to the LLM.
- **`_meta`** (optional): additional details or display-only content kept out of the model's direct context, such as large payloads or image URLs. The view can selectively expose relevant parts through `data-llm`. `_meta` is delivered to the client, so never put server secrets in it.

Keep these channels complementary. Avoid copying the same payload into `content`, `structuredContent`, view state, and `data-llm`. A short status in `content` may summarize the result, while `structuredContent` carries the fields useful to the model immediately and `_meta` carries additional details or display-only content intentionally omitted from its direct context.

Annotations (set `true` when):
- **`readOnlyHint`**: only reads data, no side effects
- **`openWorldHint`**: publishes content or reaches outside user's account
- **`destructiveHint`**: deletes or overwrites user data

**Example**:

- src/server.ts
```typescript
import { Skybridge } from "skybridge/server";
import { z } from "zod";

export const app = new Skybridge({
  name: "my-app",
  version: "0.0.1",
  handler: (server) =>
    server
      .registerTool(
        {
          name: "search-flights",
          description: "Search for flights",
          inputSchema: { destination: z.string(), dates: z.string() },
          annotations: { readOnlyHint: true, openWorldHint: false, destructiveHint: false },
          view: {
            component: "search-flights",
            description: "Flight results",
          },
        },
        async ({ destination, dates }) => {
          const flights = await fetchFlights(destination, dates);
          const structuredContent = { flights: [] };
          const _meta = { images: [] }
          for (const { id, departureTime, price, airlineLogo } of flights) {
            structuredContent.flights.push({ id, departureTime, price });
            _meta.images.push(airlineLogo);
          }
          return {
            structuredContent,
            content: [{ type: "text", text: `Found ${flights.length} flights.` }],
            _meta // mind the underscore prefix
          };
        }
      )
      .registerTool(
        {
          name: "book-flight",
          description: "Book a flight",
          inputSchema: { flightId: z.string() },
          annotations: { readOnlyHint: false, openWorldHint: false, destructiveHint: false },
        },
        async ({ flightId }) => {
          const confirmationId = await bookFlight(flightId);
          return {
            structuredContent: { confirmationId },
            content: [{ type: "text", text: `Flight booked. Confirmation: ${confirmationId}` }],
          };
        }
      ),
});

export type AppType = typeof app;
```

- src/index.ts
```typescript
import { app } from "./server.js";

export default await app.run();
```

The `handler` runs on every request: keep it to registration and return the chain (that return carries the tool types into `AppType`). Anything expensive goes in the `setup` field, whose awaited result is the handler's second argument. With dozens of tools or large schemas, define the `inputSchema` and `outputSchema` shapes at module level so they are not rebuilt on every request.

## UI Components

- generate type-safe hooks with `generateHelpers`
- `useToolInfo`: access view input/output
- `useCallTool`: trigger tool from UI

**Example**:

- src/helpers.ts
```typescript
import { generateHelpers } from "skybridge/web";
import type { AppType } from "./server.js";

export const { useToolInfo, useCallTool } = generateHelpers<AppType>();
```

- src/views/search-flights.tsx
```tsx
import "@/index.css";
import { useToolInfo, useCallTool } from "../helpers.js";

export default function SearchFlights() {
  const { input, output, isPending, responseMetadata } = useToolInfo<"search-flights">();
  const {
    callTool, // returns void, use `data` to get the actual output
    data: bookFlightOutput,
    isPending: isBooking,
    isSuccess: isBooked,
  } = useCallTool("book-flight");

  if (isPending) {
    return <div>Searching flights to {input?.destination}...</div>;
  }

  if (isBooked) {
    return <div>Booked! Confirmation: {bookFlightOutput.structuredContent.confirmationId}</div>;
  }

  return (
    <div>
      <h2>Flights to {input.destination}</h2>
      <ul>
        {output.flights.map((flight, i) => (
          <li key={i}>
            <img src={responseMetadata.images[i]} />
            {flight.departureTime} - ${flight.price}
            <button
              onClick={() => callTool({ flightId: flight.id })}
              disabled={isBooking}
            >
              {isBooking ? "Booking..." : "Book"}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
```
