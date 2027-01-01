import { create } from "zustand";
import { persist } from "zustand/middleware";
import { i18n } from "~/lib/i18n";

// Shared types across settings
export type FitScreenMode = "none" | "fitX" | "fitXY";
export type LayoutPreset = "compact" | "maximizeFontSize" | "custom";
export const isSmallScreen = () => {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(max-width: 768px)").matches;
};
// Separate interfaces for preset fields vs independent settings
export interface PresetSettings {
  fitScreenMode: FitScreenMode;
  repeatParts: boolean;
  repeatPartsChords: boolean;
}

export interface IndependentLayoutSettings {
  fontSize: number;
  multiColumns: boolean;
  smartColumns: boolean;
  compactInFullScreen: boolean;
  highContrast: boolean;
}

export interface LayoutSettings
  extends PresetSettings, IndependentLayoutSettings {}

export interface ChordSettings {
  showChords: boolean;
  czechChordNames: boolean;
  inlineChords: boolean;
  showInterludes: boolean;
  showStrumming: boolean;
}

// Constants and preset configurations
export const LAYOUT_PRESETS = {
  compact: {
    fitScreenMode: "fitXY" as FitScreenMode,
    repeatParts: false,
    repeatPartsChords: false,
  },
  maximizeFontSize: {
    fitScreenMode: "fitX" as FitScreenMode,
    repeatParts: true,
    repeatPartsChords: true,
  },
} as const;

const defaultIndependentSettings: IndependentLayoutSettings = isSmallScreen()
  ? {
      fontSize: 12,
      multiColumns: false,
      smartColumns: false,
      compactInFullScreen: false,
      highContrast: false,
    }
  : {
      fontSize: 12,
      multiColumns: true,
      smartColumns: true,
      compactInFullScreen: false,
      highContrast: false,
    };

const defaultPresetSettings: PresetSettings = isSmallScreen()
  ? LAYOUT_PRESETS.maximizeFontSize
  : LAYOUT_PRESETS.compact;

// Function to determine which preset matches current settings
const getCurrentPreset = (settings: PresetSettings): LayoutPreset => {
  if (settings.fitScreenMode === "fitXY") {
    return "compact";
  } else if (settings.fitScreenMode === "fitX") {
    return "maximizeFontSize";
  } else {
    return "custom";
  }
};

// Store interface
interface SettingsState {
  layout: LayoutSettings;
  customLayoutPreset: PresetSettings;
  chords: ChordSettings;
  // Switching the app language switches the notation too, until the person sets
  // the notation themselves. A language detected from the browser doesn't.
  notationFollowsLanguage: boolean;
  shareSession: boolean;
  transpositions: Record<string, number>;
  // Per-song absolute capo fret (local, ephemeral until saved to the songbook).
  capos: Record<string, number>;
  actions: {
    setLayoutSettings: (settings: Partial<LayoutSettings>) => void;
    setCustomLayoutPreset: (settings: Partial<PresetSettings>) => void;
    setChordSettings: (settings: Partial<ChordSettings>) => void;
    applyPreset: (preset: LayoutPreset) => void;
    getCurrentPreset: () => LayoutPreset;
    setShareSession: (value: boolean) => void;
    setTranspose: (songId: string, steps: number) => void;
    setCapo: (songId: string, capo: number) => void;
  };
}

// Utility functions
const MIN_FONT_SIZE = 4;
const MAX_FONT_SIZE = 80;
export const getFontSizeInRange = (
  size: number,
  min: number = MIN_FONT_SIZE,
  max: number = MAX_FONT_SIZE,
) => {
  return Math.min(Math.max(min, size), max);
};

const STORE_NAME = "songview-settings-store";

