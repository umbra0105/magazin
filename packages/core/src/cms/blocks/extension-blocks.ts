/**
 * Blocuri CMS noi din extensii de interfață (Faza 19). O extensie declară un bloc cu câmpuri dintr-o listă ÎNCHISĂ (text, text pe
 * mai multe rânduri, număr, alegere, legătură, imagine din biblioteca media, text îmbogățit); schema Zod se CONSTRUIEȘTE din
 * declarație (nu o aduce extensia), deci nu poate fi mai largă decât câmpurile declarate. Formularul din admin se desenează din
 * aceleași câmpuri (ca la blocurile de bază), iar orice HTML trece prin `sanitizeBlockHtml` (vezi `content.ts`): un bloc nu poate
 * pune în pagină conținut nesanitizat. Tipul din bază e «ext-<cheie>»; dacă extensia dispare, blocul se SARE la citire, pagina rămâne.
 *
 * Registrul stă pe `globalThis` (copii separate ale modulului în build-ul de producție ar vedea altfel registre diferite).
 */
import { z } from "zod";
import {
  choice,
  intBetween,
  linkValue,
  mediaValue,
  optionalText,
  requiredText,
  type FieldSpec,
} from "./fields";

export const EXTENSION_BLOCK_PREFIX = "ext-";
export const EXTENSION_BLOCK_REGISTRY_KEY: unique symbol = Symbol.for(
  "ecom.cms.extension-blocks.v1",
);

const KEY_PATTERN = /^[a-z][a-z0-9-]{0,30}$/;
const FIELD_NAME_PATTERN = /^[a-z][A-Za-z0-9]{0,30}$/;
const MAX_FIELDS = 20;
const MAX_TEXT = 500;
const MAX_TEXTAREA = 2000;
const MAX_RICH_TEXT = 20_000;

/** Câmpurile pe care o extensie le poate declara: doar acestea (fără produse, categorii, elemente repetate sau condiții). */
export type ExtensionFieldSpec = Extract<
  FieldSpec,
  { kind: "text" | "textarea" | "integer" | "choice" | "link" | "media" | "richText" }
> & {
  /** Eticheta câmpului în formular (text simplu, cel mult 60 de caractere); fără ea se arată numele câmpului. */
  readonly label?: string;
};

export interface ExtensionBlockDefinition {
  /** Cheia blocului: litere mici, cifre și cratime; tipul din bază e `ext-<cheie>`. */
  key: string;
  /** Numele din lista de blocuri a editorului (text simplu). */
  label: string;
  fields: readonly ExtensionFieldSpec[];
  /** Valorile unui bloc nou; trebuie să treacă de schema construită din câmpuri. */
  defaults: Record<string, unknown>;
}

export interface RegisteredExtensionBlock {
  type: string;
  definition: ExtensionBlockDefinition;
  schema: z.ZodType<Record<string, unknown>>;
}

interface RegistryState {
  blocks: Map<string, RegisteredExtensionBlock>;
}

function state(): RegistryState {
  const holder = globalThis as unknown as Record<symbol, RegistryState | undefined>;
  let current = holder[EXTENSION_BLOCK_REGISTRY_KEY];
  if (!current) {
    current = { blocks: new Map() };
    holder[EXTENSION_BLOCK_REGISTRY_KEY] = current;
  }
  return current;
}

export function resetExtensionBlocksForTests(): void {
  delete (globalThis as unknown as Record<symbol, unknown>)[EXTENSION_BLOCK_REGISTRY_KEY];
}

export function extensionBlockType(key: string): string {
  return `${EXTENSION_BLOCK_PREFIX}${key}`;
}

/** Tipul arată ca un bloc din extensie (forma, nu existența în registru). */
export function isExtensionBlockTypeShape(type: unknown): type is string {
  return (
    typeof type === "string" &&
    type.startsWith(EXTENSION_BLOCK_PREFIX) &&
    KEY_PATTERN.test(type.slice(EXTENSION_BLOCK_PREFIX.length))
  );
}

export function getExtensionBlock(type: unknown): RegisteredExtensionBlock | null {
  if (!isExtensionBlockTypeShape(type)) return null;
  return state().blocks.get(type) ?? null;
}

export function listExtensionBlocks(): RegisteredExtensionBlock[] {
  return [...state().blocks.values()];
}

const isPlain = (text: string): boolean =>
  !/[<>]/.test(text) && ![...text].some((c) => (c.codePointAt(0) ?? 0) < 32);

