import { describe, expect, it } from "vitest";

import { matchingResults, parseSearchPage, tempoRelation } from "./common";

const card = (slug: string, artist: string, title: string, key: string, bpm: number) => `
  <a class="hover:bg-foreground/5 flex flex-col" href="/@${slug}">
    <div class="flex-1"><p class="text-sm"> ${artist} </p><p class="pr-2"> ${title} </p></div>
    <div><span class="text-xs uppercase">Key</span> <span class="text-nowrap">${key}</span></div>
    <div><span class="text-xs uppercase">Duration</span> <span class="text-nowrap"> 3:32 </span></div>
    <div><span class="text-xs uppercase">BPM</span> <span class="text-nowrap"> ${bpm} </span></div>
  </a>`;

describe("songbpm.com reference lookup", () => {
  it("parses result cards and keeps only the matching song", () => {
    const html =
      card("buty/nad-stadem-koni-x", "Buty", "Nad Stadem Koni", "D", 100) +
      card("buty/nad-stadem-koni-live-y", "Buty", "Nad Stadem Koni - Live", "D", 83) +
      card("zeronin/catharsis-z", "Zeronin", "Catharsis &amp; More", "B", 95);
    const results = parseSearchPage(html);
    expect(results).toHaveLength(3);
    expect(results[0]).toEqual({
      url: "/@buty/nad-stadem-koni-x", artist: "Buty", title: "Nad Stadem Koni", key: "D", duration: "3:32", bpm: 100,
    });
    expect(results[2].title).toBe("Catharsis & More");
    expect(matchingResults(results, "Buty", "Nad stádem koní").map((r) => r.bpm)).toEqual([100, 83]);
  });

  it("names the usual tempo mistakes", () => {
    expect(tempoRelation(70, [138])).toBe("half");
    expect(tempoRelation(150, [100])).toBe("3:2");
    expect(tempoRelation(127, [126])).toBe("same");
    expect(tempoRelation(110, [140])).toBe("different");
    expect(tempoRelation(110, [])).toBeNull();
  });
});
