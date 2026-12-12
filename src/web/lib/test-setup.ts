// Vitest setup (vite.config.ts → test.setupFiles). Activates English so code
// that calls Lingui's t``/msg`` outside React works in every test, and
// assertions can match the English source text.
import { i18n } from "./i18n";

i18n.activate("en");
