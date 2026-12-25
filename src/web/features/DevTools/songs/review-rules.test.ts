import { describe, expect, it } from "vitest";
import type { AudioInfo, ReviewItem } from "src/lib/contracts/song-review";
import { fieldState, firstTodo, isTempoUnverified, listSongs, REVIEW } from "./review-rules";

const song = (changes: Partial<ReviewItem> = {}): ReviewItem => ({
  songId: "s", title: "Song", artist: "Artist", candidate: null, searched: false,
  dbYoutubeId: null, dbKey: "G", dbCapo: null, dbTempo: null, dbTimeSignature: null,
  youtubeId: null, youtubeSaved: false, key: "G", keySaved: false, capo: null, capoSaved: false,
  tempo: null, tempoSaved: false, timeSignature: null, timeSignatureSaved: false, audio: null, ...changes,
});
const detected = (level: "strong" | "check", timeSignature = "4/4"): AudioInfo => ({
  detected: { bpm: 120.4, timeSignature },
  opinion: { tempo: 60, timeSignature, level, reason: "" },
});
const groupOf = (view: "tempo" | "keys", item: ReviewItem) => REVIEW[view].groups.filter((g) => g.test(item)).map((g) => g.id);

describe("lists", () => {
  it("puts every song in exactly one tempo list", () => {
    expect(groupOf("tempo", song({ audio: detected("check") }))).toEqual(["listen"]);
    expect(groupOf("tempo", song({ audio: detected("strong", "3/4") }))).toEqual(["3/4 or 6/8?"]);
    expect(groupOf("tempo", song({ audio: detected("strong") }))).toEqual(["likely right"]);
    expect(groupOf("tempo", song())).toEqual(["no detection"]);
    expect(groupOf("tempo", song({ tempoSaved: true, tempo: "90", audio: detected("check") }))).toEqual(["done"]);
    expect(groupOf("tempo", song({ dbTempo: "90" }))).toEqual(["done"]);
  });

  it("keeps a pushed detection to review until someone confirms it", () => {
    const pushed = song({ dbTempo: "60", autoTempo: "60", audio: detected("strong") });
    expect(groupOf("tempo", pushed)).toEqual(["likely right"]);
    expect(isTempoUnverified(pushed)).toBe(true);
  });

  it("puts every song in exactly one key list", () => {
    const heard = (keyCheck: string): AudioInfo => ({ detected: { key: "A", keyCheck } });
    expect(groupOf("keys", song({ key: null }))).toEqual(["no key"]);
    expect(groupOf("keys", song({ audio: heard("recording +2 st") }))).toEqual(["doesn't match recording"]);
    expect(groupOf("keys", song({ audio: heard("matches") }))).toEqual(["done"]);
    expect(groupOf("keys", song({ audio: heard("relative major/minor") }))).toEqual(["done"]);
    expect(groupOf("keys", song())).toEqual(["no detection"]);
    expect(groupOf("keys", song({ audio: heard("recording +2 st"), keyCheckedFor: "G|0" }))).toEqual(["done"]);
    // The check was about another capo.
    expect(groupOf("keys", song({ audio: heard("recording +2 st"), keyCheckedFor: "G|0", capo: 2 }))).toEqual(["doesn't match recording"]);
  });

  it("starts with the first list that has something to do, and searches in it", () => {
    const items = [song({ songId: "a", artist: "Čechomor", audio: detected("strong") }), song({ songId: "b", tempoSaved: true })];
    expect(firstTodo("tempo", items)).toBe("likely right");
    expect(listSongs(items, "tempo", "all", "čecho").map((i) => i.songId)).toEqual(["a"]);
    expect(listSongs(items, "tempo", "done", "čecho")).toEqual([]);
  });
});

describe("what a field shows", () => {
  it("prefills a suggestion, marked as not saved", () => {
    expect(fieldState(song({ audio: detected("strong") }), "tempo")).toMatchObject({ value: "60", kind: "suggested" });
    expect(fieldState(song({ candidate: { id: "abcdefghijk", title: "", channelTitle: "" } }), "youtube")).toMatchObject({ value: "abcdefghijk", kind: "suggested" });
  });

  it("tells an edit from what is stored", () => {
    const saved = song({ tempoSaved: true, tempo: "96", dbTempo: "90" });
    expect(fieldState(saved, "tempo")).toMatchObject({ value: "96", kind: "saved" });
    expect(fieldState(saved, "tempo", "97")).toEqual({ value: "97", kind: "pending", label: "not saved (saved: 96)" });
    expect(fieldState(saved, "tempo", " 96 ")).toMatchObject({ kind: "saved" });
    expect(fieldState(saved, "tempo", "")).toMatchObject({ value: "", kind: "pending" });
    const video = song({ youtubeSaved: true, youtubeId: "abcdefghijk" });
    expect(fieldState(video, "youtube", "https://youtu.be/abcdefghijk")).toMatchObject({ kind: "saved" });
    expect(fieldState({ ...video, dbYoutubeId: "abcdefghijk" }, "youtube").kind).toBe("confirmed");
  });

  it("tells a confirmed DB value from an unreviewed detection", () => {
    expect(fieldState(song({ dbTempo: "90" }), "tempo").kind).toBe("confirmed");
    expect(fieldState(song({ dbTempo: "90", autoTempo: "90" }), "tempo").kind).toBe("unverified");
  });
});
