import { Trans, useLingui } from "@lingui/react/macro";
import {
  ChevronLeft,
  ChevronRight,
  Coffee,
  Contrast,
  RefreshCw,
  Settings,
  Settings2,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useWakeLock } from "react-screen-wake-lock";
import useLocalStorageState from "use-local-storage-state";
import { useViewSettingsStore } from "~/features/SongView/hooks/viewSettingsStore";
import { songSettings, type SongSettingsGroup } from "~/features/SongView/settings/songSettings";
import { DevToolsMenuItem } from "~/features/DevTools/DevToolsMenuItem";
import { useIsOnline } from "~/hooks/use-is-online";
import { runUpdateAction, updateLabels, useAppUpdate } from "~/services/app-updates";
import type { SongData } from "src/lib/songData";
import { SeenSongsDropdownItem } from "./RandomSong";
import { DropdownLanguageToggle } from "./LanguageToggle";
import { CheckboxRow, CompactItem } from "./RichDropdown";
import { DropdownThemeToggle } from "./ThemeToggle";
import { ToolbarMenu } from "./ToolbarMenu";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "./ui/dropdown-menu";
import usePWAInstall from "./usePWAInstall";

interface ToolbarSettingsProps {
  songs: SongData[];
  /** Keeps the screen on, and adds pages with the settings of the song. */
  isSongOpen?: boolean;
  /** For a toolbar with buttons for the rest: no pages, only the app settings directly in the menu. */
  appSettingsInline?: boolean;
  /** Actions at the top of the menu. */
  children?: ReactNode;
}

type SettingsPage = SongSettingsGroup | "app";

const songSettingsGroups = Object.keys(songSettings) as SongSettingsGroup[];

/** A row of the first page that opens a page of settings. */
function SettingsPageRow({ page, icon, title, subtitle, onOpen }: {
  page: SettingsPage;
  icon: ReactNode;
  title: string;
  subtitle: string;
  onOpen: (page: SettingsPage) => void;
}) {
  return (
    <DropdownMenuItem
      data-settings-page={page}
      className="cursor-pointer"
      onSelect={(event) => {
        event.preventDefault();
        onOpen(page);
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowRight") onOpen(page);
      }}
    >
      <CompactItem.Shell>
        <CompactItem.Icon>{icon}</CompactItem.Icon>
        <CompactItem.Body title={title} subtitle={subtitle} />
        <ChevronRight aria-hidden />
      </CompactItem.Shell>
    </DropdownMenuItem>
  );
}

