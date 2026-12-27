import type { Metadata } from "next";
import { loadEnv } from "@ecom/config";
import { formatCompanyAddress, issueContactToken } from "@ecom/core";
import { Container } from "@ecom/ui";
import { Breadcrumbs } from "@/components/storefront/catalog/breadcrumbs";
import { ContactForm } from "@/components/storefront/contact/contact-form";
import { JsonLdScript } from "@/components/storefront/json-ld";
import { portfolioContactTitle } from "@/lib/portfolio";
import { getSettings } from "@/lib/services";
import { getStorefrontChrome } from "@/lib/storefront-chrome";
import { telHref } from "@/lib/storefront-chrome-rules";
import { breadcrumbList, localBusinessLd } from "@/lib/structured-data";
import { CONTACT_PATH, mapsSearchHref } from "@/lib/storefront-urls";
import { getMessages } from "@/messages";

const m = getMessages().storefront.contact;
const home = getMessages().storefront.catalog.breadcrumbs.home;

// formularul poartă un jeton de timp emis la fiecare afișare: pagina nu se servește din cache
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { storeName } = await getStorefrontChrome();
  return {
    title: m.title,
    description: m.description(storeName),
    alternates: { canonical: CONTACT_PATH },
  };
}

const link =
  "rounded-sm underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";

export default async function ContactPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // «Vreau ceva asemănător»: adresa poartă doar lucrarea; titlul îl pune serverul, numai pentru una publicată
  const work = await portfolioContactTitle((await searchParams)["lucrare"]);
  const settings = getSettings();
  const [company, general, contact, chrome] = await Promise.all([
    settings.getGroup("company"),
    settings.getGroup("general"),
    settings.getGroup("contact"),
    getStorefrontChrome(),
  ]);
  const env = loadEnv();
  const { address } = company;
  // adresa se arată doar când are strada sau orașul; altfel n-ar spune nimic
  const place =
    address.street.trim() !== "" || address.city.trim() !== "" ? formatCompanyAddress(address) : "";
  const phone = company.phone.trim();
  const tel = telHref(phone);
  const email = company.email.trim();
  const hours = company.contactHours.trim();
  // LocalBusiness (Faza 17d): doar când adresa magazinului e completată în setări
  const origin = new URL(env.APP_URL).origin;
  const business = localBusinessLd({
    base: env.APP_URL,
    name: chrome.storeName,
    legalName: company.legalName,
    logo: chrome.logoUrl?.startsWith("/") ? `${origin}${chrome.logoUrl}` : (chrome.logoUrl ?? null),
    address,
    phone,
    email,
  });
  const details = [
    phone && {
      key: "phone",
      label: m.phoneLabel,
      value: tel ? (
        <a href={tel} className={link}>
          {phone}
        </a>
      ) : (
        phone
      ),
    },
    email && {
      key: "email",
      label: m.emailLabel,
      value: (
        <a href={`mailto:${email}`} className={link}>
          {email}
        </a>
      ),
    },
    place && {
      key: "address",
      label: m.addressLabel,
      value: (
        <span className="flex flex-col items-start gap-1">
          <span>{place}</span>
          <a
            href={mapsSearchHref(place)}
            target="_blank"
            rel="noopener noreferrer"
            className={link}
          >
            {m.openMaps}
          </a>
        </span>
      ),
    },
    hours && { key: "hours", label: m.hoursLabel, value: hours },
  ].filter((entry) => typeof entry === "object");
  const operator = company.legalName.trim() || general.storeName;
  const trail = [{ name: home, href: "/" }];
  return (
    <Container className="flex flex-col gap-8 py-8 sm:py-12">
      <JsonLdScript
        data={[
          breadcrumbList(env.APP_URL, [...trail, { name: m.title, href: CONTACT_PATH }]),
          ...(business ? [business] : []),
        ]}
      />
      <Breadcrumbs items={trail} current={m.title} />
      <h1 className="heading-display text-headline text-balance">{m.title}</h1>
      <div className="grid gap-10 lg:grid-cols-3">
        {details.length > 0 ? (
          <dl className="flex flex-col gap-5 break-words" data-contact-details>
            {details.map((entry) => (
              <div key={entry.key} className="flex flex-col gap-1">
                <dt className="text-sm text-ink-secondary">{entry.label}</dt>
                <dd>{entry.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        <div className={details.length > 0 ? "lg:col-span-2" : "lg:col-span-2 lg:col-start-1"}>
          <ContactForm
            key={work ?? ""}
            {...(work && {
              initialMessage: getMessages().storefront.portfolio.contactMessage(work),
            })}
            token={issueContactToken(env.APP_KEY, new Date())}
            consentText={m.consent(operator, contact.retentionDays)}
            privacyHref={chrome.privacyPolicyHref}
          />
        </div>
      </div>
    </Container>
  );
}
