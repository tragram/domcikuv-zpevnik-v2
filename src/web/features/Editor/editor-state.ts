import { SongData } from "src/lib/songData";
import { guessLanguage } from "src/lib/utils";
import type { EditorState } from "~/types/types";

export function editorStateFromSong(song = SongData.empty(), versionId?: string): EditorState {
  const selectedId = versionId ?? song.versionId;
  return {
    ...song.toJSON(),
    label: song.versionLabel ?? undefined,
    description: song.versionDescription ?? undefined,
    expectedRevision: song.versionRevision,
    parentId: selectedId,
    baseVersionId: selectedId,
    saveMode: song.versionStatus === "pending" && song.submissionIntent === "new-version" ? "new-version" : undefined,
  };
}

/** About two sections; with less text, Slovak and English are often missed. */
const MIN_WORDS_TO_GUESS_LANGUAGE = 40;

/** Puts new text, with the metadata found in it, into the editor. */
export function withContent(
  state: EditorState, chordpro: string, metadata: Partial<EditorState>, isNewSong: boolean,
): EditorState {
  const next = { ...state, ...metadata, chordpro };
  if (metadata.language) return { ...next, languageGuessed: false };
  // A guess follows the text as it grows, but never replaces a person's choice.
  // Drafts from before the guessing don't say who set their language.
  if (!isNewSong || !(state.languageGuessed ?? state.language === "other")) return next;
  const language = guessLanguage(chordpro, MIN_WORDS_TO_GUESS_LANGUAGE);
  return language ? { ...next, language, languageGuessed: true } : next;
}
