import type { Plugin } from "vite";

/** Answers /__dev/* for the /dev page (see dev-tools-api.ts). Dev server only. */
export function devTools(): Plugin {
  return {
    name: "dev-tools-api",
    apply: "serve",
    enforce: "pre",
    configureServer(server) {
      server.middlewares.use("/__dev", (req, res) => {
        // Loaded on request instead of imported: anything vite.config.ts imports
        // restarts the dev server when edited, and this uses musicTypes.ts & co.
        server
          .ssrLoadModule("/scripts/dev/dev-tools-api.ts")
          .then(({ createDevToolsApi }) =>
            createDevToolsApi({ reviewFile: process.env.SONG_REVIEW_FILE || undefined })(req, res))
          .catch((error: unknown) => {
            console.error("Dev tools:", error);
            res.statusCode = 500;
            res.end(JSON.stringify({ error: "The dev tools failed to load; see the dev server's output." }));
          });
      });
    },
  };
}
