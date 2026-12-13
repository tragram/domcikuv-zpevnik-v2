import { useEffect } from "react";

/**
 * Re-themes the page around an external source's brand color while the
 * calling component is mounted, by overriding `--brand` (see main.css: the
 * whole palette, light/dark/high contrast, is derived from it). The color is
 * used as the primary as-is, so it must be pre-normalized to the default
 * brand's lightness and chroma (see SOURCE_COLORS in songData.ts).
 *
 * It is set on <body> rather than a view element so that menus, popovers and
 * dialogs (portaled into <body>) pick the theme up too. Passing `undefined`
 * leaves the default theme untouched.
 */
export function useSourceTheme(color: string | undefined) {
  useEffect(() => {
    if (!color) return;
    const body = document.body;
    body.style.setProperty("--brand", color);
    return () => {
      body.style.removeProperty("--brand");
    };
  }, [color]);
}
