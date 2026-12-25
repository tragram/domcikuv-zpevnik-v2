import { describe, expect, it } from "vitest";
import { chartKeyId, type BackfillItem, type ReviewEdit } from "../../src/lib/contracts/song-review";
import { mergeItem } from "./common";
import { applyEdit, InvalidEdit } from "./review";

const row = {
  songId: "song", title: "Song", artist: "Artist", youtubeId: null, key: "G", capo: 2, tempo: "96", timeSignature: "3/4",
};
const edited = (...edits: ReviewEdit[]): BackfillItem => {
  const item = mergeItem(undefined, row);
  edits.forEach((edit) => applyEdit(item, edit));
  return item;
};
const save = (field: "youtube" | "key" | "capo" | "tempo" | "timeSignature", value: string | null) =>
  ({ field, saved: true, value }) as const;

describe("saving a reviewed field", () => {
  it("stores each field in the form yt:push expects", () => {
    expect(edited(save("youtube", "https://youtu.be/abcdefghijk"))).toMatchObject({ youtubeId: "abcdefghijk", youtubeSaved: true });
    expect(edited(save("key", " Am "))).toMatchObject({ key: "Am", keySaved: true });
    expect(edited(save("capo", "3"))).toMatchObject({ capo: 3, capoSaved: true });
    expect(edited(save("tempo", "119.6"))).toMatchObject({ tempo: "120", tempoSaved: true });
    expect(edited(save("timeSignature", "6 / 8"))).toMatchObject({ timeSignature: "6/8", timeSignatureSaved: true });
  });

  it("saves an empty value as 'the song has none'", () => {
    expect(edited(save("tempo", ""))).toMatchObject({ tempo: null, tempoSaved: true });
    expect(edited(save("youtube", null))).toMatchObject({ youtubeId: null, youtubeSaved: true });
  });

  it("goes back to the DB value", () => {
    expect(edited(save("tempo", "120"), { field: "tempo", saved: false })).toMatchObject({ tempo: "96", tempoSaved: false });
    expect(edited(save("capo", "5"), { field: "capo", saved: false })).toMatchObject({ capo: 2, capoSaved: false });
  });

  it.each([
    save("youtube", "not a video"), save("key", "X"), save("capo", "12"), save("capo", "1.5"),
    save("tempo", "19"), save("tempo", "401"), save("tempo", "fast"), save("timeSignature", "4/5"),
  ])("refuses $field $value and changes nothing", (edit) => {
    const item = mergeItem(undefined, row);
    const before = structuredClone(item);
    expect(() => applyEdit(item, edit)).toThrow(InvalidEdit);
    expect(item).toEqual(before);
  });
});

describe("'the key is fine as is'", () => {
  it("survives a fetch, but not a new key or capo in the DB", () => {
    const item = edited({ field: "keyChecked", saved: true });
    expect(mergeItem(item, row).keyCheckedFor).toBe("G|2");
    expect(mergeItem(item, { ...row, key: "A" }).keyCheckedFor).toBeNull();
    expect(mergeItem(item, { ...row, capo: null }).keyCheckedFor).toBeNull();
  });

  it("follows from saving a key, also after it was pushed and fetched back", () => {
    const item = edited(save("key", "D"));
    expect(item.keyCheckedFor).toBe(chartKeyId(item));
    const fetched = mergeItem(item, { ...row, key: "D" });
    expect(fetched).toMatchObject({ keySaved: false, keyCheckedFor: "D|2" });
  });

  it("can be taken back", () => {
    expect(edited({ field: "keyChecked", saved: true }, { field: "keyChecked", saved: false }).keyCheckedFor).toBeNull();
    expect(edited(save("key", "D"), { field: "key", saved: false }).keyCheckedFor).toBeNull();
  });
});
