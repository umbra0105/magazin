import { StoreImage, cn } from "@ecom/ui";
import { ContentLink } from "@/components/storefront/menu-link";
import type { BlockProps } from "./block-context";
import { blockText } from "./block-text";
import { ServiceIconDrawing } from "./service-icon";
import { showcaseButton } from "./showcase-links";
import { ServiceRing, type RingItem } from "./showcase-ring";
import { ShowcaseSection, ShowcaseTitle } from "./showcase-section";

export function ServiceRingBlock({ data, context, anchor }: BlockProps<"serviceRing">) {
  const items: RingItem[] = data.services.map((service) => {
    const image = service.image ? context.images[service.image.mediaId] : undefined;
    const title = blockText(service.title, context) ?? "";
    const text = blockText(service.text, context);
    const more = showcaseButton(data.linkLabel || title, service.href, context);
    const own = service.iconImage ? context.images[service.iconImage.mediaId] : undefined;
    const icon = (className: string) =>
      own ? (
        // decorativă: butonul și titlul spun deja numele serviciului
        <StoreImage
          src={own.src}
          alt=""
          width={own.width}
          height={own.height}
          className={cn("object-contain", className)}
        />
      ) : (
        <ServiceIconDrawing icon={service.icon} className={className} />
      );
    return {
      title,
      icon: icon("size-6"),
      image:
        image && service.image ? (
          <StoreImage
            src={image.src}
            {...(image.srcSet ? { srcSet: image.srcSet } : {})}
            alt={service.image.alt}
            width={image.width}
            height={image.height}
            sizes="(min-width: 48rem) 12rem, 54vw"
            className="size-full object-cover"
          />
        ) : (
          <span className="showcase-core-icon">{icon("size-2/5")}</span>
        ),
      body: (
        <>
          <h3 className="text-subhead font-semibold">{title}</h3>
          {text ? <p className="mt-2 text-ink-secondary">{text}</p> : null}
          {more ? (
            <p className="mt-2">
              <ContentLink link={more.link} className="showcase-link">
                {more.label}
                <span className="sr-only">: {title}</span>
              </ContentLink>
            </p>
          ) : null}
        </>
      ),
    };
  });
  return (
    <ShowcaseSection block="serviceRing" anchor={anchor}>
      <ShowcaseTitle
        title={blockText(data.title, context) ?? ""}
        lede={blockText(data.text, context)}
      />
      <ServiceRing items={items} />
    </ShowcaseSection>
  );
}
