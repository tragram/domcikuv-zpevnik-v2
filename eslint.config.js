import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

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
