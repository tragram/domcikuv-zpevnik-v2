import { defineConfig } from "@lingui/conf";
import { formatter } from "@lingui/format-po";

// English text in the source is the message id; cs is the only translation.
// Workflow: wrap text in <Trans>/t``, run `pnpm run i18n:extract`, then fill
// the new entries in src/web/locales/cs/messages.po. See ARCHITECTURE.md.
export default defineConfig({
  sourceLocale: "en",
  locales: ["en", "cs"],
  catalogs: [
    {
      path: "<rootDir>/src/web/locales/{locale}/messages",
      include: ["<rootDir>/src/web"],
      exclude: ["**/*.test.*", "**/node_modules/**"],
    },
  ],
  // Without line numbers, catalogs change only when messages change, so the
  // CI "catalog is up to date" check doesn't fail on unrelated code moves.
  format: formatter({ lineNumbers: false }),
});
