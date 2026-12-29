import { Breadcrumbs } from "@/components/storefront/catalog/breadcrumbs";
import { BlockImage } from "@/components/blocks/block-image";
import type { BlockProps } from "@/components/blocks/block-context";
import { blockText } from "@/components/blocks/block-text";
import { editField } from "@/components/blocks/edit-mark";
import { Buttons } from "@/components/blocks/section-parts";
import { getMessages } from "@/messages";

const crumbs = getMessages().storefront.catalog.breadcrumbs;

/**
 * Deschiderea paginii: fotografie pe tot ecranul (cu una separată, verticală, pe telefon), reflexe de apă peste ea și textul
 * deasupra. Antetul stă transparent peste ea când e primul bloc (`data-first`).
 */
export function StoneHero({ data, context, isPageHeading, first }: BlockProps<"hero">) {
  const image = data.image ? context.images[data.image.mediaId] : undefined;
  const mobile = data.mobileImage ? context.images[data.mobileImage.mediaId] : undefined;
  const Title = isPageHeading ? "h1" : "h2";
  const kicker = blockText(data.kicker ?? "", context);
  const text = blockText(data.text, context);
  return (
    <section
      className="th-hero"
      data-hero
      data-height={data.height ?? "full"}
      {...(first && { "data-first": "" })}
      {...(!image && { "data-plain": "" })}
    >
      {image ? (
        <span className="th-hero-photo" {...editField(context, "image", "mobileImage")}>
          <picture>
            {mobile ? (
              <source
                media="(max-width: 47.99rem)"
                srcSet={mobile.srcSet ?? mobile.src}
                sizes="100vw"
              />
            ) : null}
            <BlockImage media={data.image} context={context} sizes="100vw" priority={first} />
          </picture>
        </span>
      ) : null}
      <span aria-hidden="true" className="fx" data-fx="water" />
      <div className="th-hero-inner">
        {context.trail && isPageHeading ? (
          <Breadcrumbs items={[{ name: crumbs.home, href: "/" }]} current={context.trail} />
        ) : null}
        {kicker ? (
          <p className="sec-kicker" {...editField(context, "kicker")}>
            {kicker}
          </p>
        ) : null}
        <Title className="th-hero-title" {...editField(context, "title")}>
          {blockText(data.title, context)}
        </Title>
        {text ? (
          <p className="th-hero-text" {...editField(context, "text")}>
            {text}
          </p>
        ) : null}
        <Buttons data={data} context={context} />
      </div>
    </section>
  );
}
