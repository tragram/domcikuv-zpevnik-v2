export function guessLanguage(lyrics: string) {
  // extremely basic heuristic to guess which language a song is
  // apart from special characters and words it also takes into account the prior of importing that actual language...
  if (/[řěů]/i.test(lyrics)) return "czech";
  // Czech and Slovak share these letters, so look for what only Slovak has: its
  // own letters (ô and ä are also in French and German), or common words
  if (/[žťď]/i.test(lyrics)) {
    return /[ľĺŕôä]|(?<!\p{L})(som|nie|čo|sa)(?!\p{L})/iu.test(lyrics) ? "slovak" : "czech";
  }

  if (
    (lyrics.match(/ the /g) || []).length > 3 ||
    lyrics.search("would") !== -1 ||
    lyrics.search("which") !== -1 ||
    lyrics.search("because") !== -1 ||
    lyrics.search("I'm") !== -1
  ) {
    return "english";
  }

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
