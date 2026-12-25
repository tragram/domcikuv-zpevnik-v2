import useLocalStorageState from "use-local-storage-state";

export const HIDEABLE_COLUMNS = [
  { id: "artist", label: "Artist" },
  { id: "status", label: "Status" },
  { id: "submittedBy", label: "Author" },
  { id: "lastModified", label: "Last modified" },
  { id: "maxRowWidth", label: "Max width" },
  { id: "widthOpportunity", label: "Width savings" },
] as const;

export type HideableColumn = (typeof HIDEABLE_COLUMNS)[number]["id"];

/**
 * Settings of the songs table, changed in the page header (SongsSettingsMenu)
 * and read by the table. useLocalStorageState keeps both in sync.
 */
export function useSongsTableSettings() {
  const [storedHiddenColumns, setHiddenColumns] = useLocalStorageState<
    HideableColumn[]
  >("admin/songs-table/hidden-columns", { defaultValue: [] });
  const [autoGenerateIllustration, setAutoGenerateIllustration] =
    useLocalStorageState("admin-auto-generate-illustration", {
      defaultValue: false,
    });

  // Ignores stored columns that no longer exist.
  const hiddenColumns = HIDEABLE_COLUMNS.map((column) => column.id).filter(
    (column) => storedHiddenColumns.includes(column),
  );

  const setColumnVisibility = (column: HideableColumn, visible: boolean) => {
    const others = hiddenColumns.filter((hidden) => hidden !== column);
    setHiddenColumns(visible ? others : [...others, column]);
  };

  return {
    hiddenColumns,
    setColumnVisibility,
    autoGenerateIllustration,
    setAutoGenerateIllustration,
  };
}
