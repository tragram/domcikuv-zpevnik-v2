/**
 * The unsaved theme edits, shared by the Theme and Colors tabs of /dev and
 * kept across reloads (every save to main.css may cause one).
 */
import { useEffect } from "react";
import { THEME_BLOCK } from "src/lib/contracts/theme-css";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { devRequest } from "../api";
import {
  dropSaved, editedTokens, noOverrides, rawTokens, readThemeBlocks, toCssEdits,
  type Blocks, type Mode, type Overrides, type ThemeEdits, type Values,
} from "./tokens";

/** Another theme color for one kind of element: a change of the code, not of main.css. */
export type PartEdit = {
  mode: Mode;
  /** CSS that finds the elements in the app. */
  selector: string;
  property: string;
  /** What it is, for people: "Text of FancySwitch". */
  label: string;
  /** A variable. */
  from: string;
  /** Any CSS color. */
  to: string;
};
type Snapshot = ThemeEdits & { parts: PartEdit[] };
/** Whole themes and not just the edits, so that saving another one does not change them. */
type Variant = { id: number; brand: string; light: Values; dark: Values; contrast: Pick<Overrides, "high-contrast" | "dark high-contrast">; parts: PartEdit[] };

type ThemeStore = Snapshot & {
  blocks: Blocks;
  past: Snapshot[];
  future: Snapshot[];
  variants: Variant[];
  /** Colors kept for later use, the same for all modes. */
  own: string[];
  /** Remembers the current edits for undo; call it before a change. */
  checkpoint: () => void;
  undo: () => void;
  redo: () => void;
  setValue: (mode: Mode, name: string, value: string) => void;
  setBrand: (value: string | null) => void;
  setPart: (part: PartEdit) => void;
  removePart: (part: PartEdit) => void;
  resetAll: () => void;
  keepVariant: () => void;
  useVariant: (variant: Variant) => void;
  removeVariant: (id: number) => void;
  addOwn: (color: string) => void;
  removeOwn: (color: string) => void;
  save: () => Promise<void>;
  reread: () => void;
};

const snapshot = ({ brand, overrides, parts }: Snapshot): Snapshot => ({ brand, overrides, parts });
const isSame = (a: Snapshot, b: Snapshot) => a.brand === b.brand && a.overrides === b.overrides && a.parts === b.parts;
const isSamePart = (a: PartEdit, b: PartEdit) => a.mode === b.mode && a.selector === b.selector && a.property === b.property;
const mainBrand = (blocks: Blocks) => blocks[THEME_BLOCK.root]?.["--brand"] ?? "";

export const useThemeStore = create<ThemeStore>()(
  persist(
    (set, get) => {
      const travel = (from: "past" | "future", to: "past" | "future") => {
        const now = snapshot(get());
        const stack = [...get()[from]];
        // Checkpoints that nothing followed are skipped.
        while (stack.length && isSame(stack[stack.length - 1], now)) stack.pop();
        const target = stack.pop();
        set({ [from]: stack, ...(target ? { ...target, [to]: [...get()[to], now] } : {}) });
      };
      return {
        brand: null,
        overrides: noOverrides(),
        parts: [],
        blocks: readThemeBlocks(),
        past: [],
        future: [],
        variants: [],
        own: [],
        checkpoint: () => {
          const { past } = get();
          const now = snapshot(get());
          if (!past.length || !isSame(past[past.length - 1], now)) set({ past: [...past.slice(-99), now] });
        },
        undo: () => travel("past", "future"),
        redo: () => travel("future", "past"),
        setValue: (mode, name, value) => {
          if (name === "--brand") return get().setBrand(value);
          const { [name]: _, ...others } = get().overrides[mode];
          const isSaved = value === rawTokens(get().blocks, mode)[name];
          set({ overrides: { ...get().overrides, [mode]: isSaved ? others : { ...others, [name]: value } }, future: [] });
        },
        setBrand: (value) => set({ brand: value === mainBrand(get().blocks) ? null : value, future: [] }),
        setPart: (part) => {
          const others = get().parts.filter((p) => !isSamePart(p, part));
          set({ parts: part.to === `var(${part.from})` ? others : [...others, part], future: [] });
        },
        removePart: (part) => set({ parts: get().parts.filter((p) => !isSamePart(p, part)), future: [] }),
        resetAll: () => {
          get().checkpoint();
          set({ brand: null, overrides: noOverrides(), parts: [], future: [] });
        },
        keepVariant: () => {
          const { blocks, brand, overrides, parts, variants } = get();
          const full = (mode: Mode) => editedTokens(blocks, { brand, overrides }, mode);
          set({
            variants: [...variants, {
              id: Math.max(0, ...variants.map((v) => v.id)) + 1,
              brand: brand ?? mainBrand(blocks),
              light: full("light"),
              dark: full("dark"),
              contrast: { "high-contrast": overrides["high-contrast"], "dark high-contrast": overrides["dark high-contrast"] },
              parts,
            }],
          });
        },
        useVariant: ({ brand, light, dark, contrast, parts }) => {
          const { blocks, checkpoint } = get();
          checkpoint();
          const without = ({ "--brand": _, ...values }: Values) => values;
          set({
            brand: brand === mainBrand(blocks) ? null : brand,
            overrides: dropSaved(blocks, { light: without(light), dark: without(dark), ...contrast }),
            parts,
            future: [],
          });
        },
        removeVariant: (id) => set({ variants: get().variants.filter((v) => v.id !== id) }),
        addOwn: (color) => set({ own: [...get().own.filter((c) => c !== color), color] }),
        removeOwn: (color) => set({ own: get().own.filter((c) => c !== color) }),
        save: async () => {
          await devRequest("/main-css", { edits: toCssEdits(get().blocks, get()) });
          // The edits stay until the new stylesheet is loaded. Undo only knows edits, not the file.
          set({ past: [], future: [] });
        },
        reread: () => {
          const { blocks: old, brand, overrides } = get();
          const read = readThemeBlocks();
          const blocks = JSON.stringify(read) === JSON.stringify(old) ? old : read;
          const left = dropSaved(blocks, overrides);
          const isBrandSaved = brand === mainBrand(blocks);
          // Other styles are added to the page all the time: most calls change nothing.
          if (blocks === old && !isBrandSaved && JSON.stringify(left) === JSON.stringify(overrides)) return;
          set({ blocks, brand: isBrandSaved ? null : brand, overrides: left });
        },
      };
    },
    {
      name: "dev-theme-edits",
      partialize: ({ brand, overrides, parts, variants, own }) => ({ brand, overrides, parts, variants, own }),
      version: 2,
    },
  ),
);

/** Follows main.css, changed by saving here or in an editor, and drops the edits that are in it now. */
export function useWatchMainCss() {
  useEffect(() => {
    const { reread } = useThemeStore.getState();
    reread();
    // Vite swaps the text of its <style> element. Not vite:afterUpdate: main.css
    // is also imported by the Colors tab as text, so that module is replaced in
    // the same update, which removes its listeners before the event.
    const observer = new MutationObserver(reread);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, []);
}
