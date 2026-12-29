import Link from "@/components/store-link";
import { HeroSplit, StoreImage, storeButtonVariants } from "@ecom/ui";
import { formatPrice, listProductsCached } from "@/lib/storefront-catalog";
import { productHref } from "@/lib/storefront-urls";
import { ContentLink } from "@/components/storefront/menu-link";
import type { BlockProps } from "./block-context";
import { blockButton, blockText } from "./block-text";
import { editField, marked } from "./edit-mark";

/** Din câte produse recomandate se alege cel din hero. */
const HERO_CANDIDATES = 8;

/** Masa foto din dreapta titlului, aceeași la imaginea din admin și la produsul recomandat. */
const TABLE = "relative isolate block overflow-hidden rounded-card bg-media";

/** Produsul din hero: dintre recomandatele cu imagine, cel cu prețul cel mai mare (un echipament, nu un consumabil). */
async function FeaturedProduct({ context }: { context: BlockProps<"hero">["context"] }) {
  const featured = await listProductsCached({}, "recommended", 0, HERO_CANDIDATES, context.format);
  const star = featured.items
    .filter((item) => item.image)
    .sort((a, b) => (b.price?.amount ?? 0) - (a.price?.amount ?? 0))[0];
  if (!star?.image) return null;
  return (
    <Link
      href={productHref(star.slug)}
      className="group flex flex-col gap-4 rounded-card outline-none focus-visible:ring-2 focus-visible:ring-brand"
    >
      <span className={`${TABLE} p-6 sm:p-10 [&_img]:mix-blend-multiply`}>
        <StoreImage
          src={star.image.src}
          alt={star.image.alt}
          width={star.image.width}
          height={star.image.height}
          sizes="(min-width: 64rem) 40vw, 100vw"
          priority
          className="mx-auto aspect-square w-full max-w-lg object-contain"
        />
      </span>
      <span className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="max-w-md text-lg font-semibold leading-snug">{star.title}</span>
        {star.price ? (
          <span className="text-lg text-ink-secondary">
            {formatPrice(star.price.amount, context.format)}
          </span>
        ) : null}
      </span>
    </Link>
  );
}

/**
 * Hero-ul: titlu, o frază, un buton și, în dreapta, imaginea aleasă din biblioteca media. Fără imagine (sau cât ea nu e încă
 * procesată), produsul recomandat, dacă blocul o cere.
 */
export async function HeroBlock({ data, context, isPageHeading }: BlockProps<"hero">) {
  const image = data.image ? context.images[data.image.mediaId] : undefined;
  const button = blockButton(data.buttonLabel, data.buttonHref, context);
  const second = blockButton(data.secondButtonLabel ?? "", data.secondButtonHref ?? "", context);
  const mobile = data.mobileImage ? context.images[data.mobileImage.mediaId] : undefined;
  const aside =
    image && data.image ? (
      <span className={TABLE} {...editField(context, "image", "mobileImage")}>
        <picture>
          {mobile ? (
            <source media="(max-width: 39.99rem)" srcSet={mobile.srcSet ?? mobile.src} />
          ) : null}
          <StoreImage
            src={image.src}
            {...(image.srcSet ? { srcSet: image.srcSet } : {})}
            alt={data.image.alt}
            width={image.width}
            height={image.height}
            sizes="(min-width: 64rem) 50vw, 100vw"
            priority
            className="h-auto w-full"
          />
        </picture>
      </span>
    ) : data.featuredProductWhenNoImage ? (
      await FeaturedProduct({ context })
    ) : null;
  return (
    <HeroSplit
      titleAs={isPageHeading ? "h1" : "h2"}
      title={marked(context, "title", blockText(data.title, context) ?? context.chrome.storeName)}
      kicker={marked(context, "kicker", blockText(data.kicker ?? "", context))}
      lede={marked(context, "text", blockText(data.text, context))}
      actions={
        button || second ? (
          <>
            {button ? (
              <ContentLink
                link={button.link}
                className={storeButtonVariants({ variant: "primary", size: "lg" })}
              >
                {marked(context, "buttonLabel buttonHref", button.label)}
              </ContentLink>
            ) : null}
            {second ? (
              <ContentLink
                link={second.link}
                className={storeButtonVariants({ variant: "secondary", size: "lg" })}
              >
                {marked(context, "secondButtonLabel secondButtonHref", second.label)}
              </ContentLink>
            ) : null}
          </>
        ) : undefined
      }
      aside={aside}
    />
  );
}
