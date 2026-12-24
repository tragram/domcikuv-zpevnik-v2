import type { ExternalSearchResult } from "src/lib/contracts/external-search-schema";
import { SONG_SOURCE_ORIGINS } from "src/lib/contracts/song-sources";

interface CifraSong {
  t: string; // type? artist=="1"; chords=="2"?
  s: number; // score
  u: string; // song title slug
  d: string; // artist slug
  i: string; // illustration
  a: string; // artist
  m: string; // song title
  b: number; // ?
}

interface CifraResponse {
  numFound: number;
  start: number;
  maxScore: number;
  docs: CifraSong[];
}

export async function searchCifraClub(
  query: string,
): Promise<ExternalSearchResult[]> {
  try {
    const response = await fetch(`https://solr.sscdn.co/cc/h2/?q=${query}`);

    if (!response.ok) return [];

    // Get the text response and strip the JSONP wrapper
    const text = await response.text();
    const jsonText = text.trim().slice(1, -1);
    const data = JSON.parse(jsonText)["response"] as CifraResponse;
    return (data.docs || [])
      .filter((hit) => hit.t === "2")
      .map((hit) => ({
        id: `cifraclub.com/${hit.d}/${hit.u}`,
        title: hit.m,
        artist: hit.a,
        url: `${SONG_SOURCE_ORIGINS.cifraclub}/${hit.d}/${hit.u}`,
        sourceId: "cifraclub",
      }));
  } catch (error) {
    console.error("Error searching Cifra Club:", error);
    return [];
  }
}
