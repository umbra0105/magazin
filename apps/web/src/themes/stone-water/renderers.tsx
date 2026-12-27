import type { BlockRenderers } from "@/components/blocks/block-context";
import { StoneHero } from "./hero";

/** Blocurile pe care tema «Piatră și apă» le desenează altfel; restul folosesc marcajul comun, îmbrăcat de `theme.css`. */
export const stoneWaterRenderers: Partial<BlockRenderers> = {
  hero: StoneHero,
};
