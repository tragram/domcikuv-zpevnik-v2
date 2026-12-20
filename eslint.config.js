import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import pluginLingui from "eslint-plugin-lingui";
import tseslint from "typescript-eslint";

// ─── i18n ──────────────────────────────────────────────────────────────────
// Files whose UI text has been converted to Lingui. Here, a bare English string
// is an error: wrap it in <Trans> or t``. Add files/folders as they are
// converted; the goal is all of src/web except the admin dashboard.
// The whole web UI is translated (English + Czech)…
const translatedFiles = ["src/web/**/*.{ts,tsx}"];
// …except: the admin dashboard (English-only by decision), ChordPro parsing
// (directive syntax, and parser warnings meant for song editors), and tests.
const untranslatedFiles = [
  "**/*.test.*",
  "src/web/features/AdminDashboard/**",
  "src/web/routes/admin.tsx",
  "src/web/services/admin-hooks.ts",
  "src/web/components/ui/sidebar.tsx", // only used by the admin dashboard
  // Dev-only colour tuning page, 404 in production.
  "src/web/features/Swatches/**",
  "src/web/routes/swatches.tsx",
  "src/web/sw.ts", // no catalogs in the service worker; its one page is bilingual inline
  // Language names and switch prompts are written in their own language.
  "src/web/lib/i18n.ts",
  "src/web/features/SongView/utils/!(versionDetails).ts",
  "src/web/features/SongView/utils/postProcessing/*.ts",
];

export default tseslint.config(
  { ignores: ["dist", "worker-configuration.d.ts"] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": [
        "warn",
        { allowConstantExport: true },
      ],
      '@typescript-eslint/no-unused-vars': [
        'warn',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ]
    },
  },
  {
    files: ["src/web/**/*.{ts,tsx}"],
    ...pluginLingui.configs["flat/recommended"],
  },
  {
    files: translatedFiles,
    ignores: untranslatedFiles,
    plugins: { lingui: pluginLingui },
    rules: {
      "lingui/no-unlocalized-strings": [
        "error",
        {
          ignore: [
            // Identifier-like values: "dark", "dateAdded", "search-mobile", URLs
            "^(?![A-Z])\\S+$",
            // ChordPro directives: "{start_of_chorus}\n"
            "^\\{",
            // Constants and abbreviations: "XL", "PROD"
            "^[A-Z0-9_-]+$",
            // Note names: "C#", "Es", "Bb", "Fis"
            "^[A-H](#|b|s|es|is)?(m|mi|min)?$",
            // React directive in shadcn components
            "^use client$",
          ],
          ignoreNames: [
            // Class names (className, contentClass, class) and CSS properties
            { regex: { pattern: "(^class$|class(name)?$)", flags: "i" } },
            { regex: { pattern: "^(background|padding|margin|border|color|font|outline)" } },
            { regex: { pattern: "^[A-Z0-9_-]+$" } },
            "styleName", "src", "srcSet", "type", "id", "width", "height",
            "displayName", "variant", "size", "side", "align", "to", "href",
            "key", "name", "storageKey",
            "panelId", "defaultTheme", "htmlFor", "autoComplete", "transformOrigin",
            // HTTP headers
            "Content-Type", "Cache-Control",
          ],
          ignoreFunctions: [
            "cn", "clsx", "cva", "console.*", "Error", "*.addEventListener",
            "*.removeEventListener", "*.getItem", "*.setItem", "*.removeItem",
            "useLocalStorageState", "document.*", "*.includes", "*.startsWith",
            "*.endsWith", "*.split", "*.test", "useMediaQuery", "*.matchMedia",
            "*.querySelector", "*.querySelectorAll", "*.getElementById",
          ],
        },
      ],
    },
  },
  // ─── Layer boundaries ──────────────────────────────────────────────────────
  // src/lib    shared kernel: DB schema, contracts (API/session schemas and
  //            types), music/song domain logic. Depends on neither side.
  // src/web    browser SPA. May reach the worker only through the typed
  //            Hono RPC client (src/worker/api-client).
  // src/worker Cloudflare Worker. Never depends on the web app.
  // Cross-area imports use the `src/...` alias; `~/` is for web-internal ones.
  {
    files: ["src/lib/**/*.ts"],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/web/**", "**/worker/**", "~/*"],
              message:
                "src/lib is shared by the web app, the worker and scripts, so it must not import from either side. Move the needed code into src/lib.",
            },
          ],
        },
      ],
    },
  },
  {
    // Even type-only imports are banned: they couple the UI to the worker's
    // internal file layout. Request/response types belong in src/lib/contracts.
    files: ["src/web/**/*.{ts,tsx}"],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/worker/**", "!**/worker/api-client"],
              message:
                "Web code may import from the worker only via src/worker/api-client. Shared schemas and types belong in src/lib/contracts.",
            },
            {
              group: ["~/..*", "../**/worker/**"],
              message: "Import other areas via the `src/...` alias.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/worker/**/*.ts"],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/web/**", "~/*"],
              message:
                "Worker code must not import web modules. Move shared code to src/lib.",
            },
            {
              group: ["../**/lib/**"],
              message: "Import src/lib via the `src/lib/...` alias.",
            },
          ],
        },
      ],
    },
  },
);
