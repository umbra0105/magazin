import { Container, StoreImage, cn, storeButtonVariants } from "@ecom/ui";
import { ContentLink } from "@/components/storefront/menu-link";
import type { BlockProps } from "./block-context";
import { blockText } from "./block-text";
import { showcaseButton } from "./showcase-links";
import { Slideshow } from "./showcase-slideshow";

/** Titlul mare peste fotografiile care se schimbă. Fără fotografii: același text, pe un fundal închis, mai scund. */
export function SlideshowHeroBlock({
  data,
  context,
  isPageHeading,
  first,
  anchor,
}: BlockProps<"slideshowHero">) {
  const slides = data.slides.flatMap((slide) => {
    const image = slide.image ? context.images[slide.image.mediaId] : undefined;
    return image && slide.image ? [{ image, alt: slide.image.alt }] : [];
  });
  const Title = isPageHeading ? "h1" : "h2";
  const text = blockText(data.text, context);
  const primary = showcaseButton(data.buttonLabel, data.buttonHref, context);
  const second = showcaseButton(data.secondLabel, data.secondHref, context);
  return (
    <Slideshow count={slides.length} id={anchor} className="showcase-hero">
      {slides.map((slide, index) => (
        <div
          key={index}
          className="showcase-slide"
          data-slide
          {...(index === 0 ? { "data-active": true } : {})}
        >
          <StoreImage
            src={slide.image.src}
            {...(slide.image.srcSet ? { srcSet: slide.image.srcSet } : {})}
            alt={slide.alt}
            width={slide.image.width}
            height={slide.image.height}
            sizes="100vw"
            priority={first && index === 0}
            className="size-full object-cover"
          />
        </div>
      ))}
      <div aria-hidden="true" className="showcase-hero-scrim" />
      <Container className="relative flex flex-col gap-4 pb-6 pt-16 sm:pb-10">
        <Title className="heading-display max-w-3xl text-hero text-balance">
          {blockText(data.title, context) ?? context.chrome.storeName}
        </Title>
        {text ? <p className="max-w-xl text-lede">{text}</p> : null}
        {primary || second ? (
          <div className="flex flex-wrap gap-3">
            {primary ? (
              <ContentLink
                link={primary.link}
                className={cn(
                  storeButtonVariants({ variant: "onImage" }),
                  "min-w-0 flex-1 sm:flex-none",
                )}
              >
                {primary.label}
              </ContentLink>
            ) : null}
            {second ? (
              <ContentLink
                link={second.link}
                className={cn(
                  storeButtonVariants({ variant: "outlineOnImage" }),
                  "min-w-0 flex-1 sm:flex-none",
                )}
              >
                {second.label}
              </ContentLink>
            ) : null}
          </div>
        ) : null}
      </Container>
    </Slideshow>
  );
}
