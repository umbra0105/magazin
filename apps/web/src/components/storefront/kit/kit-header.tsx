import { ShoppingBag, User } from "lucide-react";
import { Container, storeButtonVariants } from "@ecom/ui";
import Link from "@/components/store-link";
import type { StorefrontChrome } from "@/lib/storefront-chrome";
import { getMessages } from "@/messages";
import { HeaderCartButton } from "../cart/cart-drawer";
import { extraLinkProps } from "../extra-link-props";
import { KitMenu, type KitMenuLink } from "./kit-menu";

const m = getMessages().storefront.header;

/** Legăturile meniului: cele din admin («header-extra»), apoi magazinul (dacă lipsește), contul și favoritele. */
export function kitMenuLinks(chrome: StorefrontChrome): KitMenuLink[] {
  const extra = chrome.menus["header-extra"];
  const own = (id: string, label: string, href: string) => ({
    id,
    label,
    href,
    external: false,
    openInNewTab: false,
  });
  return [
    ...extra,
    ...(extra.some((link) => link.href === "/magazin")
      ? []
      : [own("kit-shop", m.allProducts, "/magazin")]),
    ...(chrome.slots.wishlist === "active"
      ? [own("kit-wishlist", m.wishlist, "/cont/favorite")]
      : []),
    own("kit-account", m.account, "/cont"),
  ];
}

/**
 * Antetul kitului: meniu, logo (sau numele magazinului) la mijloc și coș. Pe calculator, legăturile meniului stau pe rând.
 * Se micșorează discret la derulare (`kit.css`).
 */
export function KitHeader({ chrome }: { chrome: StorefrontChrome }) {
  const { storeName, logoUrl, slots } = chrome;
  return (
    <header data-kit-header className="sticky top-0 z-40 border-b border-line-subtle text-ink">
      <Container className="kit-bar grid grid-cols-[1fr_auto_1fr] items-center gap-2 lg:flex lg:gap-8">
        <div className="lg:hidden">
          <KitMenu links={kitMenuLinks(chrome)} />
        </div>
        <Link
          href="/"
          className="inline-flex min-h-11 items-center justify-center rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- logo din Branding (https sau cale locală), cu dimensiune fixă
            <img src={logoUrl} alt={storeName} className="kit-logo w-auto max-w-44" />
          ) : (
            <span className="heading-display text-center text-xl leading-tight">{storeName}</span>
          )}
        </Link>
        <nav aria-label={m.mainNav} className="hidden flex-1 justify-center lg:flex">
          <ul className="flex flex-wrap items-center justify-center gap-x-6">
            {chrome.menus["header-extra"].map((link) => (
              <li key={link.id}>
                <a {...extraLinkProps(link)} className="kit-nav-link">
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex items-center justify-end gap-1">
          <Link
            href="/cont"
            aria-label={m.account}
            className={`${storeButtonVariants({ variant: "ghost", size: "icon" })} max-lg:hidden`}
          >
            <User aria-hidden="true" className="size-6" />
          </Link>
          {slots.cart === "active" ? <HeaderCartButton /> : null}
          {slots.cart === "disabled" ? (
            <button
              type="button"
              aria-disabled="true"
              aria-label={`${m.cart}. ${m.cartSoon}`}
              className={storeButtonVariants({ variant: "ghost", size: "icon" })}
            >
              <ShoppingBag aria-hidden="true" className="size-6" />
            </button>
          ) : null}
        </div>
      </Container>
    </header>
  );
}
