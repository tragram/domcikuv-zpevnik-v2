const ENGLISH_WORDS =
  /(?<![\p{L}'’])(the|you|and|your|with|of|that|this|what|when|would|which|because|i['’]m|don['’]t|it['’]s|i['’]ll)(?![\p{L}'’])/giu;

/** Undefined if the language isn't clear, or if there are fewer than `minWords` words of lyrics. */
export function guessLanguage(chordpro: string, minWords = 0) {
  // Chords can split words, and directives aren't always in the song's language.
  const lyrics = chordpro.replace(/\{[^}]*\}|\[[^\]]*\]/g, "");
  if ((lyrics.match(/\p{L}{2,}/gu) ?? []).length < minWords) return undefined;

  // extremely basic heuristic to guess which language a song is
  // apart from special characters and words it also takes into account the prior of importing that actual language...
  if (/[řěů]/i.test(lyrics)) return "czech";
  // Czech and Slovak share these letters, so look for what only Slovak has: its
  // own letters (ô and ä are also in French and German), or common words
  if (/[žťď]/i.test(lyrics)) {
    return /[ľĺŕôä]|(?<!\p{L})(som|nie|čo|sa)(?!\p{L})/iu.test(lyrics) ? "slovak" : "czech";
  }

  if ((lyrics.match(ENGLISH_WORDS) ?? []).length >= 3) return "english";

  if (
    lyrics.search("ñ") !== -1 ||
    lyrics.search("cuando") !== -1 ||
    lyrics.search("porque") !== -1 ||
    lyrics.search("también") !== -1
  ) {
    return "spanish";
  }
  if (
    lyrics.search("ô") !== -1 ||
    lyrics.search("ĺ") !== -1 ||
    lyrics.search("ŕ") !== -1 ||
    lyrics.search("ľ") !== -1
  ) {
    return "slovak";
  }
  return undefined;
}
