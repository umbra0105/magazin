/** Manifestul unei extensii (`extension.json`), validat cu Zod: nimic din el nu se folosește nevalidat. */
import { isValidSemver } from "@ecom/config";
import { z } from "zod";
import {
  isEventName,
  isFilterName,
  type ExtensionEventName,
  type ExtensionFilterName,
} from "./hook-points";

/** Numele extensiei = numele folderului: litere mici, cifre și cratime. */
export const EXTENSION_NAME_PATTERN = /^[a-z0-9][a-z0-9-]{0,47}$/;
/** Foldere rezervate pentru extensiile de interfață (la construirea imaginii): nu sunt extensii de rulare. */
export const RESERVED_FOLDERS = ["overrides", "blocks"] as const;
export const MAX_MANIFEST_BYTES = 64 * 1024;

const SEGMENT = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/;

/** Cale relativă de fișier, cu `/`, fără `..`, fără rădăcină, fără bară inversă, doar `.mjs` sau `.js`. */
export function isSafeRelativeEntry(entry: string): boolean {
  if (entry.length === 0 || entry.length > 120 || entry.includes("\\") || entry.includes("\0"))
    return false;
  if (!/\.(mjs|js)$/.test(entry)) return false;
  return entry
    .split("/")
    .every((segment) => segment !== ".." && segment !== "." && SEGMENT.test(segment));
}

const semver = z
  .string()
  .refine(isValidSemver, { error: "versiune semantică invalidă (ex. 1.0.0)" });

export const manifestSchema = z
  .object({
    name: z
      .string()
      .regex(EXTENSION_NAME_PATTERN, { error: "nume invalid (litere mici, cifre, cratime)" }),
    version: semver,
    description: z.string().max(300).default(""),
    /** Versiunea de core compatibilă: `min` inclus, `max` exclus (opțional). */
    core: z.object({ min: semver, max: semver.optional() }).strict(),
    entry: z.string().refine(isSafeRelativeEntry, { error: "cale de intrare nepermisă" }),
    hooks: z
      .object({
        events: z
          .array(z.string().refine(isEventName, { error: "eveniment inexistent" }))
          .max(16)
          .default([]),
        filters: z
          .array(z.string().refine(isFilterName, { error: "filtru inexistent" }))
          .max(16)
          .default([]),
      })
      .strict()
      .default({ events: [], filters: [] }),
  })
  .strict();

export interface ExtensionManifest {
  name: string;
  version: string;
  description: string;
  core: { min: string; max?: string };
  entry: string;
  hooks: { events: ExtensionEventName[]; filters: ExtensionFilterName[] };
}

export type ManifestResult =
  { ok: true; manifest: ExtensionManifest } | { ok: false; reason: string };

export function parseManifest(text: string): ManifestResult {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, reason: "extension.json nu e JSON valid" };
  }
  const parsed = manifestSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path.join(".") || "manifest";
    return {
      ok: false,
      reason: `manifest invalid: ${path}: ${issue?.message ?? "valoare greșită"}`.slice(0, 200),
    };
  }
  return { ok: true, manifest: parsed.data as ExtensionManifest };
}
