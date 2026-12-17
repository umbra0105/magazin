import { extensionsState } from "@ecom/extensions";
import type { PageImage } from "@ecom/core";
import { EXTENSION_BLOCKS } from "@/extensions-map/blocks";
import { RichTextView } from "@/components/rich-text/rich-text";
import { renderBlockHtml } from "@/lib/block-rich-text";
import { ExtensionBoundary } from "./extension-boundary";

/** Textul îmbogățit al unui bloc din extensie: re-sanitizat la fiecare afișare, desenat doar prin componenta comună. */
async function ExtensionRichText({ html }: { html: string }) {
  const clean = await renderBlockHtml(html);
  return clean ? <RichTextView html={clean} /> : null;
}

/**
 * Un bloc din extensie (Faza 19), randat cu datele deja validate. Fără modulul lui (extensia a dispărut din imagine) sau cu modul
 * sigur pornit, blocul NU se desenează (rămâne în bază). O eroare de randare e izolată de `ExtensionBoundary`.
 */
export function ExtensionBlockView({
  type,
  data,
  images,
}: {
  type: string;
  data: Record<string, unknown>;
  images: Record<string, PageImage>;
}) {
  if (extensionsState().report?.mode === "safe") return null;
  const registered = EXTENSION_BLOCKS.find((candidate) => `ext-${candidate.key}` === type);
  if (!registered) return null;
  const Render = registered.Render;
  return (
    <ExtensionBoundary>
      <Render data={data} images={images} RichText={ExtensionRichText} />
    </ExtensionBoundary>
  );
}
