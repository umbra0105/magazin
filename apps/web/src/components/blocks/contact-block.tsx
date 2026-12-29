import { DeferredContactForm } from "@/components/storefront/contact/deferred-contact-form";
import { contactConsent } from "@/lib/contact-consent";
import { getStorefrontChrome } from "@/lib/storefront-chrome";
import { BlockImage, hasImage } from "./block-image";
import type { BlockProps } from "./block-context";
import { editField } from "./edit-mark";
import { Section, SectionHead } from "./section-parts";

/**
 * Formularul de cerere într-o secțiune de pagină. Paginile cu blocuri stau în cache, deci jetonul de timp al formularului îl
 * cere browserul la afișare (`/api/contact/token`).
 */
export async function ContactBlock({ data, context }: BlockProps<"contactForm">) {
  const [consentText, chrome] = await Promise.all([contactConsent(), getStorefrontChrome()]);
  return (
    <Section name="contact" tone={context.look?.background ?? "tinted"} effect={data.effect}>
      {hasImage(data.image, context) ? (
        <span className="sec-photo" {...editField(context, "image")}>
          <BlockImage media={data.image} context={context} sizes="(min-width: 64rem) 45vw, 100vw" />
        </span>
      ) : null}
      <div className="sec-column">
        <SectionHead kicker={data.kicker} title={data.title} text={data.text} context={context} />
        <DeferredContactForm
          consentText={consentText}
          privacyHref={chrome.privacyPolicyHref}
          {...(context.initialMessage && { initialMessage: context.initialMessage })}
        />
      </div>
    </Section>
  );
}