/** Schema unui câmp, construită din declarație. */
function fieldSchema(field: ExtensionFieldSpec): z.ZodType {
  switch (field.kind) {
    case "text":
      return field.required
        ? requiredText(field.max, "Câmp obligatoriu.")
        : optionalText(field.max);
    case "textarea":
      return optionalText(field.max);
    case "integer":
      return intBetween(field.min, field.max);
    case "choice":
      return choice(field.options as unknown as readonly [string, ...string[]]);
    case "link":
      return linkValue;
    case "media":
      return mediaValue;
    case "richText":
      return z
        .string({ error: "Valoare invalidă." })
        .max(MAX_RICH_TEXT, { error: "Textul e prea lung." });
  }
}

function buildSchema(fields: readonly ExtensionFieldSpec[]): z.ZodType<Record<string, unknown>> {
  const shape = Object.fromEntries(fields.map((field) => [field.name, fieldSchema(field)]));
  return z.strictObject(shape) as unknown as z.ZodType<Record<string, unknown>>;
}

/** Motivul pentru care o declarație se respinge, sau `null` dacă e în regulă. */
function declarationProblem(definition: ExtensionBlockDefinition): string | null {
  if (typeof definition.key !== "string" || !KEY_PATTERN.test(definition.key)) {
    return "cheie invalidă (litere mici, cifre, cratime)";
  }
  if (
    typeof definition.label !== "string" ||
    definition.label.trim().length === 0 ||
    definition.label.length > 60 ||
    !isPlain(definition.label)
  ) {
    return "etichetă invalidă (1–60 de caractere, text simplu)";
  }
  if (
    !Array.isArray(definition.fields) ||
    definition.fields.length === 0 ||
    definition.fields.length > MAX_FIELDS
  ) {
    return `între 1 și ${MAX_FIELDS} câmpuri`;
  }
  const names = new Set<string>();
  for (const field of definition.fields) {
    if (!field || typeof field.name !== "string" || !FIELD_NAME_PATTERN.test(field.name))
      return "nume de câmp invalid";
    if (names.has(field.name)) return `câmp duplicat: ${field.name}`;
    if (
      field.label !== undefined &&
      (typeof field.label !== "string" ||
        field.label.length === 0 ||
        field.label.length > 60 ||
        !isPlain(field.label))
    ) {
      return `câmpul ${field.name}: etichetă invalidă`;
    }
    names.add(field.name);
    switch (field.kind) {
      case "text":
        if (!Number.isInteger(field.max) || field.max < 1 || field.max > MAX_TEXT)
          return `câmpul ${field.name}: lungime invalidă`;
        break;
      case "textarea":
        if (!Number.isInteger(field.max) || field.max < 1 || field.max > MAX_TEXTAREA)
          return `câmpul ${field.name}: lungime invalidă`;
        break;
      case "integer":
        if (!Number.isInteger(field.min) || !Number.isInteger(field.max) || field.min > field.max)
          return `câmpul ${field.name}: interval invalid`;
        break;
      case "choice":
        if (
          !Array.isArray(field.options) ||
          field.options.length === 0 ||
          field.options.length > 20 ||
          field.options.some(
            (o: unknown) => typeof o !== "string" || o.length === 0 || o.length > 40,
          )
        ) {
          return `câmpul ${field.name}: variante invalide`;
        }
        break;
      case "link":
      case "media":
      case "richText":
        break;
      default:
        return `tip de câmp nepermis: ${String((field as { kind?: unknown }).kind).slice(0, 20)}`;
    }
  }
  return null;
}

export interface RegisterResult {
  registered: string[];
  rejected: { key: string; reason: string }[];
}

/**
 * Înlocuiește TOATE blocurile din extensii cu cele declarate. O declarație invalidă (sau cu cheie deja luată) se respinge cu motiv;
 * celelalte rămân. Nu aruncă.
 */
export function registerExtensionBlocks(
  definitions: readonly ExtensionBlockDefinition[],
): RegisterResult {
  const blocks = new Map<string, RegisteredExtensionBlock>();
  const registered: string[] = [];
  const rejected: RegisterResult["rejected"] = [];
  for (const definition of definitions) {
    const key = String((definition as { key?: unknown })?.key ?? "?").slice(0, 40);
    try {
      const problem = declarationProblem(definition);
      if (problem) {
        rejected.push({ key, reason: problem });
        continue;
      }
      const type = extensionBlockType(definition.key);
      if (blocks.has(type)) {
        rejected.push({ key, reason: "cheie deja folosită de alt bloc" });
        continue;
      }
      const schema = buildSchema(definition.fields);
      if (!schema.safeParse(definition.defaults).success) {
        rejected.push({ key, reason: "valorile implicite nu respectă câmpurile declarate" });
        continue;
      }
      blocks.set(type, { type, definition, schema });
      registered.push(type);
    } catch {
      rejected.push({ key, reason: "declarație ilizibilă" });
    }
  }
  state().blocks = blocks;
  return { registered, rejected };
}
