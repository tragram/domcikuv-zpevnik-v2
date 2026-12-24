import { HTTPException } from "hono/http-exception";
import type { ExternalSearchResult } from "src/lib/contracts/external-search-schema";
import { searchCifraClub } from "./cifraclub";
import { searchPisnickyAkordy } from "./pisnicky-akordy";
import { searchZpevnikSkorepova } from "./zpevnik-skorepova";
import { searchAkordyKytary } from "./akordy-kytary";

export async function searchAllExternalServices(
  query: string,
  env: Env,
): Promise<ExternalSearchResult[]> {
  const searches = await Promise.allSettled([
    // searchPisnickyAkordy(query, env.PA_BEARER_TOKEN),
    searchZpevnikSkorepova(query, env.KV),
    // searchCifraClub(query),
    searchAkordyKytary(query)
  ]);

  const results = searches.flatMap((search) =>
    search.status === "fulfilled" ? search.value : [],
  );
  const failed = searches.filter((search) => search.status === "rejected");
  for (const { reason } of failed) console.error("External search failed:", reason);
  // One source being down is fine while another has results, but an empty list
  // would claim that the song isn't there.
  if (failed.length && !results.length) {
    throw new HTTPException(502, { message: "Some of the external sources are not responding" });
  }
  return results;
}
