import { MediaText, StoreImage, storeButtonVariants } from "@ecom/ui";
import { ContentLink } from "@/components/storefront/menu-link";
import type { BlockProps } from "./block-context";
import { blockButton, blockText } from "./block-text";

export function MediaTextBlock({ data, context, first }: BlockProps<"textWithImage">) {
  const image = data.image ? context.images[data.image.mediaId] : undefined;
  const button = blockButton(data.buttonLabel, data.buttonHref, context);
  return (
    <MediaText
      title={blockText(data.title, context) ?? ""}
      text={blockText(data.text, context)}
      imagePosition={data.imagePosition}
      media={
        image && data.image ? (
          <StoreImage
            src={image.src}
            {...(image.srcSet ? { srcSet: image.srcSet } : {})}
            alt={data.image.alt}
            width={image.width}
            height={image.height}
            sizes="(min-width: 64rem) 50vw, 100vw"
            priority={first}
          />
        ) : undefined
      }
      actions={
        button ? (
          <ContentLink link={button.link} className={storeButtonVariants({ variant: "secondary" })}>
            {button.label}
          </ContentLink>
        ) : undefined
      }
    />
  );
}
