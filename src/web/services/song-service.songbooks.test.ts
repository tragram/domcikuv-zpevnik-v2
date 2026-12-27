import { expect, it, vi } from "vitest";
import { indexSongbookEntries, type UserData } from "~/hooks/use-user-data";
import type { Songbook } from "~/types/types";
import { buildSongDB } from "./song-service";

vi.mock("src/web/lib/auth-client", () => ({ authClient: { getSession: vi.fn() } }));

const book = (user: string, ...songIds: string[]): Songbook =>
  ({ user, name: user, nickname: user, image: "", songIds: new Set(songIds) });
// `undefined`: the songbook isn't loaded yet.
const me = (songIds?: string[]) => ({
  profile: { id: "me", nickname: "me", image: "" },
  submissions: [],
  ...indexSongbookEntries(songIds?.map((songId) => ({ songId, pinnedVersionId: null }) as never)),
}) as unknown as UserData;
const shown = (books: Songbook[], user: UserData) =>
  buildSongDB([], books, user).songbooks.map((b) => [b.user, [...b.songIds]]);

it("shows the owner's current likes in their public songbook", () => {
  const books = [book("me", "old", "removed"), book("other", "x")];
  expect(shown(books, me(["old", "new"]))).toEqual([["me", ["old", "new"]], ["other", ["x"]]]);
  expect(shown(books, me([]))).toEqual([["other", ["x"]]]);
  // The downloaded list itself stays as it was.
  expect([...books[0].songIds]).toEqual(["old", "removed"]);
});

it("keeps the public copy until the owner's songbook is loaded", () => {
  expect(shown([book("me", "old")], me())).toEqual([["me", ["old"]]]);
});

it("adds a private songbook only for its owner", () => {
  expect(shown([book("other", "x")], me(["mine"]))).toEqual([["other", ["x"]], ["me", ["mine"]]]);
  expect(shown([book("other", "x")], null)).toEqual([["other", ["x"]]]);
});
