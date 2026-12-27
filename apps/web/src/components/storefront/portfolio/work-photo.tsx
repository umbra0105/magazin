import type { PublicPhoto } from "@ecom/core";
import { StoreImage } from "@ecom/ui";

/** O fotografie din portofoliu: variantele procesate din biblioteca media, cu dimensiunile reale. */
export function WorkPhoto({
  photo,
  sizes,
  priority = false,
  className = "h-auto w-full",
}: {
  photo: PublicPhoto;
  sizes: string;
  priority?: boolean;
  className?: string;
}) {
  return (
    <StoreImage
      src={photo.image.src}
      {...(photo.image.srcSet ? { srcSet: photo.image.srcSet } : {})}
      alt={photo.alt}
      width={photo.image.width}
      height={photo.image.height}
      sizes={sizes}
      priority={priority}
      className={className}
    />
  );
}
