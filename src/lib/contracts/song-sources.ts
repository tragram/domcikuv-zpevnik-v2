// Shared client/server contract: the set of supported external song sources.
// Lives outside the drizzle schema so client code can import it without
// pulling the ORM into the bundle (song.schema.ts imports it for the enum column).

export const SONG_SOURCES = [
  "pisnicky-akordy",
  "zpevnik-skorepova",
  "cifraclub",
  "akordy-kytary"
] as const;

export type SongSourceId = (typeof SONG_SOURCES)[number];

export const SONG_SOURCES_PRETTY: Record<SongSourceId, string> = {
  "pisnicky-akordy": "Písničky-Akordy",
  "zpevnik-skorepova": "Zpěvník Skořepová",
  cifraclub: "CifraClub",
  "akordy-kytary":"Akordy.Kytary"
};

/** Where each source's song pages live; imports are fetched from nowhere else. */
export const SONG_SOURCE_ORIGINS: Record<SongSourceId, string> = {
  "pisnicky-akordy": "https://pisnicky-akordy.cz",
  "zpevnik-skorepova": "https://zpevnik.skorepova.info",
  cifraclub: "https://www.cifraclub.com",
  "akordy-kytary": "https://akordy.kytary.cz",
};
