import { useId } from "react";
import { GUARANTEE_EU_URL } from "@ecom/shared/legal";
import { getStoreMessages } from "@/messages/store";
import notice from "./legal-assets/garantie-legala-ro.svg";

const m = getStoreMessages().storefront.guarantee;
const LINK = "underline underline-offset-4 hover:no-underline";
const BUTTON =
  "min-h-11 cursor-pointer rounded-sm text-left font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";

/**
 * Notificarea armonizată despre garanția legală (Regulamentul (UE) 2025/1960): fișierul oficial color, în română, nemodificat.
 * Pe telefon imaginea nu se micșorează sub mărimea la care se citește (se derulează în lateral), iar textul ei există și ca text
 * obișnuit, pentru cititoarele de ecran și pentru ecrane mici. Doar pentru bunuri, nu pentru produse digitale.
 */
export function LegalGuaranteeFigure() {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {/* «w-0 min-w-full»: lățimea imaginii nu întinde coloana din jur, se derulează doar aici */}
      <div
        role="region"
        aria-label={m.title}
        tabIndex={0}
        className="w-0 min-w-full overflow-x-auto rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- fișierul oficial se servește neschimbat */}
        <img
          src={notice.src}
          width={595}
          height={842}
          alt={m.alt}
          loading="lazy"
          className="h-auto w-full max-w-2xl min-w-xl"
          data-guarantee-image
        />
      </div>
      <ul className="flex flex-col gap-1">
        <li>
          <a href={GUARANTEE_EU_URL} target="_blank" rel="noopener noreferrer" className={LINK}>
            {m.europe}
          </a>
        </li>
        <li>
          <a href={notice.src} target="_blank" rel="noopener noreferrer" className={LINK}>
            {m.fullSize}
          </a>
        </li>
      </ul>
      <details>
        <summary className="cursor-pointer font-medium">{m.textSummary}</summary>
        <div className="mt-2 flex max-w-prose flex-col gap-2 text-ink-secondary">
          {m.text.map((block) =>
            typeof block === "string" ? (
              <p key={block}>{block}</p>
            ) : (
              <ul key={block[0]} className="list-disc pl-5">
                {block.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            ),
          )}
        </div>
      </details>
    </div>
  );
}

/**
 * Fraza vizibilă din pagina de produs, din checkout și din ofertă: notificarea apare la primul clic (ghidul Comisiei), într-o
 * fereastră destul de lată ca să se vadă întreagă. Popover nativ: merge fără JavaScript, se închide cu Esc sau cu clic în afară.
 */
export function LegalGuaranteeNotice() {
  const id = useId();
  return (
    <div className="rounded-card border border-line-subtle px-4 py-1" data-guarantee-notice>
      <button type="button" popoverTarget={id} className={`${BUTTON} w-full ${LINK}`}>
        {m.summary}
      </button>
      <div
        id={id}
        popover="auto"
        role="dialog"
        aria-label={m.title}
        className="m-auto max-h-11/12 w-11/12 max-w-2xl overflow-y-auto rounded-card border border-line-subtle bg-surface-page p-4 text-ink shadow-popover backdrop:bg-scrim"
      >
        <div className="flex justify-end">
          <button
            type="button"
            popoverTarget={id}
            popoverTargetAction="hide"
            className={`${BUTTON} ${LINK}`}
          >
            {m.close}
          </button>
        </div>
        <LegalGuaranteeFigure />
      </div>
    </div>
  );
}
