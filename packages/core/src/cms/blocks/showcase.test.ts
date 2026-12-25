import { describe, expect, it } from "vitest";
import { blockAnchors } from "./anchors";
import { blockMediaIds, normalizeBlocks, parseStoredBlocks } from "./content";
import { createDefaultBlockData } from "./content";

/** Secțiunile de prezentare: ascunderea, numele din adresă și imaginile încărcate în locul pictogramelor. */
const ring = (over: Record<string, unknown> = {}) => ({
  id: "cerc000001",
  type: "serviceRing",
  data: createDefaultBlockData("serviceRing"),
  ...over,
});
const media = { mediaId: "mediaaaaaaaaaaaaaaaaaaaaa", alt: "Pictograma" };

describe("secțiuni ascunse", () => {
  it("«hidden» se păstrează la scriere și la citire; fără el, blocul rămâne cum era", () => {
    const [hidden, shown] = normalizeBlocks([ring({ hidden: true }), ring({ id: "cerc000002" })]);
    expect(hidden!.hidden).toBe(true);
    expect(shown).not.toHaveProperty("hidden");
    expect(parseStoredBlocks([ring({ hidden: true })]).blocks[0]!.hidden).toBe(true);
    expect(parseStoredBlocks([ring({ hidden: "da" })]).blocks[0]).not.toHaveProperty("hidden");
  });

  it("o secțiune ascunsă nu primește nume în adresă", () => {
    const blocks = normalizeBlocks([ring({ hidden: true }), ring({ id: "cerc000002" })]);
    expect([...blockAnchors(blocks)]).toEqual([["cerc000002", "servicii"]]);
  });
});

describe("imagini în locul pictogramelor și al desenelor", () => {
  it("serviciile și etapele acceptă o imagine proprie, numărată la fișierele folosite", () => {
    const service = {
      icon: "design",
      iconImage: media,
      title: "A",
      text: "",
      image: null,
      href: "",
    };
    const step = { drawing: "visit", drawingImage: media, title: "A", text: "" };
    const blocks = normalizeBlocks([
      {
        ...ring(),
        data: { title: "T", text: "", linkLabel: "", services: [service, service, service] },
      },
      { id: "etape00001", type: "processSteps", data: { title: "T", steps: [step, step] } },
    ]);
    expect(blockMediaIds(blocks)).toEqual([media.mediaId]);
  });
});
