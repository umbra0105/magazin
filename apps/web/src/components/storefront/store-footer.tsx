import Link from "@/components/store-link";
import type { FooterVariant, MenuNode, PublicMenuItem } from "@ecom/core";
import { GUARANTEE_PATH } from "@ecom/shared/legal";
import { Container, cn } from "@ecom/ui";
import { getMessages } from "@/messages";
import { telHref } from "@/lib/storefront-chrome-rules";
import { ConsentSettingsButton } from "./consent-banner";
import { ContentLink } from "./menu-link";
import salPictogram from "./legal-assets/anpc-sal.png";
import { ALL_PRODUCTS_HREF } from "./store-header";
import { WithdrawalLink } from "./withdrawal/withdrawal-link";

const m = getMessages().storefront.footer;
const guarantee = getMessages().storefront.guarantee.footer;

export interface StoreFooterProps {
  storeName: string;
  tagline: string;
  menu: MenuNode[];
  company: {
    legalName: string;
    vatId: string;
    tradeRegisterNo: string;
    address: string;
    phone: string;
    email: string;
  };
  /** Meniurile «Informații» și cel legal din admin (doar elementele cu adresă). O listă goală ascunde coloana. */
  infoLinks: readonly PublicMenuItem[];
  legalLinks: readonly PublicMenuItem[];
  /** Adresele ANPC și SAL din setări (implicit cele oficiale); o adresă care nu e web nu produce legătură. */
  legal: { anpcUrl: string; salUrl: string };
  year: number;
  /** `default`: coloane de linkuri + bara legală; `compact`: un singur bloc (firmă și linkuri legale). */
  variant?: FooterVariant;
  /** Formularul de înscriere la newsletter (doar cu flag-ul pornit; altfel `null`). */
  newsletter?: React.ReactNode;
}

const LINK =
  "rounded-sm text-ink-secondary transition-colors duration-(--motion) hover:text-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";

/** Legătura de retragere trebuie să fie ușor de găsit (OUG 34/2014 art. 11^1): iese în față, cu chenar. */
const WITHDRAWAL =
  "inline-flex min-h-11 items-center rounded-button border border-line-input px-4 py-2 font-semibold text-ink transition-colors duration-(--motion) hover:bg-surface-page focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";

const WEB = /^https?:\/\//;

function Column({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h2 className="font-semibold">{title}</h2>
      <ul className="mt-4 flex flex-col gap-2.5">{children}</ul>
    </div>
  );
}

/**
 * Footer-ul vitrinei (docs/21 §2.3): coloane de linkuri (categorii, informații, contact), datele firmei, linkurile legale și
 * ANPC (legătură) și SAL (pictograma oficială) din setări. Toate sunt `<a href>`; categoriile din footer sunt și plasa de siguranță a
 * navigării fără JavaScript. Titlurile coloanelor sunt `h2` (pagina are un singur `h1`, pus de pagină).
 */
