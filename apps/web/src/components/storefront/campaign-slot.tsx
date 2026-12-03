import type { ReactNode } from "react";
import {
  isExternalHttps,
  isSafeAnnouncementHref,
  type BannerPlacement,
  type PublicBanner,
} from "@ecom/core";
import { CampaignBanner, StoreImage, storeButtonVariants } from "@ecom/ui";
import { getActiveBanner } from "@/lib/banners";
import { getMessages } from "@/messages";
import { ContentLink } from "./menu-link";
import { ShownUntil } from "./shown-until";

const m = getMessages().storefront;

/** Sub această lățime se folosește imaginea de telefon (aceeași limită ca așezarea pe o coloană). */
const PHONE = "(max-width: 39.99rem)";

function media(image: NonNullable<PublicBanner["image"]>) {
  const { desktop, mobile, alt } = image;
  return (
    <picture className="contents">
      {mobile ? <source media={PHONE} srcSet={mobile.srcSet ?? mobile.src} sizes="100vw" /> : null}
      <StoreImage
        src={desktop.src}
        {...(desktop.srcSet ? { srcSet: desktop.srcSet } : {})}
        alt={alt}
        width={desktop.width}
        height={desktop.height}
        sizes="(min-width: 64rem) 50vw, 100vw"
        priority
      />
    </picture>
  );
}

/**
 * Bannerul de campanie activ al unui loc («deasupra paginii de start» sau «deasupra listei unei categorii»), sau `null`.
 * Titlul e un `h2` (pagina are `h1`-ul ei). Adresa se verifică din nou la afișare.
 */
export async function campaignView(
  placement: Exclude<BannerPlacement, "announcement">,
): Promise<ReactNode> {
  const banner = await getActiveBanner(placement);
  if (!banner?.title) return null;
  const href = banner.href && isSafeAnnouncementHref(banner.href) ? banner.href : null;
  const content = (
    <div data-campaign-banner={placement}>
      <CampaignBanner
        title={banner.title}
        text={banner.text ?? undefined}
        media={banner.image ? media(banner.image) : undefined}
        actions={
          href ? (
            <ContentLink
              link={{ href, external: isExternalHttps(href) }}
              className={storeButtonVariants({ variant: "primary", size: "lg" })}
            >
              {m.bannerAction}
            </ContentLink>
          ) : undefined
        }
      />
    </div>
  );
  return banner.endsAt === null ? (
    content
  ) : (
    <ShownUntil until={banner.endsAt}>{content}</ShownUntil>
  );
}
