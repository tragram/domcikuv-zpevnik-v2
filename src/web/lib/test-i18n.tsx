import { I18nProvider } from "@lingui/react";
import type { ReactNode } from "react";
import { i18n } from "./i18n";

// Translated components need an I18nProvider (useLingui throws without one).
// English is activated for all tests in test-setup.ts.
export function withI18n(node: ReactNode) {
  return <I18nProvider i18n={i18n}>{node}</I18nProvider>;
}
