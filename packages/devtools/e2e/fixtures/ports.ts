export const FIXTURE_PORT = 4101;
export const FIXTURE_AUTH_PORT = 4102;
export const FIXTURE_MIXED_AUTH_PORT = 4103;
export const DEVTOOLS_PORT = 5173;
export const DEVTOOLS_AUTH_PORT = 5174;
export const DEVTOOLS_MIXED_AUTH_PORT = 5175;

export const DEVTOOLS_AUTH_URL = `http://localhost:${DEVTOOLS_AUTH_PORT}`;
export const DEVTOOLS_MIXED_AUTH_URL = `http://localhost:${DEVTOOLS_MIXED_AUTH_PORT}`;

// The e2e DevTools run on Vite's dev server, which has no injected token:
// they use the dev-only VITE_SKYBRIDGE_CONTROL_TOKEN fallback instead.
export const E2E_CONTROL_TOKEN = "e2e-control-token";
