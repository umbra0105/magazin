import { Phone, Search, User } from "lucide-react";
import { isExternalHttps, isSafeLink, type PageImage } from "@ecom/core";
import Link from "@/components/store-link";
import { HeaderCartButton } from "@/components/storefront/cart/cart-drawer";
import { extraLinkProps } from "@/components/storefront/extra-link-props";
import { ContentLink } from "@/components/storefront/menu-link";
import { ALL_PRODUCTS_HREF } from "@/components/storefront/store-header";
import type { StorefrontChrome } from "@/lib/storefront-chrome";
import { telHref } from "@/lib/storefront-chrome-rules";
import { SEARCH_PATH } from "@/lib/storefront-urls";
import { getMessages } from "@/messages";
import { getStoreMessages } from "@/messages/store";
import { HeaderState, PauseButton } from "./motion";
import { ThemeMenu } from "./theme-menu";

const m = getMessages().storefront.header;
const t = getStoreMessages().storefront.sections;

export function ThemeLogo({
  image,
  fallbackUrl,
  storeName,
  className,
}: {
  image: PageImage | null;
  /** Logo-ul din «Aspect» (cel al temei implicite), când tema nu are unul al ei. */
  fallbackUrl: string | null;
  storeName: string;
  className: string;
}) {
  const src = image?.src ?? fallbackUrl;
  if (!src) return <span className={`th-logo-name ${className}`}>{storeName}</span>;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- logo din biblioteca media sau din Branding
    <img
      src={src}
      alt={storeName}
      {...(image && { width: image.width, height: image.height })}
      className={className}
    />
  );
}

/**
 * Antetul temei: transparent peste fotografia care deschide pagina (cu logo-ul pentru fond închis), plin după derulare și pe
 * paginile fără fotografie. Legăturile vin din meniul «Meniul de sus», butonul din «Aspect», telefonul din datele firmei.
 */
export function StoneHeader({ chrome }: { chrome: StorefrontChrome }) {
  const { themeChrome, storeName } = chrome;
  const links = chrome.menus["header-extra"];
  const tel = telHref(chrome.company.phone);
  const cta = themeChrome.headerCta;
  const showCta = cta.label !== "" && isSafeLink(cta.href);
  const onDark = themeChrome.logoOnDark;
  return (
    <header className="th-header" data-theme-header>
      <HeaderState />
      <div className="th-header-inner">
        <Link href="/" className="th-logo">
          <ThemeLogo
            image={themeChrome.logo}
            fallbackUrl={chrome.logoUrl}
            storeName={storeName}
            className={onDark ? "th-logo-solid" : "th-logo-only"}
          />
          {onDark ? (
            <ThemeLogo
              image={onDark}
              fallbackUrl={null}
              storeName={storeName}
              className="th-logo-clear"
            />
          ) : null}
        </Link>
        {links.length > 0 ? (
          <nav aria-label={m.mainNav} className="th-nav">
            <ul>
              {links.map((link) => (
                <li key={link.id}>
                  <a {...extraLinkProps(link)}>{link.label}</a>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
        <div className="th-actions">
          {tel ? (
            <a href={tel} className="th-phone">
              <Phone aria-hidden="true" />
              <span>{chrome.company.phone}</span>
              <span className="sr-only">{m.call(chrome.company.phone)}</span>
            </a>
          ) : null}
          {chrome.slots.search === "active" ? (
            <Link href={SEARCH_PATH} aria-label={m.searchLabel} className="th-icon th-wide">
              <Search aria-hidden="true" />
            </Link>
          ) : null}
          <Link href="/cont" aria-label={m.account} className="th-icon th-wide">
            <User aria-hidden="true" />
          </Link>
          {chrome.slots.cart === "active" ? <HeaderCartButton /> : null}
          <PauseButton pauseLabel={t.pause} playLabel={t.play} />
          {showCta ? (
            <ContentLink
              link={{ href: cta.href, external: isExternalHttps(cta.href) }}
              className="sec-button th-cta"
            >
              <span>{cta.label}</span>
            </ContentLink>
          ) : null}
          <ThemeMenu
            openLabel={m.openMenu}
            closeLabel={m.closeMenu}
            title={m.menuTitle}
            links={links}
            categories={chrome.menu.map((node) => ({
              id: node.id,
              name: node.name,
              href: node.href,
            }))}
            shop={{ label: m.allProducts, href: ALL_PRODUCTS_HREF }}
            extra={[
              ...(chrome.slots.search === "active"
                ? [{ label: m.searchLabel, href: SEARCH_PATH }]
                : []),
              { label: m.account, href: "/cont" },
              ...(chrome.slots.wishlist === "active"
                ? [{ label: m.wishlist, href: "/cont/favorite" }]
                : []),
            ]}
            phone={tel ? { label: chrome.company.phone, href: tel } : null}
            cta={showCta ? { label: cta.label, href: cta.href } : null}
          />
        </div>
      </div>
    </header>
  );
}