export function ToolbarSettings({
  songs,
  isSongOpen = false,
  appSettingsInline = false,
  children,
}: ToolbarSettingsProps) {
  const { t, i18n } = useLingui();
  const version = __APP_VERSION__;
  const highContrast = useViewSettingsStore((state) => state.layout.highContrast);
  const setLayoutSettings = useViewSettingsStore((state) => state.actions.setLayoutSettings);
  const installItem = usePWAInstall();
  const isOnline = useIsOnline();
  const update = useAppUpdate();
  const [wakeLockEnabled, setWakeLockEnabled] = useLocalStorageState<boolean>(
    "wakeLockEnabled",
    { defaultValue: true },
  );
  const shouldKeepScreenAwake = isSongOpen && wakeLockEnabled;
  const { request, release, isSupported } = useWakeLock({
    reacquireOnPageVisible: shouldKeepScreenAwake,
  });

  useEffect(() => {
    if (!isSupported || !shouldKeepScreenAwake) return;
    const pendingRequest = request();
    return () => {
      void pendingRequest.then(release);
    };
  }, [isSupported, shouldKeepScreenAwake, request, release]);

  const [page, setPage] = useState<SettingsPage | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  // The focused row disappears with its page, so the next page has to take the focus.
  const focusNext = useRef<string | null>(null);

  const openPage = (next: SettingsPage) => {
    focusNext.current = "[data-settings-back]";
    setPage(next);
  };
  const closePage = () => {
    focusNext.current = `[data-settings-page="${page}"]`;
    setPage(null);
  };

  useLayoutEffect(() => {
    const content = contentRef.current;
    if (!focusNext.current || !content) return;
    content.scrollTop = 0;
    content.querySelector<HTMLElement>(focusNext.current)?.focus();
    focusNext.current = null;
  }, [page]);

  const pageTitle = !page ? "" : page === "app" ? t`App` : i18n._(songSettings[page].title);
  const SongSettings = page && page !== "app" ? songSettings[page].Content : null;

  const appSettings = (
    <>
      <DropdownThemeToggle size={6} />
      <DropdownLanguageToggle />
      <CheckboxRow
        icon={<Contrast />}
        title={t`High contrast`}
        checked={highContrast}
        onCheckedChange={(checked) => setLayoutSettings({ highContrast: checked })}
      />
      {isSupported && (
        <CheckboxRow
          icon={<Coffee />}
          title={t`Keep screen on`}
          subtitle={t`While a song is open`}
          checked={wakeLockEnabled}
          onCheckedChange={setWakeLockEnabled}
        />
      )}
      <SeenSongsDropdownItem songs={songs} />
      {installItem}
      {import.meta.env.DEV && <DevToolsMenuItem />}
      <DropdownMenuItem
        onSelect={(event) => {
          event.preventDefault();
          void runUpdateAction();
        }}
        disabled={
          !isOnline || !import.meta.env.PROD || !("serviceWorker" in navigator) ||
          ["checking", "downloading", "restarting"].includes(update)
        }
      >
        <CompactItem.Shell>
          <CompactItem.Icon><RefreshCw /></CompactItem.Icon>
          <CompactItem.Body
            title={t`Currently on v${version}`}
            subtitle={isOnline ? i18n._(updateLabels[update]) : t`Reconnect to check for updates`}
          />
        </CompactItem.Shell>
      </DropdownMenuItem>
    </>
  );

  return (
    <ToolbarMenu
      icon={<Settings2 />}
      label={children ? t`Menu and settings` : t`Settings`}
      contentRef={contentRef}
      modal={!isSongOpen && !!children}
      onOpenChange={(open) => {
        // Not on closing: the content would change during the animation.
        if (open) setPage(null);
      }}
    >
      {appSettingsInline ? (
        <>
          {children}
          <CompactItem.Header><Trans>App settings</Trans></CompactItem.Header>
          <DropdownMenuSeparator />
          {appSettings}
        </>
      ) : page ? (
        <div
          key={page}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") closePage();
          }}
        >
          <DropdownMenuItem
            data-settings-back
            className="cursor-pointer text-xs font-semibold uppercase tracking-wider text-primary"
            aria-label={t`${pageTitle}, back to menu`}
            onSelect={(event) => {
              event.preventDefault();
              closePage();
            }}
          >
            <ChevronLeft className="text-primary" aria-hidden />
            {pageTitle}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {SongSettings ? <SongSettings /> : appSettings}
        </div>
      ) : (
        <>
          {children}
          <CompactItem.Header><Trans>Settings</Trans></CompactItem.Header>
          <DropdownMenuSeparator />
          {isSongOpen && songSettingsGroups.map((group) => (
            <SettingsPageRow
              key={group}
              page={group}
              icon={songSettings[group].icon}
              title={i18n._(songSettings[group].title)}
              subtitle={i18n._(songSettings[group].subtitle)}
              onOpen={openPage}
            />
          ))}
          <SettingsPageRow
            page="app"
            icon={<Settings />}
            title={t`App`}
            subtitle={
              update === "ready" || update === "otherTabs"
                ? i18n._(updateLabels[update])
                : t`Theme, language, updates`
            }
            onOpen={openPage}
          />
        </>
      )}
    </ToolbarMenu>
  );
}
