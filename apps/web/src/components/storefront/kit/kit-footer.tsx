import { Container } from "@ecom/ui";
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
 * Subsolul kitului: logo, datele de contact din setări, zona de lucru (gol = nu apare), legăturile din meniurile din admin
 * și legăturile legale. Categoriile se găsesc în magazin, nu aici.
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
  const { storeName, logoUrl, tagline, company, legal } = chrome;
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
      <Container className="flex flex-col items-center gap-8 py-12 text-center lg:grid lg:grid-cols-4 lg:items-start lg:gap-10 lg:text-left">
        <div className="flex flex-col items-center gap-4 lg:items-start">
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
        <div className="flex flex-col items-center gap-1 lg:items-start">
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
        {/* pe telefon, legăturile curg pe rânduri (subsol scurt); pe calculator, câte o coloană */}
        <nav aria-label={chromeTexts.links}>
          <ul className="flex flex-wrap justify-center gap-x-5 lg:flex-col">
            {chrome.menus["header-extra"].map((link) => (
              <li key={link.id}>
                <ContentLink link={link} className={LINK}>
                  {link.label}
                </ContentLink>
              </li>
            ))}
          </ul>
        </nav>
        {pages.length > 0 ? (
          <nav aria-label={m.info}>
            <ul className="flex flex-wrap justify-center gap-x-5 lg:flex-col">
              {pages.map((link) => (
                <li key={link.id}>
                  <ContentLink link={link} className={LINK}>
                    {link.label}
                  </ContentLink>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
      </Container>
      <div className="kit-footer-legal">
        <Container className="flex flex-col items-center gap-4 py-8 text-center text-sm lg:flex-row lg:justify-between lg:text-left">
          <div>
            <p>{m.copyright(year, company.legalName || storeName)}</p>
            {company.vatId ? <p>{m.vatId(company.vatId)}</p> : null}
            {company.tradeRegisterNo ? <p>{m.tradeRegister(company.tradeRegisterNo)}</p> : null}
          </div>
          <nav aria-label={m.legal}>
            <ul className="flex flex-wrap justify-center gap-x-6 lg:justify-end">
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
