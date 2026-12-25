import { QuoteForm } from "@/components/storefront/contact/quote-form";
import type { BlockProps } from "./block-context";
import { blockText } from "./block-text";
import { ShowcaseSection, ShowcaseTitle } from "./showcase-section";

/** Formularul de ofertă: aceleași reguli, limite și apărări ca formularul de contact. */
export function QuoteFormBlock({ data, context, anchor }: BlockProps<"quoteForm">) {
  if (!context.offer) return null;
  return (
    <ShowcaseSection block="quoteForm" anchor={anchor} tone="muted" className="items-center">
      <ShowcaseTitle
        align="start"
        title={blockText(data.title, context) ?? ""}
        lede={blockText(data.text, context)}
      />
      <div className="w-full max-w-xl">
        <QuoteForm
          buttonLabel={data.buttonLabel}
          thanks={data.thanks}
          consentText={context.offer.consentText}
          privacyHref={context.offer.privacyHref}
        />
      </div>
    </ShowcaseSection>
  );
}
