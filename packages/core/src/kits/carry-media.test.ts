import { describe, expect, it } from "vitest";
import type { Block } from "../cms/blocks/definitions";
import { carryMedia } from "./carry-media";

const photo = (mediaId: string) => ({ mediaId, alt: `foto ${mediaId}` });
const block = (type: string, data: Record<string, unknown>, extra = {}) =>
  ({ id: type, type, data, ...extra }) as unknown as Block;

describe("rescrierea paginii de start păstrează fotografiile", () => {
  it("fotografiile trec în secțiunea de același fel; textele sunt cele noi", () => {
    const before = [
      block("slideshowHero", { title: "Al meu", slides: [{ image: photo("a") }] }),
      block("beforeAfter", { title: "x", beforeImage: photo("b"), afterImage: null }),
      block("gallery", { title: "x", items: [{ image: photo("c"), caption: "Lucrare" }] }),
    ];
    const next = [
      block("slideshowHero", { title: "Nou", slides: [] }),
      block("beforeAfter", { title: "Nou", beforeImage: null, afterImage: null }),
      block("gallery", { title: "Nou", items: [] }),
    ];
    const out = carryMedia(before, next).map((entry) => entry.data) as Record<string, unknown>[];
    expect(out[0]).toEqual({ title: "Nou", slides: [{ image: photo("a") }] });
    expect(out[1]).toEqual({ title: "Nou", beforeImage: photo("b"), afterImage: null });
    expect(out[2]).toEqual({ title: "Nou", items: [{ image: photo("c"), caption: "Lucrare" }] });
  });

  it("serviciile și etapele își primesc fotografiile după pictogramă, nu după poziție", () => {
    const before = [
      block("serviceRing", {
        services: [
          { icon: "light", title: "L", image: photo("l"), iconImage: null },
          { icon: "design", title: "P", image: photo("p"), iconImage: photo("i") },
        ],
      }),
      block("processSteps", { steps: [{ drawing: "offer", drawingImage: photo("o") }] }),
    ];
    const next = [
      block("serviceRing", {
        services: [
          { icon: "design", title: "Proiect", image: null, iconImage: null },
          { icon: "build", title: "Construcție", image: null, iconImage: null },
        ],
      }),
      block("processSteps", {
        steps: [
          { drawing: "visit", drawingImage: null },
          { drawing: "offer", drawingImage: null },
        ],
      }),
    ];
    const [ring, steps] = carryMedia(before, next).map((entry) => entry.data) as unknown as [
      { services: { image: unknown; iconImage: unknown }[] },
      { steps: { drawingImage: unknown }[] },
    ];
    expect(ring.services[0]).toMatchObject({ image: photo("p"), iconImage: photo("i") });
    expect(ring.services[1]).toMatchObject({ image: null });
    expect(steps.steps.map((step) => step.drawingImage)).toEqual([null, photo("o")]);
  });

  it("secțiunea ascunsă rămâne ascunsă", () => {
    const [out] = carryMedia(
      [block("gallery", { items: [] }, { hidden: true })],
      [block("gallery", { items: [] })],
    );
    expect(out!.hidden).toBe(true);
  });
});