export const useViewSettingsStore = create<SettingsState>()(
  persist(
    (set, get) => ({
      layout: {
        ...defaultPresetSettings,
        ...defaultIndependentSettings,
      },
      customLayoutPreset: {
        ...defaultPresetSettings,
      },
      chords: {
        showChords: true,
        czechChordNames: true,
        inlineChords: true,
        showInterludes: true,
        showStrumming: true,
      },
      notationFollowsLanguage: false,
      shareSession: false,
      transpositions: {},
      capos: {},
      actions: {
        setLayoutSettings: (settings) =>
          set((state) => {
            // If we're just updating fontSize, do it directly without any other logic
            if (Object.keys(settings).length === 1 && "fontSize" in settings) {
              return {
                layout: {
                  ...state.layout,
                  fontSize: getFontSizeInRange(settings.fontSize!),
                },
              };
            }
            const newLayout = {
              ...state.layout,
              ...settings,
              fontSize: settings.fontSize
                ? getFontSizeInRange(settings.fontSize)
                : state.layout.fontSize,
            };
            return { layout: newLayout };
          }),
        setCustomLayoutPreset: (settings) =>
          set((state) => ({
            customLayoutPreset: {
              ...state.customLayoutPreset,
              ...settings,
            },
          })),
        setChordSettings: (settings) =>
          set((state) => ({
            chords: {
              ...state.chords,
              ...settings,
            },
            notationFollowsLanguage:
              state.notationFollowsLanguage && settings.czechChordNames === undefined,
          })),
        applyPreset: (preset) => {
          const { actions, customLayoutPreset } = get();
          let presetSettings =
            preset === "custom" ? customLayoutPreset : LAYOUT_PRESETS[preset];
          if (preset === "custom") {
            presetSettings = { ...presetSettings, fitScreenMode: "none" };
          }
          actions.setLayoutSettings(presetSettings);
        },
        getCurrentPreset: () => {
          const state = get();
          return getCurrentPreset(state.layout);
        },
        setShareSession: (value: boolean) => {
          set(() => ({ shareSession: value }));
        },
        setTranspose: (songId: string, steps: number) =>
          set((state) => ({
            transpositions: {
              ...state.transpositions,
              [songId]: steps,
            },
          })),
        setCapo: (songId: string, capo: number) =>
          set((state) => ({
            capos: {
              ...state.capos,
              [songId]: capo,
            },
          })),
      },
    }),
    {
      name: STORE_NAME,
      // The default (shallow) merge would let a persisted `layout` object from
      // an older app version wipe out newly added settings keys (leaving them
      // undefined). Merge the nested settings objects over their defaults so
      // new keys fall back to their default values.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<SettingsState>;
        return {
          ...current,
          ...p,
          layout: { ...current.layout, ...p.layout },
          customLayoutPreset: {
            ...current.customLayoutPreset,
            ...p.customLayoutPreset,
          },
          chords: { ...current.chords, ...p.chords },
          actions: current.actions,
        };
      },
      partialize: (state) => ({
        layout: state.layout,
        customLayoutPreset: state.customLayoutPreset,
        chords: state.chords,
        notationFollowsLanguage: state.notationFollowsLanguage,
        shareSession: state.shareSession,
        transpositions: state.transpositions,
        capos: state.capos,
      }),
    },
  ),
);

// Decide once per device whether this is a new person, and save the answer.
// Settings are only saved when changed, so having none doesn't mean a first
// visit: look for anything else saved, or a service worker from an earlier one.
function rememberIfNew() {
  try {
    if (localStorage.getItem(STORE_NAME) !== null) return;
    const isNew = localStorage.length === 0 && !navigator.serviceWorker?.controller;
    useViewSettingsStore.setState({ notationFollowsLanguage: isNew });
  } catch {
    // Storage can be unavailable: keep the defaults.
  }
}

function followLanguage() {
  const { notationFollowsLanguage, chords } = useViewSettingsStore.getState();
  const czechChordNames = i18n.locale === "cs";
  if (!notationFollowsLanguage || chords.czechChordNames === czechChordNames) return;
  useViewSettingsStore.setState({ chords: { ...chords, czechChordNames } });
}

rememberIfNew();
// The language is detected before this, so only manual switches get here.
i18n.on("change", followLanguage);
