import type { Block, BlockType } from "./definitions";

/**
 * Numele secțiunilor în adresă («/#servicii»): cel scris în bloc, altfel cel al tipului. Doar prima secțiune cu același nume
 * îl primește, ca adresa să ducă într-un singur loc. O secțiune fără ce arăta (galeria fără fotografii) nu are nume, deci
 * meniul nu trimite spre ea.
 */
const DEFAULT_ANCHORS: Partial<Record<BlockType, string>> = {
  serviceRing: "servicii",
  beforeAfter: "comparatie",
  gallery: "lucrari",
  featureBand: "special",
  processSteps: "cum-lucram",
  quoteForm: "oferta",
};

/** Are ce arăta vizitatorului? */
export function isSectionVisible(block: Block): boolean {
  if (block.type === "gallery") return block.data.items.some((item) => item.image !== null);
  return true;
}

/** Id-ul blocului → numele lui în adresă (doar pentru secțiunile vizibile care au unul). */
export function blockAnchors(blocks: readonly Block[]): ReadonlyMap<string, string> {
  const anchors = new Map<string, string>();
  const used = new Set<string>();
  for (const block of blocks) {
    if (block.hidden === true || !isSectionVisible(block)) continue;
    const own = "anchor" in block.data ? block.data.anchor : undefined;
    const name = own ?? DEFAULT_ANCHORS[block.type];
    if (!name || used.has(name)) continue;
    used.add(name);
    anchors.set(block.id, name);
  }
  return anchors;
}
