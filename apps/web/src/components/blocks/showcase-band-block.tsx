import { Container, StoreImage, cn, storeButtonVariants } from "@ecom/ui";
import { ContentLink } from "@/components/storefront/menu-link";
import type { BlockProps } from "./block-context";
import { blockText } from "./block-text";
import { showcaseButton } from "./showcase-links";

/** O secțiune separată, în tonuri închise: fotografie (dacă există), titlu, text și buton. */
export function FeatureBandBlock({ data, context, anchor }: BlockProps<"featureBand">) {
  const image = data.image ? context.images[data.image.mediaId] : undefined;
  const text = blockText(data.text, context);
  const button = showcaseButton(data.buttonLabel, data.buttonHref, context);
  const more = showcaseButton(data.moreLabel, data.moreHref, context);
  return (
    <section
      id={anchor}
      data-showcase
      data-block="featureBand"
      className="showcase-section showcase-night"
    >
      {image && data.image ? (
        <StoreImage
          src={image.src}
          {...(image.srcSet ? { srcSet: image.srcSet } : {})}
          alt={data.image.alt}
          width={image.width}
          height={image.height}
          sizes="100vw"
          className="showcase-band-photo"
        />
      ) : null}
      <Container className="showcase-reveal flex flex-col gap-5 py-14 sm:py-16 md:items-center md:text-center">
        <h2 className="heading-display text-headline text-balance">
          {blockText(data.title, context) ?? ""}
        </h2>
        {text ? <p className="max-w-xl text-lede">{text}</p> : null}
        {button ? (
          <ContentLink
            link={button.link}
            className={cn(
              storeButtonVariants({ variant: "onImage" }),
              "w-full sm:w-auto md:self-center",
            )}
          >
            {button.label}
          </ContentLink>
        ) : null}
        {more ? (
          <ContentLink link={more.link} className="showcase-link self-center">
            {more.label}
          </ContentLink>
        ) : null}
      </Container>
    </section>
  );
}
