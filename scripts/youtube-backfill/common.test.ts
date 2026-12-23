import { describe, expect, it, vi } from "vitest";

// Local review must work without credentials or a connection to remote D1.
vi.mock("../shared/remote-db", () => { throw new Error("Unexpected remote dependency"); });
import { mergeItem, tempoUnverified } from "./common";

const dbRow = {
  songId: "song", title: "Song", artist: "Artist", youtubeId: null, key: "G", capo: 2,
  tempo: "96", timeSignature: "3/4",
};

describe("local metadata review", () => {
  it("keeps saved fields and refreshes unsaved fields without loading remote D1", () => {
    const item = mergeItem({ youtubeSaved: true, youtubeId: "abcdefghijk", keySaved: false, key: "C" }, dbRow);
    expect(item).toMatchObject({ youtubeId: "abcdefghijk", key: "G", capo: 2, tempo: "96", timeSignature: "3/4" });
  });

  it("keeps saved tempo and time signature and tracks the DB otherwise", () => {
    const saved = mergeItem(
      { youtubeSaved: false, tempoSaved: true, tempo: "120", timeSignatureSaved: true, timeSignature: "6/8" },
      dbRow,
    );
    expect(saved).toMatchObject({ tempo: "120", dbTempo: "96", timeSignature: "6/8", dbTimeSignature: "3/4" });

    // A review file from before these fields existed tracks the DB.
    const old = mergeItem({ youtubeSaved: false }, dbRow);
    expect(old).toMatchObject({ tempo: "96", tempoSaved: false, timeSignature: "3/4", timeSignatureSaved: false });
  });

  it("hands pushed saves back to the DB so a later push can't revert app edits", () => {
    const pushed = mergeItem(
      { youtubeSaved: false, tempoSaved: true, tempo: "96.4", timeSignatureSaved: true, timeSignature: "3/4",
        keySaved: true, key: "G", capoSaved: true, capo: 2 },
      dbRow,
    );
    expect(pushed).toMatchObject({ tempoSaved: false, timeSignatureSaved: false, keySaved: false, capoSaved: false });
  });

  it("keeps a pushed detection unverified until it is reviewed or edited in the app", () => {
    const auto = { youtubeSaved: false, autoTempo: "96", autoTimeSignature: "3/4" };
    const item = mergeItem(auto, dbRow);
    expect(item).toMatchObject({ autoTempo: "96", autoTimeSignature: "3/4" });
    expect(tempoUnverified(item)).toBe(true);

    // Saved in the review and pushed: confirmed.
    const confirmed = mergeItem({ ...auto, tempoSaved: true, tempo: "96" }, dbRow);
    expect(confirmed.autoTempo).toBeNull();
    expect(tempoUnverified(confirmed)).toBe(false);

    // Changed in the app since the push: no longer the detection.
    const edited = mergeItem(auto, { ...dbRow, tempo: "100" });
    expect(edited.autoTempo).toBeNull();
    expect(tempoUnverified(edited)).toBe(false);
  });
});
