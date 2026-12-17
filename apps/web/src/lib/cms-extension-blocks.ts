import { listExtensionBlocks } from "@ecom/core";
import { extensionsState } from "@ecom/extensions";
import "@/extensions-map/blocks"; // înregistrează blocurile din extensii în nucleu (Faza 19)
import type { BlockDefinitionView } from "@/components/admin/content/page-editor";

/**
 * Blocurile din extensii pentru lista «Adaugă bloc» și pentru formular (Faza 19). Formularul se desenează din câmpurile declarate;
 * etichetele vin din declarație (fără etichetă, numele câmpului). Cu modul sigur pornit nu se oferă blocuri noi din extensii.
 */
export function extensionBlockViews(): BlockDefinitionView[] {
  if (extensionsState().report?.mode === "safe") return [];
  return listExtensionBlocks().map(({ type, definition }) => ({
    type,
    fields: definition.fields,
    defaults: structuredClone(definition.defaults),
    texts: {
      name: definition.label,
      description: "",
      fields: Object.fromEntries(
        definition.fields.map((field) => [field.name, field.label ?? field.name]),
      ),
      choices: Object.fromEntries(
        definition.fields
          .filter((field) => field.kind === "choice")
          .map((field) => [
            field.name,
            Object.fromEntries(
              (field.kind === "choice" ? field.options : []).map((option) => [option, option]),
            ),
          ]),
      ),
    },
  }));
}
