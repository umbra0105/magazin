import type { MediaFieldValue } from "@ecom/core";
import { StoreImage } from "@ecom/ui";
import type { BlockContext } from "./block-context";

/** O imagine de bloc, cu variantele procesate; lipsește cât nu e aleasă sau procesată. */
export function BlockImage({
  media,
  context,
  sizes,
  priority = false,
  className,
}: {
  media: MediaFieldValue | null | undefined;
  context: BlockContext;
  sizes: string;
  priority?: boolean;
  className?: string;
}) {
  const image = media ? context.images[media.mediaId] : undefined;
  if (!media || !image) return null;
  return (
    <StoreImage
      src={image.src}
      {...(image.srcSet ? { srcSet: image.srcSet } : {})}
      alt={media.alt}
      width={image.width}
      height={image.height}
      sizes={sizes}
      priority={priority}
      {...(className && { className })}
    />
  );
}

/** Are o imagine de arătat (aleasă și procesată)? */
export const hasImage = (
  media: MediaFieldValue | null | undefined,
  context: BlockContext,
): boolean => Boolean(media && context.images[media.mediaId]);
