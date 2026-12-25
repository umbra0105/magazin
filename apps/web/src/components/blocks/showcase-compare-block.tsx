import { StoreImage, cn, storeButtonVariants } from "@ecom/ui";
import { ContentLink } from "@/components/storefront/menu-link";
import type { BlockProps } from "./block-context";
import { blockText } from "./block-text";
import { CompareSlider } from "./showcase-compare";
import { showcaseButton } from "./showcase-links";
import { ShowcaseSection, ShowcaseTitle } from "./showcase-section";

/** Înainte și după. Comparația apare doar cu ambele fotografii; textul și butonul rămân oricum. */
export function BeforeAfterBlock({ data, context, anchor }: BlockProps<"beforeAfter">) {
  const photo = (media: BlockProps<"beforeAfter">["data"]["beforeImage"]) => {
    const image = media ? context.images[media.mediaId] : undefined;
    return image && media ? (
      <StoreImage
        src={image.src}
        {...(image.srcSet ? { srcSet: image.srcSet } : {})}
        alt={media.alt}
        width={image.width}
        height={image.height}
        sizes="(min-width: 64rem) 56rem, 100vw"
        className="size-full object-cover"
      />
    ) : null;
  };
  const before = photo(data.beforeImage);
  const after = photo(data.afterImage);
  const button = showcaseButton(data.buttonLabel, data.buttonHref, context);
  const more = showcaseButton(data.moreLabel, data.moreHref, context);
  return (
    <ShowcaseSection block="beforeAfter" anchor={anchor} className="items-center">
      <ShowcaseTitle
        align="start"
        title={blockText(data.title, context) ?? ""}
        lede={blockText(data.text, context)}
      />
      {before && after ? (
        <div className="w-full max-w-4xl">
          <CompareSlider
            before={before}
            after={after}
            beforeLabel={data.beforeLabel}
            afterLabel={data.afterLabel}
          />
        </div>
      ) : null}
      {button ? (
        <ContentLink
          link={button.link}
          className={cn(storeButtonVariants({ variant: "secondary" }), "w-full sm:w-auto")}
        >
          {button.label}
        </ContentLink>
      ) : null}
      {more ? (
        <ContentLink link={more.link} className="showcase-link">
          {more.label}
        </ContentLink>
      ) : null}
    </ShowcaseSection>
  );
}
