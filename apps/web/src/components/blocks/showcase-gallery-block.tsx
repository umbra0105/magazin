import { StoreImage } from "@ecom/ui";
import type { BlockProps } from "./block-context";
import { blockText } from "./block-text";
import { SnapGallery } from "./showcase-gallery";
import { ShowcaseSection, ShowcaseTitle } from "./showcase-section";

/** Galeria de lucrări. Fără nicio fotografie, secțiunea lipsește cu totul. */
export function GalleryBlock({ data, context, anchor }: BlockProps<"gallery">) {
  const items = data.items.flatMap((item, index) => {
    const image = item.image ? context.images[item.image.mediaId] : undefined;
    if (!image || !item.image) return [];
    const caption = blockText(item.caption, context);
    const text = blockText(item.text, context);
    return [
      <figure key={index} className="showcase-shot">
        <StoreImage
          src={image.src}
          {...(image.srcSet ? { srcSet: image.srcSet } : {})}
          alt={item.image.alt}
          width={image.width}
          height={image.height}
          sizes="(min-width: 64rem) 30vw, (min-width: 48rem) 45vw, 82vw"
          className="size-full object-cover"
        />
        {caption || text ? (
          <figcaption>
            {caption ? <strong className="block text-lg">{caption}</strong> : null}
            {text ? <span className="block text-sm">{text}</span> : null}
          </figcaption>
        ) : null}
      </figure>,
    ];
  });
  if (items.length === 0) return null;
  const title = blockText(data.title, context) ?? "";
  return (
    <ShowcaseSection block="gallery" anchor={anchor} tone="muted">
      <ShowcaseTitle align="start" title={title} />
      <SnapGallery label={title} items={items} />
    </ShowcaseSection>
  );
}
