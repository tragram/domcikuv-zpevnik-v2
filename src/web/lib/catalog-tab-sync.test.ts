import { QueryClient } from "@tanstack/react-query";
import { afterEach, expect, it } from "vitest";
import type { SongDataApi } from "src/lib/contracts/api-types";
import { songQueryKeys } from "../services/song-query-keys";
import { shareCatalogAcrossTabs } from "./catalog-tab-sync";

const song = (id: string) => ({ id, title: id }) as SongDataApi;
const stops: (() => void)[] = [];
afterEach(() => stops.splice(0).forEach((stop) => stop()));

function tab(channel: string) {
  const cache = new QueryClient();
  stops.push(shareCatalogAcrossTabs(cache, channel));
  return cache;
}
const delivered = () => new Promise((resolve) => setTimeout(resolve, 50));

it("hands a newer catalog and its sync bookmark to the other tabs", async () => {
  const [a, b] = [tab("sync-newer"), tab("sync-newer")];
  b.setQueryData(songQueryKeys.catalog, [song("old")], { updatedAt: 1_000 });
  b.setQueryData(songQueryKeys.catalogMeta, { version: "v1", lastUpdate: "old" });
  await delivered();

  a.setQueryData(songQueryKeys.catalogMeta, { version: "v1", lastUpdate: "new" });
  a.setQueryData(songQueryKeys.catalog, [song("old"), song("added")], { updatedAt: 2_000 });
  await delivered();

  expect(b.getQueryData(songQueryKeys.catalog)).toEqual([song("old"), song("added")]);
  expect(b.getQueryState(songQueryKeys.catalog)?.dataUpdatedAt).toBe(2_000);
  expect(b.getQueryData(songQueryKeys.catalogMeta)).toEqual({ version: "v1", lastUpdate: "new" });
});

it("never replaces a newer catalog with an older one", async () => {
  const [a, b] = [tab("sync-older"), tab("sync-older")];
  b.setQueryData(songQueryKeys.catalog, [song("newer")], { updatedAt: 3_000 });
  await delivered();
  a.setQueryData(songQueryKeys.catalog, [song("older")], { updatedAt: 2_000 });
  await delivered();

  expect(b.getQueryData(songQueryKeys.catalog)).toEqual([song("newer")]);
  // B's newer catalog reached A in the first step and A then set an older one locally.
  expect(a.getQueryData(songQueryKeys.catalog)).toEqual([song("older")]);
});
