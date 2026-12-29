import { MediaText, StoreImage, storeButtonVariants } from "@ecom/ui";
import { ContentLink } from "@/components/storefront/menu-link";
import type { BlockProps } from "./block-context";
import { blockButton, blockText } from "./block-text";
import { marked } from "./edit-mark";

export function MediaTextBlock({ data, context, first }: BlockProps<"textWithImage">) {
  const image = data.image ? context.images[data.image.mediaId] : undefined;
  const button = blockButton(data.buttonLabel, data.buttonHref, context);
  return (
    <MediaText
      title={marked(context, "title", blockText(data.title, context) ?? "")}
      text={marked(context, "text", blockText(data.text, context))}
      imagePosition={data.imagePosition}
      media={
        image && data.image
          ? marked(
              context,
              "image",
              <StoreImage
                src={image.src}
                {...(image.srcSet ? { srcSet: image.srcSet } : {})}
                alt={data.image.alt}
                width={image.width}
                height={image.height}
                sizes="(min-width: 64rem) 50vw, 100vw"
                priority={first}
              />,
            )
          : undefined
      }
      actions={
        button ? (
          <ContentLink link={button.link} className={storeButtonVariants({ variant: "secondary" })}>
            {marked(context, "buttonLabel buttonHref", button.label)}
          </ContentLink>
        ) : undefined
      }
    />
  );
}
