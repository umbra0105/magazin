/**
 * Bloc CMS DE PROBĂ dintr-o extensie de interfață (Faza 19): câmpuri din lista închisă, randare cu datele validate. Trăiește în
 * fixture-urile de test; NU e în `extensions/`.
 */
import type { ExtensionBlockDefinition } from "@ecom/core";
import type { ExtensionBlockProps } from "@/extensions-map/block-types";

export const definition: ExtensionBlockDefinition = {
  key: "promo-proba",
  label: "Promoție (probă)",
  fields: [
    { name: "title", kind: "text", max: 80, required: true, label: "Titlu" },
    { name: "count", kind: "integer", min: 1, max: 9, label: "Număr" },
    { name: "tone", kind: "choice", options: ["info", "cald"], label: "Ton" },
    { name: "link", kind: "link", label: "Legătură" },
    { name: "image", kind: "media", label: "Imagine" },
    { name: "body", kind: "richText", label: "Text" },
  ],
  defaults: { title: "Promoție de probă", count: 3, tone: "info", link: "", image: null, body: "" },
};

export default function PromoProba({ data, images, RichText }: ExtensionBlockProps) {
  const image = data["image"] as { mediaId: string; alt: string } | null;
  const picture = image ? images[image.mediaId] : undefined;
  const link = String(data["link"] ?? "");
  return (
    <section
      data-ext-block="promo-proba"
      data-tone={String(data["tone"])}
      className="rounded-card bg-card p-6"
    >
      <h2 className="text-headline">{String(data["title"])}</h2>
      <p data-ext-count>{String(data["count"])}</p>
      {picture && image ? (
        <img src={picture.src} alt={image.alt} width={picture.width} height={picture.height} />
      ) : null}
      <RichText html={String(data["body"] ?? "")} />
      {link ? <a href={link}>Detalii</a> : null}
    </section>
  );
}
