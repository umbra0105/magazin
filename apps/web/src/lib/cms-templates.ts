import { PAGE_TEMPLATES, type BlockType } from "@ecom/core";

export interface TemplateView {
  id: string;
  name: string;
  description: string;
  blocks: readonly BlockType[];
}

/** Ce arată cardurile de alegere: numele, descrierea și tipurile blocurilor; datele blocurilor rămân pe server. */
export const templateViews = (): TemplateView[] =>
  PAGE_TEMPLATES.map((template) => ({
    id: template.id,
    name: template.name,
    description: template.description,
    blocks: template.blocks.map((block) => block.type),
  }));
