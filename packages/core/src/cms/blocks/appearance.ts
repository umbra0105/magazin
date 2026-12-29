import type { BlockType } from "./definitions";

/**
 * ASPECTUL unei secțiuni: doar variante fixe, pe care fiecare temă le desenează în felul ei (nu există valori libere).
 * Lipsa unei variante = cum arăta secțiunea dintotdeauna, deci blocurile deja salvate rămân neschimbate.
 */
export const APPEARANCE_OPTIONS = {
  background: ["plain", "tinted", "dark"],
  align: ["left", "center"],
  photo: ["left", "right"],
  spaceTop: ["none", "small", "large"],
  spaceBottom: ["none", "small", "large"],
} as const;

export type AppearanceKey = keyof typeof APPEARANCE_OPTIONS;

export type BlockStyle = {
  -readonly [K in AppearanceKey]?: (typeof APPEARANCE_OPTIONS)[K][number];
};

export const APPEARANCE_KEYS = Object.keys(APPEARANCE_OPTIONS) as AppearanceKey[];

type Allowed = {
  readonly [K in AppearanceKey]?: readonly (typeof APPEARANCE_OPTIONS)[K][number][];
};

const space = {
  spaceTop: APPEARANCE_OPTIONS.spaceTop,
  spaceBottom: APPEARANCE_OPTIONS.spaceBottom,
} as const;
const align = { align: APPEARANCE_OPTIONS.align } as const;
const photo = { photo: APPEARANCE_OPTIONS.photo } as const;
/** Secțiunile care au deja o casetă sau un formular rămân pe fundal deschis: altfel textul lor nu s-ar mai citi. */
const lightBackground = { background: ["plain", "tinted"] } as const;
const anyBackground = { background: APPEARANCE_OPTIONS.background } as const;

/**
 * Ce se poate alege la fiecare tip de secțiune. La «pași», «puncte» și «titlu și text» fundalul este câmpul lor `tone`, iar
 * la «text cu imagine» poziția fotografiei este câmpul `imagePosition`: editorul le arată tot la «Aspect».
 */
export const BLOCK_APPEARANCE: Readonly<Record<BlockType, Allowed>> = {
  hero: { ...align, ...photo, ...space },
  featuredCategories: { ...lightBackground, ...align, ...space },
  products: { ...lightBackground, ...space },
  benefitsBar: space,
  brands: { ...lightBackground, ...align, ...space },
  campaignBanner: { ...photo, ...space },
  textWithImage: { ...lightBackground, ...space },
  richText: { ...lightBackground, ...align, ...space },
  blogPosts: { ...lightBackground, ...space },
  intro: { ...anyBackground, ...align, ...space },
  cards: { ...anyBackground, ...align, ...space },
  beforeAfter: { ...anyBackground, ...align, ...space },
  featureBand: { ...photo, ...space },
  callToAction: { ...align, ...space },
  steps: { ...align, ...space },
  pointList: { ...align, ...space },
  titledText: { ...align, ...space },
  questions: { ...anyBackground, ...align, ...space },
  photoGroup: { ...anyBackground, ...space },
  portfolioWorks: { ...anyBackground, ...align, ...space },
  contactForm: { ...lightBackground, ...photo, ...space },
  pageContent: {},
};

const isAllowed = (type: BlockType, key: string, value: unknown): boolean => {
  if (!Object.hasOwn(APPEARANCE_OPTIONS, key)) return false;
  const options: readonly string[] = BLOCK_APPEARANCE[type][key as AppearanceKey] ?? [];
  return typeof value === "string" && options.includes(value);
};

/** Aspectul primit sau citit: variantele permise ale tipului și, separat, cheile care nu trec. */
export function readBlockStyle(
  type: BlockType,
  input: unknown,
): { style?: BlockStyle; rejected: string[] } {
  if (input === undefined || input === null) return { rejected: [] };
  if (typeof input !== "object" || Array.isArray(input)) return { rejected: [""] };
  const style: Record<string, string> = {};
  const rejected: string[] = [];
  for (const [key, value] of Object.entries(input)) {
    if (isAllowed(type, key, value)) style[key] = value as string;
    else rejected.push(key);
  }
  return {
    ...(Object.keys(style).length > 0 && { style: style as BlockStyle }),
    rejected,
  };
}
