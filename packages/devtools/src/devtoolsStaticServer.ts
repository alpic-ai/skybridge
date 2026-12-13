import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express, { type Request, type Router } from "express";
import { createControlGuard, isLocalRequest } from "./control-auth.js";
import { createDeployRouter } from "./deploy-router.js";

type PackageManager = "pnpm" | "npm" | "yarn" | "bun";

const detectPackageManager = (): PackageManager => {
  const userAgent = process.env.npm_config_user_agent ?? "";
  if (userAgent.startsWith("pnpm")) {
    return "pnpm";
  }
  if (userAgent.startsWith("yarn")) {
    return "yarn";
  }
  if (userAgent.startsWith("bun")) {
    return "bun";
  }
  return "npm";
};

const escapeHtmlAttribute = (value: string): string =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

/**
 * Serve the built devtools React app
 * This router serves static files from the devtools's dist directory.
 *
 * It should be installed at the application root, like so:
 *
 *  const app = express();
 *
 * if (env.NODE_ENV !== "production") {
 *   app.use(await devtoolsStaticServer({ controlToken }));
 *   app.use(await viewsDevServer());
 *                     ^^^^^^^^ Make sure to install the devtoolsStaticServer before the viewsDevServer
 * }
 *
 * `controlToken` guards the `/__skybridge/deploy` control routes and is handed
 * to the DevTools page on local requests only. When omitted, a random token is
 * generated for this router.
 */
export const devtoolsStaticServer = async (
  options: { controlToken?: string } = {},
): Promise<Router> => {
  const router = express.Router();

  const distDir = path.dirname(fileURLToPath(import.meta.url));
  const controlToken =
    options.controlToken ?? randomBytes(32).toString("base64url");

  router.get("/__skybridge/devtools/project", (_req, res) => {
    res.json({ packageManager: detectPackageManager() });
  });
  router.use("/__skybridge/deploy", createControlGuard(controlToken));
  router.use(createDeployRouter());

  // The page carries the control token, so it is never served by
  // express.static and is never cached. Non-local requests (e.g. through the
  // tunnel) get the page without the token. So do requests with an Origin
  // header: a cross-origin fetch always sends one, while opening DevTools (a
  // navigation) does not. CORS headers are removed too, in case app code
  // mounted cors() for every path ahead of DevTools.
  const serveIndex = async (req: Request, res: express.Response) => {
    let html = await readFile(path.join(distDir, "index.html"), "utf8");
    for (const name of res.getHeaderNames()) {
      if (name.startsWith("access-control-allow-")) {
        res.removeHeader(name);
      }
    }
    if (isLocalRequest(req) && req.headers.origin === undefined) {
      html = html.replace(
        "</head>",
        `<meta name="skybridge-control-token" content="${escapeHtmlAttribute(controlToken)}" /></head>`,
      );
    }
    res.setHeader("Cache-Control", "no-store");
    res.type("html").send(html);
  };
  router.get(["/", "/index.html"], (req, res, next) => {
    serveIndex(req, res).catch(next);
  });
  router.use(express.static(distDir, { index: false }));

  return router;
};
