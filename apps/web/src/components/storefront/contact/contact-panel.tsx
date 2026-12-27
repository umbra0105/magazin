import { loadEnv } from "@ecom/config";
import { formatCompanyAddress, issueContactToken } from "@ecom/core";
import { getSettings } from "@/lib/services";
import { getStorefrontChrome } from "@/lib/storefront-chrome";
import { telHref } from "@/lib/storefront-chrome-rules";
import { mapsSearchHref } from "@/lib/storefront-urls";
import { getMessages } from "@/messages";
import { ContactForm } from "./contact-form";

const m = getMessages().storefront.contact;

const link =
  "rounded-sm underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";

/**
 * Datele de contact din «Setări» și formularul, pe o pagină servită la cerere (jetonul de timp se emite aici). Aceleași pe
 * «/contact», în pagina așezată acolo și în previzualizarea ei.
 */
export async function ContactPanel({ initialMessage }: { initialMessage?: string | undefined }) {
  const settings = getSettings();
  const [company, general, contact, chrome] = await Promise.all([
    settings.getGroup("company"),
    settings.getGroup("general"),
    settings.getGroup("contact"),
    getStorefrontChrome(),
  ]);
  const { address } = company;
  // adresa se arată doar când are strada sau orașul; altfel n-ar spune nimic
  const place =
    address.street.trim() !== "" || address.city.trim() !== "" ? formatCompanyAddress(address) : "";
  const phone = company.phone.trim();
  const tel = telHref(phone);
  const email = company.email.trim();
  const hours = company.contactHours.trim();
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
  return (
    <div className="grid gap-10 lg:grid-cols-3" data-contact-panel>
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
          key={initialMessage ?? ""}
          {...(initialMessage && { initialMessage })}
          token={issueContactToken(loadEnv().APP_KEY, new Date())}
          consentText={m.consent(operator, contact.retentionDays)}
          privacyHref={chrome.privacyPolicyHref}
        />
      </div>
    </div>
  );
}