export function StoreFooter({
  storeName,
  tagline,
  menu,
  company,
  legal,
  infoLinks,
  legalLinks,
  year,
  variant = "default",
  newsletter = null,
}: StoreFooterProps) {
  const tel = telHref(company.phone);
  const external = [{ key: "anpc", label: m.anpc, href: legal.anpcUrl }].filter((link) =>
    WEB.test(link.href),
  );
  /*
   * Pictograma SAL oficială (Ordinul ANPC 449/2022, modificat prin 270/2026): fișierul descărcat de pe anpc.ro, neschimbat
   * și nedeformat, la mărimea lui (201 × 50 px), într-o zonă de 250 × 50 px. De aceea nu trece prin `next/image`.
   */
  const sal = WEB.test(legal.salUrl) ? (
    <a
      href={legal.salUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="flex h-12.5 w-62.5 max-w-full items-center rounded-sm lg:justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
      data-sal-pictogram
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- fișierul oficial nu se recomprimă */}
      <img
        src={salPictogram.src}
        width={salPictogram.width}
        height={salPictogram.height}
        alt={m.sal}
        className="h-auto max-w-full"
      />
    </a>
  ) : null;
  const companyLines = (
    <div className="flex flex-col gap-1 text-ink-secondary">
      <p>{m.copyright(year, company.legalName || storeName)}</p>
      {company.vatId ? <p>{m.vatId(company.vatId)}</p> : null}
      {company.tradeRegisterNo ? <p>{m.tradeRegister(company.tradeRegisterNo)}</p> : null}
    </div>
  );
  const legalNav = (
    <nav aria-label={m.legal}>
      <ul className="flex flex-wrap items-center gap-x-6 gap-y-2 lg:justify-end">
        <li>
          <WithdrawalLink className={WITHDRAWAL} />
        </li>
        {legalLinks.map((link) => (
          <li key={link.id}>
            <ContentLink link={link} className={LINK}>
              {link.label}
            </ContentLink>
          </li>
        ))}
        <li>
          <Link href={GUARANTEE_PATH} className={LINK}>
            {guarantee}
          </Link>
        </li>
        <li>
          <ConsentSettingsButton className={LINK} />
        </li>
        {external.map((link) => (
          <li key={link.key}>
            <a href={link.href} target="_blank" rel="noopener noreferrer" className={LINK}>
              {link.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
  if (variant === "compact") {
    return (
      <footer aria-label={m.label} className="mt-section bg-card text-ink">
        <Container className="flex flex-col gap-6 py-8 text-sm lg:flex-row lg:items-start lg:justify-between">
          <div className="flex flex-col gap-1 text-ink-secondary lg:w-1/2">
            <p className="heading-display text-xl text-ink">{storeName}</p>
            {companyLines}
            {tel || company.email ? (
              <p className="flex flex-wrap gap-x-4">
                {tel ? (
                  <a href={tel} className={LINK}>
                    {company.phone}
                  </a>
                ) : null}
                {company.email ? (
                  <a href={`mailto:${company.email}`} className={LINK}>
                    {company.email}
                  </a>
                ) : null}
              </p>
            ) : null}
            {newsletter ? <div className="mt-6 max-w-sm">{newsletter}</div> : null}
          </div>
          <div className="flex flex-col gap-4 lg:items-end">
            {legalNav}
            {sal}
          </div>
        </Container>
      </footer>
    );
  }
  return (
    <footer aria-label={m.label} className="mt-section bg-card text-ink">
      <Container
        className={cn(
          "grid gap-x-10 gap-y-10 py-12 sm:grid-cols-2",
          infoLinks.length > 0 ? "lg:grid-cols-4" : "lg:grid-cols-3",
        )}
      >
        <div className="sm:col-span-2 lg:col-span-1">
          <p className="heading-display text-xl">{storeName}</p>
          {tagline ? <p className="mt-2 max-w-xs text-ink-secondary">{tagline}</p> : null}
          {newsletter ? <div className="mt-8 max-w-sm">{newsletter}</div> : null}
        </div>
        <Column title={m.shop}>
          {menu.slice(0, 7).map((node) => (
            <li key={node.id}>
              <Link href={node.href} className={LINK}>
                {node.name}
              </Link>
            </li>
          ))}
          <li>
            <Link href={ALL_PRODUCTS_HREF} className={`${LINK} font-medium text-link`}>
              {m.allProducts}
            </Link>
          </li>
        </Column>
        {infoLinks.length > 0 ? (
          <Column title={m.info}>
            {infoLinks.map((link) => (
              <li key={link.id}>
                <ContentLink link={link} className={LINK}>
                  {link.label}
                </ContentLink>
              </li>
            ))}
          </Column>
        ) : null}
        <Column title={m.contact}>
          {tel ? (
            <li>
              <a href={tel} className={LINK}>
                {company.phone}
              </a>
            </li>
          ) : null}
          {company.email ? (
            <li>
              <a href={`mailto:${company.email}`} className={LINK}>
                {company.email}
              </a>
            </li>
          ) : null}
          {company.address ? <li className="text-ink-secondary">{company.address}</li> : null}
        </Column>
      </Container>
      <div className="border-t border-line-subtle">
        <Container className="flex flex-col gap-6 py-8 text-sm lg:flex-row lg:items-start lg:justify-between">
          <div className="lg:w-1/3 lg:shrink-0">{companyLines}</div>
          <div className="flex flex-col gap-4 lg:items-end">
            {legalNav}
            {sal}
          </div>
        </Container>
      </div>
    </footer>
  );
}
