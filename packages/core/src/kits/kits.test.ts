import { cmsShowcaseTextsRo } from "@ecom/shared/cms-texts-ro";
import { describe, expect, it } from "vitest";
import { blockAnchors } from "../cms/blocks/anchors";
import { normalizeBlocks } from "../cms/blocks/content";
import { isReservedPageSlug } from "../cms/page-slug";
import { isSafeLink } from "../cms/links";
import { KIT_IDS, KIT_TEXT_IDS } from "./ids";
import { KITS, KIT_TEXTS, homeBlocksOf, pageBlocksOf } from "./registry";

/**
 * Kiturile și seturile de texte sunt DATE: fiecare set completează fiecare secțiune a fiecărui kit, trece aceleași scheme ca
 * blocurile scrise din admin, iar setul neutru nu pomenește nimic dintr-un domeniu anume.
 */
const POOL_WORDS = /piscin|saun|bazin|înot|jacuzzi|filtr|clor|liner|mozaic|șezlong/i;

const everyKitAndText = KITS.flatMap((kit) => KIT_TEXTS.map((texts) => ({ kit, texts })));

describe("registrul kiturilor", () => {
  it("cheile din listă au fiecare datele lor", () => {
    expect(KITS.map((kit) => kit.id)).toEqual([...KIT_IDS]);
    expect(KIT_TEXTS.map((texts) => texts.id)).toEqual([...KIT_TEXT_IDS]);
  });

  it.each(everyKitAndText)(
    "$kit.id cu textele $texts.id: pagina de start și paginile trec schemele blocurilor",
    ({ kit, texts }) => {
      const home = normalizeBlocks(homeBlocksOf(kit, texts));
      expect(home.map((block) => block.type)).toEqual([...kit.sections]);
      for (const page of texts.pages) {
        expect(isReservedPageSlug(page.slug), page.slug).toBe(false);
        expect(normalizeBlocks(pageBlocksOf(page)).length, page.slug).toBeGreaterThan(0);
      }
      for (const item of texts.menu) expect(isSafeLink(item.url), item.url).toBe(true);
      // fiecare «/#…» din meniu trimite la o secțiune care există
      const anchors = new Set(blockAnchors(home).values());
      for (const { url } of texts.menu) {
        const name = url.split("#")[1];
        // galeria fără fotografii nu are ancoră: meniul o ascunde singur
        if (name && name !== "lucrari") expect([...anchors], url).toContain(name);
      }
    },
  );

  it("nimic din kit, din setul neutru și din textele implicite nu pomenește piscine sau saune", () => {
    const neutral = KIT_TEXTS.find((texts) => texts.id === "neutral")!;
    for (const value of [...KITS, neutral, cmsShowcaseTextsRo]) {
      expect(JSON.stringify(value)).not.toMatch(POOL_WORDS);
    }
    expect(JSON.stringify(KIT_IDS)).not.toMatch(/pool|sauna/i);
  });

  it("niciun set nu pune cifre de prezentare (prețuri, procente, ani, «360°»)", () => {
    for (const texts of KIT_TEXTS) {
      expect(JSON.stringify(texts.home), texts.id).not.toMatch(/\d\s*(°|%|lei|de ani|ani de)/i);
    }
  });
});
