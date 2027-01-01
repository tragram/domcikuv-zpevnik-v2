import { guessLanguage } from "./utils";

const VOWEL = /[aeiouyáäéěíóôúůýŕĺàâãåèêëìîïòõöøőùûüűæœ]/;
/** The consonants of a syllable can't start like this: čer-ný, slun-ce, pan-na. But: ne-lže, za-mknu, ne-jsme. */
const IMPOSSIBLE_START = /^(?:(.)\1|[rnň].|l[^hzž]|m[^knňlrř]|j(?!(?:[dm]|s[mt]?)$).)/;
/** po-stavit, roz-kvést, nepo-znal */
const PREFIXES = /^(?:bez|do|na|nad|ná|ne|nej|o|ob|od|po|pod|pro|prů|pře|před|při|pří|roz|sou|u|ú|vy|vý|za|zá|zů)+$/;
/** These stay together: vi-král, mo-drý, o-chránit, mo-hla. */
const PAIR = /(?:ch|[^rlmnňj])[rř]$|(?:ch|[bfghkpv])l$/;

/** Is a syllable sung on this letter? In Czech also on r and l without a vowel beside them: prst, vlk, mohl. */
function isSung(word: string, index: number, czech: boolean): boolean {
  const isVowel = (at: number) =>
    VOWEL.test(word[at] ?? "") && !(at === 0 && word[0] === "y" && VOWEL.test(word[1] ?? "")); // "you"
  return isVowel(index) ||
    (czech && index > 0 && /[rl]/.test(word[index]) && !isVowel(index - 1) && !/[rl]/.test(word[index - 1]) && !isVowel(index + 1));
}

/** The vowel that a chord inside the word is played on: the next one, or the last one if none follows. */
function findVowel(word: string, position: number, czech: boolean): number | undefined {
  // "ou" is a single syllable (but: po-učit)
  if (czech && word.startsWith("ou", position - 1) && !PREFIXES.test(word.slice(0, position))) return position - 1;
  for (let next = position; next < word.length; next++) if (isSung(word, next, czech)) return next;
  let last = position - 1;
  while (last >= 0 && !isSung(word, last, czech)) last--;
  while (last > 0 && isSung(word, last - 1, czech)) last--;
  return last < 0 ? undefined : last;
}

/** Where the syllable with this vowel starts, if its consonants can only start at `from`. */
function findStart(word: string, from: number, vowel: number): number {
  const consonants = word.slice(from, vowel);
  if (consonants.length < 2 || consonants === "ch") return from;
  for (let start = vowel - 1; start >= from; start--) {
    if (PREFIXES.test(word.slice(0, start)) && !IMPOSSIBLE_START.test(word.slice(start, vowel))) return start;
  }
  // kolem-jdoucí, pol-štář, přátel-ství
  if (/^[rlmnňj]/.test(consonants) && !IMPOSSIBLE_START.test(consonants.slice(1))) return from + 1;
  return vowel - (PAIR.exec(consonants)?.[0] ?? (consonants.endsWith("ch") ? "ch" : ".")).length;
}

function moveInWord(source: string, followsChord: boolean, czech: boolean): string {
  const letters = source.replace(/\[[^\]]*\]/g, "");
  // Abbreviations are sung letter by letter: ČSSR
  if (/\p{Lu}{2}/u.test(letters)) return source;
  const word = letters.toLowerCase();
  /** chords[i] stand before the letter i. */
  const chords: string[] = Array(letters.length + 1).fill("");
  let index = 0;
  for (const [token] of source.matchAll(/\[[^\]]*\]|[^[]/g)) {
    if (token.length > 1) chords[index] += token;
    else index++;
  }

  for (let position = 1; position < letters.length; position++) {
    if (!chords[position]) continue;
    const vowel = findVowel(word, position, czech);
    if (vowel === undefined) continue; // "hmm"
    let from = Math.min(position, vowel);
    while (from > 0 && !isSung(word, from - 1, czech)) from--;
    // Other languages divide the syllables inside words in their own ways.
    if (from > 0 && !czech) continue;
    // Consonants can often be divided in more ways (se-stra, ses-tra, sest-ra),
    // so a chord between them stays if a syllable can start there.
    const rest = word.slice(position, vowel);
    const splitsCh = rest.startsWith("h") && word[position - 1] === "c";
    if (from > 0 && rest && !splitsCh && !IMPOSSIBLE_START.test(rest)) continue;
    const to = from > 0 ? findStart(word, from, vowel) : 0;
    // Several chords in one syllable are played one after the other, on purpose.
    const isAlone = chords.slice(from, Math.max(position, vowel) + 1).filter(Boolean).length === 1;
    if (to === position || !isAlone || (to === 0 && followsChord)) continue;
    chords[to] = chords[position];
    chords[position] = "";
  }
  return chords.map((chord, at) => chord + (letters[at] ?? "")).join("");
}

/**
 * Chords are written right before the syllable they are played on, but sheets
 * from elsewhere often have them above its vowel, or a letter off: "d[B]upou"
 * becomes "[B]dupou" and "housenk[F]ové" "housen[F]kové". In other languages
 * than Czech and Slovak this is only done where the syllable starts the word.
 * The language is guessed if the song has none, or "other".
 */
export function moveChordsToSyllables(chordpro: string, songLanguage?: string): string {
  const language = !songLanguage || songLanguage === "other" ? guessLanguage(chordpro) : songLanguage;
  const czech = language === "czech" || language === "slovak";
  let isSungPart = true;
  return chordpro.split("\n").map((line) => {
    // Interludes contain strumming patterns, not words.
    if (/^\s*\{start_of_(?:tab|interlude)\b/.test(line)) isSungPart = false;
    if (/^\s*\{end_of_(?:tab|interlude)\b/.test(line)) isSungPart = true;
    if (!isSungPart) return line;
    return line
      // "my[C] dear": between two words, the chord belongs to the second one
      .replace(/(?<=[^\s\]])((?:\[[^\]]*\])+) (?=[^\s[𝄇])/gu, " $1")
      .replace(
        /\{[^}]*\}|\[[^\]]*\]|\p{L}(?:[\p{L}'’]|\[[^\]]*\])*/gu,
        (token, offset: number, whole: string) =>
          /^[{[]/.test(token) ? token : moveInWord(token, whole[offset - 1] === "]", czech),
      );
  }).join("\n");
}
