/// <reference types="vitest/config" />
import { defineConfig, type PluginOption } from "vite";
import react from "@vitejs/plugin-react";
import { cloudflare } from "@cloudflare/vite-plugin";
import { TanStackRouterVite } from "@tanstack/router-plugin/vite";
import copy from "rollup-plugin-copy";
import tailwindcss from "@tailwindcss/vite";
import tsConfigPaths from "vite-tsconfig-paths";
import { VitePWA } from "vite-plugin-pwa";
import checker from "vite-plugin-checker";
import { visualizer } from "rollup-plugin-visualizer";
import { lingui } from "@lingui/vite-plugin";
import { execSync } from "child_process";
import { devTools } from "./scripts/dev/dev-tools";
import { retireServiceWorker } from "./scripts/dev/retire-service-worker";

// Generate YYYY.MM.DD
const d = new Date();
const calver = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;

let uniqueId = "dev";
try {
  uniqueId =
    process.env.CF_PAGES_COMMIT_SHA?.slice(0, 7) ||
    execSync("git rev-parse --short HEAD").toString().trim();
} catch {
  // Fallback for environments without git
}
const finalVersion = `${calver}-${uniqueId}`;

export default defineConfig(({ mode }) => {
  const isTest = process.env.VITEST !== undefined || mode === "test";
  return {
    define: { __APP_VERSION__: JSON.stringify(finalVersion) },
    test: { setupFiles: ["./src/web/lib/test-setup.ts"] },
    plugins: [
      retireServiceWorker(),
      devTools(),
      tsConfigPaths({
        projects: ["./tsconfig.json"],
      }),
      TanStackRouterVite({
        target: "react",
        // The code it adds for hot reloading breaks importing a page in a test.
        autoCodeSplitting: !isTest,
        routesDirectory: "src/web/routes",
        generatedRouteTree: "src/web/routeTree.gen.ts",
        routeFileIgnorePattern: "\\.test\\.tsx?$",
      }),
      react(),
      // Compiles .po catalogs on import and transforms the t``/<Trans> macros.
      // Production builds fail if any Czech translation is missing.
      lingui({
        macroTransform: true,
        failOnMissing: mode === "production" && !isTest,
      }),
      checker({
        typescript: {
          tsconfigPath: "./tsconfig.json",
          buildMode: true,
        },
        enableBuild: process.env.CI ? false : true,
      }),
      !isTest && cloudflare(),
      tailwindcss(),
      !isTest &&
        (copy({
          flatten: false,
          targets: [
            { src: "songs/*/*/{full,thumbnail}/*.webp", dest: "dist/client/songs" },
            { src: "songs/*/*/thumbnail/*.webp", dest: "dist/client/songs/illustrations" }, // D1 cutover
            { src: "src/assets/*", dest: "dist/client" },
          ],
          hook: "writeBundle",
        }) as PluginOption),
      // Bundle-size treemap: ANALYZE=1 pnpm build, then open bundle-stats.html
      // (cast: visualizer types against its own rollup copy, not vite's)
      !!process.env.ANALYZE &&
        (visualizer({
          filename: "bundle-stats.html",
          template: "treemap",
          gzipSize: true,
        }) as PluginOption),
      !!process.env.ANALYZE &&
        (visualizer({
          filename: "bundle-stats.json",
          template: "raw-data",
        }) as PluginOption),
      !isTest &&
        VitePWA({
          injectRegister: false,
          strategies: "injectManifest",
          srcDir: "src/web",
          filename: "sw.ts",
          manifest: false,
          injectManifest: {
            globDirectory: "dist/client/",
            globIgnores: ["screenshots/**"],
            globPatterns: [
              "**/*.{js,css,ico,png,svg,woff,woff2}",
              "songs/*/*/thumbnail/*.webp",
              "site.webmanifest",
            ],
          },
          devOptions: {
            enabled: false,
            type: "module",
            navigateFallback: "/",
          },
        }),
    ].filter(Boolean),
    build: {
      rollupOptions: {
        treeshake: {
          // jspdf is only imported by chordsheetjs's PdfFormatter, which we
          // never use. It doesn't declare `sideEffects` in its package.json,
          // so rollup keeps it (plus pako/fflate/fast-png, ~480 KB) for its
          // potential import side effects. Declare it side-effect-free so the
          // unused import is dropped. If PdfFormatter is ever used, jspdf is
          // bundled again automatically.
          moduleSideEffects: (id) => !id.includes("node_modules/jspdf"),
        },
      },
    },
    preview: {
      port: 5173,
    },
  };
});
