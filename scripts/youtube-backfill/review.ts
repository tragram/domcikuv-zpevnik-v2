/** Applies one edit from the review page (/dev) to a song of the review file. */
import { chartKeyId, type BackfillItem, type ReviewEdit } from "../../src/lib/contracts/song-review";
import { Key } from "../../src/lib/musicTypes";
import { normalizeTimeSignature } from "../../src/lib/time-signature";
import { parseYoutubeId } from "../../src/lib/youtube";

/** The edit's value isn't valid; the message is shown on the page. */
export class InvalidEdit extends Error {}

/**
 * Saving stores the given value (empty = the song has none); clearing goes back
 * to the DB value, so the next fetch keeps the field in sync again. An invalid
 * value throws InvalidEdit and leaves the item as it was.
 */
export function applyEdit(item: BackfillItem, edit: ReviewEdit): void {
  if (edit.field === "keyChecked") {
    item.keyCheckedFor = edit.saved ? chartKeyId(item) : null;
    return;
  }
  const text = (edit.saved && edit.value?.trim()) || null;
  switch (edit.field) {
    case "youtube": {
      const id = text && parseYoutubeId(text);
      if (text && !id) throw new InvalidEdit("That isn't a YouTube link or video id.");
      item.youtubeId = edit.saved ? id : item.dbYoutubeId;
      item.youtubeSaved = edit.saved;
      return;
    }
    case "tempo": {
      const bpm = text === null ? null : Math.round(Number(text));
      // Same range as yt:push and the metronome.
      if (bpm !== null && !(bpm >= 20 && bpm <= 400)) throw new InvalidEdit("Tempo must be between 20 and 400 BPM.");
      item.tempo = edit.saved ? (bpm === null ? null : String(bpm)) : item.dbTempo;
      item.tempoSaved = edit.saved;
      return;
    }
    case "timeSignature": {
      const time = text && normalizeTimeSignature(text);
      if (text && !time) throw new InvalidEdit("Time must look like 4/4, 3/4 or 6/8.");
      item.timeSignature = edit.saved ? time : item.dbTimeSignature;
      item.timeSignatureSaved = edit.saved;
      return;
    }
    case "key":
      if (text && !Key.parse(text, true)) throw new InvalidEdit("Key must look like C, F# or Am.");
      item.key = edit.saved ? text : item.dbKey;
      item.keySaved = edit.saved;
      break;
    case "capo": {
      const capo = text === null ? null : Number(text);
      if (capo !== null && !(Number.isInteger(capo) && capo >= 0 && capo <= 11)) {
        throw new InvalidEdit("Capo must be a whole number from 0 to 11.");
      }
      item.capo = edit.saved ? capo : item.dbCapo;
      item.capoSaved = edit.saved;
      break;
    }
  }
  // Choosing a key or capo is also a decision that it's right.
  item.keyCheckedFor = edit.saved ? chartKeyId(item) : null;
}
