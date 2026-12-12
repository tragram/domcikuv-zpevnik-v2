/// <reference types="vite/client" />
declare const __APP_VERSION__: string;

// Lingui catalogs, compiled on import by @lingui/vite-plugin.
declare module "*.po" {
  import type { Messages } from "@lingui/core";
  export const messages: Messages;
}