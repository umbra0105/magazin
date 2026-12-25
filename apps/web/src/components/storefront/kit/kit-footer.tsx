import { Container } from "@ecom/ui";
import Link from "@/components/store-link";
import { telHref } from "@/lib/storefront-chrome-rules";
import type { StorefrontChrome } from "@/lib/storefront-chrome";
import { getMessages } from "@/messages";
import { getStoreMessages } from "@/messages/store";
import { ConsentSettingsButton } from "../consent-banner";
import { ContentLink } from "../menu-link";

const m = getMessages().storefront.footer;
const chromeTexts = getStoreMessages().showcase.chrome;

const LINK =
  "kit-footer-link rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";

/**
 * Subsolul kitului: logo, legăturile din meniurile din admin și categoriile, datele de contact din setări, zona de lucru
 * (gol = nu apare) și legăturile legale.
 */
export function KitFooter({
  chrome,
  year,
  newsletter,
}: {
  chrome: StorefrontChrome;
  year: number;
  newsletter: React.ReactNode;
}) {
  const { storeName, logoUrl, tagline, company, legal, menu } = chrome;
  const tel = telHref(company.phone);
  const pages = chrome.menus["footer-info"];
  const external = [
    { key: "anpc", label: m.anpc, href: legal.anpcUrl },
    { key: "sal", label: m.sal, href: legal.salUrl },
    { key: "odr", label: m.odr, href: legal.odrUrl },
  ].filter((link) => /^https?:\/\//.test(link.href));
  const serviceArea = chrome.kit?.serviceArea ?? "";
  return (
    <footer aria-label={m.label} data-kit-footer className="mt-section">
      <Container className="grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-col items-start gap-4">
          {logoUrl ? (
            // pe fond deschis: un logo închis la culoare rămâne vizibil în subsol
            <span className="inline-flex rounded-card bg-surface-page p-3">
              {/* eslint-disable-next-line @next/next/no-img-element -- logo din Branding, cu dimensiune fixă */}
              <img src={logoUrl} alt={storeName} className="h-9 w-auto max-w-44" />
            </span>
          ) : (
            <p className="heading-display text-2xl">{storeName}</p>
          )}
          {tagline ? <p className="max-w-xs">{tagline}</p> : null}
          {newsletter ? <div className="kit-newsletter max-w-sm">{newsletter}</div> : null}
        </div>
        <nav aria-label={chromeTexts.links}>
          <ul className="flex flex-col">
            {chrome.menus["header-extra"].map((link) => (
              <li key={link.id}>
                <ContentLink link={link} className={LINK}>
                  {link.label}
                </ContentLink>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-label={m.info}>
          <ul className="flex flex-col">
            {pages.map((link) => (
              <li key={link.id}>
                <ContentLink link={link} className={LINK}>
                  {link.label}
                </ContentLink>
              </li>
            ))}
            {menu.slice(0, 7).map((node) => (
              <li key={node.id}>
                <Link href={node.href} className={LINK}>
                  {node.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex flex-col gap-1">
          <h2 className="font-semibold">{m.contact}</h2>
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
          {company.address ? <p>{company.address}</p> : null}
          {serviceArea ? (
            <p data-service-area>
              <span className="block font-semibold">{chromeTexts.serviceArea}</span>
              {serviceArea}
            </p>
          ) : null}
        </div>
      </Container>
      <div className="kit-footer-legal">
        <Container className="flex flex-col gap-4 py-8 text-sm lg:flex-row lg:justify-between">
          <div>
            <p>{m.copyright(year, company.legalName || storeName)}</p>
            {company.vatId ? <p>{m.vatId(company.vatId)}</p> : null}
            {company.tradeRegisterNo ? <p>{m.tradeRegister(company.tradeRegisterNo)}</p> : null}
          </div>
          <nav aria-label={m.legal}>
            <ul className="flex flex-wrap gap-x-6 lg:justify-end">
              {chrome.menus["footer-legal"].map((link) => (
                <li key={link.id}>
                  <ContentLink link={link} className={LINK}>
                    {link.label}
                  </ContentLink>
                </li>
              ))}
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
        </Container>
      </div>
    </footer>
  );
}
