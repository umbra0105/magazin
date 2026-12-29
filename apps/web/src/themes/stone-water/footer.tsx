import { Mail, Phone } from "lucide-react";
import { isExternalHttps } from "@ecom/core";
import { GUARANTEE_PATH } from "@ecom/shared/legal";
import Link from "@/components/store-link";
import { ConsentSettingsButton } from "@/components/storefront/consent-banner";
import { ContentLink } from "@/components/storefront/menu-link";
import { NewsletterForm } from "@/components/storefront/newsletter/newsletter-form";
import { SalPictogram } from "@/components/storefront/sal-pictogram";
import { WithdrawalLink } from "@/components/storefront/withdrawal/withdrawal-link";
import type { StorefrontChrome } from "@/lib/storefront-chrome";
import { telHref } from "@/lib/storefront-chrome-rules";
import { getMessages } from "@/messages";
import { ThemeLogo } from "./header";

const m = getMessages().storefront.footer;
const guarantee = getMessages().storefront.guarantee;

type Links = StorefrontChrome["menus"]["footer-info"];

function Column({ title, links }: { title: string; links: Links }) {
  if (links.length === 0) return null;
  return (
    <div className="th-footer-column">
      {title ? <h2>{title}</h2> : null}
      <ul>
        {links.map((link) => (
          <li key={link.id}>
            <ContentLink link={link}>{link.label}</ContentLink>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Subsolul temei. Coloanele vin din meniuri, titlurile și textul din «Aspect», datele din «Firma». Elementele cerute de lege
 * (retragerea din contract, garanția legală, ANPC, pictograma SAL) sunt scrise aici, nu în meniuri: nu pot fi ascunse sau
 * șterse din administrare.
 */
export function StoneFooter({ chrome, year }: { chrome: StorefrontChrome; year: number }) {
  const { themeChrome, company, legal, storeName } = chrome;
  const tel = telHref(company.phone);
  return (
    <footer aria-label={m.label} className="th-footer">
      <span aria-hidden="true" className="th-water" />
      <div className="th-footer-inner">
        <div className="th-footer-brand">
          <ThemeLogo
            image={themeChrome.logoOnDark}
            fallbackUrl={null}
            storeName={storeName}
            className="th-footer-logo"
          />
          <div className="th-footer-about">
            {themeChrome.footerIntro ? <p>{themeChrome.footerIntro}</p> : null}
            {chrome.newsletter ? (
              <div className="th-footer-newsletter">
                <NewsletterForm />
              </div>
            ) : null}
          </div>
          <div className="th-footer-contact">
            {tel ? (
              <p>
                <a href={tel}>
                  <Phone aria-hidden="true" />
                  {company.phone}
                </a>
              </p>
            ) : null}
            {company.email ? (
              <p>
                <a href={`mailto:${company.email}`}>
                  <Mail aria-hidden="true" />
                  {company.email}
                </a>
              </p>
            ) : null}
            {company.address ? <p>{company.address}</p> : null}
          </div>
        </div>
        <Column title={themeChrome.footerNavTitle} links={chrome.menus["footer-services"]} />
        <Column title={themeChrome.footerInfoTitle} links={chrome.menus["footer-info"]} />
        <div className="th-footer-column">
          {themeChrome.footerLegalTitle ? <h2>{themeChrome.footerLegalTitle}</h2> : null}
          <ul>
            {chrome.menus["footer-legal"].map((link) => (
              <li key={link.id}>
                <ContentLink link={{ ...link, external: isExternalHttps(link.href) }}>
                  {link.label}
                </ContentLink>
              </li>
            ))}
            <li>
              <Link href={GUARANTEE_PATH}>{guarantee.footer}</Link>
            </li>
            <li>
              <ConsentSettingsButton className="th-consent" />
            </li>
          </ul>
        </div>
        <div className="th-footer-legal">
          <WithdrawalLink className="th-withdrawal" />
          {/^https?:\/\//.test(legal.anpcUrl) ? (
            <a href={legal.anpcUrl} target="_blank" rel="noopener noreferrer" className="th-anpc">
              {m.anpc}
            </a>
          ) : null}
          <SalPictogram href={legal.salUrl} />
        </div>
        <div className="th-footer-company">
          <p>{m.copyright(year, company.legalName || storeName)}</p>
          {company.vatId ? <p>{m.vatId(company.vatId)}</p> : null}
          {company.tradeRegisterNo ? <p>{m.tradeRegister(company.tradeRegisterNo)}</p> : null}
        </div>
        {/* ornament: numele se citește din logo; scris din CSS, ca să nu fie un text palid în pagină */}
        <div aria-hidden="true" className="th-footer-name" data-name={storeName} />
      </div>
    </footer>
  );
}
