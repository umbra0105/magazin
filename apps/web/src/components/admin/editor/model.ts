import type { BlockStyle } from "@ecom/core";
import type { EditorBlock } from "./types";

/** Operațiile editorului pe secțiuni: funcții pure, fără ecran. */

/** Câmpurile din registru care țin de cum arată secțiunea: se aleg la «Aspect», nu la «Conținut». */
export const LOOK_FIELDS: ReadonlySet<string> = new Set([
  "tone",
  "imagePosition",
  "height",
  "effect",
]);

export const newBlockId = (): string =>
  `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

export function moveAt<T>(list: readonly T[], index: number, delta: number): T[] {
  const next = [...list];
  const target = index + delta;
  if (index < 0 || index >= next.length || target < 0 || target >= next.length) return next;
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item as T);
  return next;
}

export function withHidden<T extends object>(value: T, hidden: boolean): T {
  const rest = { ...value } as T & { hidden?: true };
  delete rest.hidden;
  return hidden ? { ...rest, hidden: true } : rest;
}

export const copyBlock = (block: EditorBlock, id: string): EditorBlock => ({
  ...structuredClone(block),
  id,
});

export function insertAfter(
  blocks: readonly EditorBlock[],
  afterId: string | null,
  block: EditorBlock,
): EditorBlock[] {
  const at = blocks.findIndex((one) => one.id === afterId);
  const next = [...blocks];
  next.splice(at < 0 ? next.length : at + 1, 0, block);
  return next;
}

/** JSON cu cheile în ordine: aceleași date, scrise altfel, nu înseamnă o modificare. */
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, one: unknown) =>
    one && typeof one === "object" && !Array.isArray(one)
      ? Object.fromEntries(Object.entries(one).sort(([a], [b]) => a.localeCompare(b)))
      : one,
  );

export interface BlockForm {
  data: Record<string, unknown>;
  style: BlockStyle | undefined;
}

const comparable = ({ data, style }: BlockForm) =>
  canonical({ data, style: style && Object.keys(style).length > 0 ? style : null });

export const isDirty = (saved: EditorBlock, form: BlockForm): boolean =>
  comparable({ data: saved.data, style: saved.style }) !== comparable(form);

export type ClickedView =
  | { kind: "fields"; names: string[] }
  | { kind: "item"; list: string; index: number; names: string[] };

const ITEM_PATH = /^([A-Za-z]+)\.(\d+)(?:\.([A-Za-z]+))?$/;

/** Din căile marcate pe elementul apăsat, câmpurile de arătat în panou; `null` = toată secțiunea. */
export function clickedView({
  fields = [],
  item,
}: {
  fields?: readonly string[] | undefined;
  item?: string | undefined;
}): ClickedView | null {
  const first = fields[0] ?? item;
  if (!first) return null;
  const match = ITEM_PATH.exec(first);
  if (!match) return { kind: "fields", names: [...fields] };
  return {
    kind: "item",
    list: match[1] as string,
    index: Number(match[2]),
    names: fields.flatMap((path) => ITEM_PATH.exec(path)?.[3] ?? []),
  };
}
