export { KIT_IDS, KIT_TEXT_IDS, type KitId, type KitTextsId } from "./ids";
export { KITS, KIT_TEXTS, findKit, findKitTexts, homeBlocksOf, pageBlocksOf } from "./registry";
export type { Kit, KitPage, KitTexts } from "./types";
export {
  KitService,
  applyKitSchema,
  changeTextsSchema,
  type KitApplyResult,
  type KitDeps,
  type KitSwitchResult,
} from "./kit-service";
