"use client";

import Link from "@/components/store-link";
import { useEffect, useId, useRef, useState } from "react";
import { Dialog, StoreButton, cn } from "@ecom/ui";
import {
  ACCEPT_ALL,
  CONSENT_CATEGORIES,
  REFUSE_ALL,
  consentCookieString,
  parseConsent,
  readConsentCookie,
  type ConsentChoices,
} from "@/lib/consent";
import { getStoreMessages } from "@/messages/store";
import { announceConsentChange } from "./consent-gate";

const m = getStoreMessages().storefront.consent;

/** Butoanele bannerului pe telefon: mai mici, dar cu ținta de cel puțin 44 px. */
const COMPACT = "max-sm:h-11 max-sm:min-w-0 max-sm:px-1 max-sm:text-sm";

/** Evenimentul prin care subsolul redeschide preferințele (butonul «Setările cookie-urilor»). */
export const CONSENT_OPEN_EVENT = "ecom:consent-open";

/**
 * Bannerul de consimțământ (docs/19 §1: implicit REFUZAT). Cât timp nu există o alegere salvată, arată bannerul și NIMIC care
 * cere consimțământ nu pornește. «Refuz» și «Acceptă tot» au același stil și aceeași mărime (refuzul e la fel de ușor ca acceptul);
 * «Preferințe» deschide alegerea pe categorii. Alegerea ajunge într-un cookie propriu (12 luni); bannerul nu e un perete: pagina
 * rămâne folosibilă, iar focusul nu e capturat. Alegerea se citește din cookie DUPĂ hidratare (nu pe server): așa pagina
 * vitrinei poate fi servită din cache, la fel pentru toți vizitatorii; cât timp nu e citită, bannerul nu se desenează (nu clipește).
 */
export function ConsentBanner({
  policyHref = null,
}: {
  /** Politica de cookie-uri, doar când e publicată; altfel bannerul nu leagă spre nimic. */
  policyHref?: string | null;
} = {}) {
  // `undefined` = cookie-ul încă necitit (serverul și prima desenare); `null` = fără alegere valabilă
  const [saved, setSaved] = useState<ConsentChoices | null | undefined>(undefined);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [draft, setDraft] = useState<ConsentChoices>(REFUSE_ALL);
  const titleId = useId();
  const bannerRef = useRef<HTMLElement>(null);
  const visible = saved === null;

  // Bannerul e fix, jos: cât e vizibil, pagina primește jos un spațiu cât el, ca să nu acopere ultimele elemente (de exemplu
  // butonul «Plasează comanda» pe telefon), iar marginea de derulare de jos (`scroll-padding-bottom`) e tot cât bannerul: un câmp
  // care primește focus (de la tastatură sau după o validare) e adus deasupra lui, nu rămâne dedesubt (WCAG 2.4.11, focus
  // neascuns). Spațiul și marginea dispar odată cu bannerul.
  useEffect(() => {
    const banner = bannerRef.current;
    if (!visible || !banner) return;
    const reserve = () => {
      document.body.style.paddingBottom = `${banner.offsetHeight}px`;
      document.documentElement.style.scrollPaddingBottom = `${banner.offsetHeight}px`;
    };
    reserve();
    const observer = new ResizeObserver(reserve);
    observer.observe(banner);
    return () => {
      observer.disconnect();
      document.body.style.paddingBottom = "";
      document.documentElement.style.scrollPaddingBottom = "";
    };
  }, [visible]);

  useEffect(() => {
    setSaved(parseConsent(readConsentCookie(document.cookie)));
  }, []);

  useEffect(() => {
    const open = () => {
      setDraft(saved ?? REFUSE_ALL);
      setDialogOpen(true);
    };
    window.addEventListener(CONSENT_OPEN_EVENT, open);
    return () => window.removeEventListener(CONSENT_OPEN_EVENT, open);
  }, [saved]);

  const choose = (choices: ConsentChoices) => {
    document.cookie = consentCookieString(choices, window.location.protocol === "https:");
    setSaved(choices);
    setDialogOpen(false);
    announceConsentChange();
  };

  return (
    <>
      {saved === null ? (
        <section
          ref={bannerRef}
          aria-labelledby={titleId}
          data-consent-banner
          className="fixed inset-x-0 bottom-0 z-50 border-t border-line-subtle bg-surface-page text-ink shadow-popover"
        >
          <div className="mx-auto flex max-w-(--container-width) flex-col gap-3 px-gutter py-3 md:flex-row md:items-center md:justify-between md:gap-4 md:py-4">
            <div className="max-w-3xl">
              <p id={titleId} className="text-sm font-semibold sm:text-base">
                {m.title}
              </p>
              <p className="mt-1 text-sm leading-snug text-ink-secondary sm:leading-normal">
                {m.body}
                {policyHref ? (
                  <>
                    {" "}
                    <Link href={policyHref} className="text-link underline underline-offset-2">
                      {m.policy}
                    </Link>
                  </>
                ) : null}
              </p>
            </div>
            {/* pe telefon: toate trei pe un rând, 44 px; «Refuz» exact ca «Acceptă tot» */}
            <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-row md:shrink-0">
              <StoreButton
                className={COMPACT}
                data-consent="reject"
                onClick={() => choose(REFUSE_ALL)}
              >
                {m.reject}
              </StoreButton>
              <StoreButton
                className={COMPACT}
                data-consent="accept"
                onClick={() => choose(ACCEPT_ALL)}
              >
                {m.accept}
              </StoreButton>
              <StoreButton
                variant="secondary"
                className={COMPACT}
                data-consent="preferences"
                onClick={() => {
                  setDraft(REFUSE_ALL);
                  setDialogOpen(true);
                }}
              >
                {m.preferences}
              </StoreButton>
            </div>
          </div>
        </section>
      ) : null}
      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={m.dialogTitle}
        description={m.dialogBody}
        closeLabel={m.close}
      >
        <div className="flex flex-col gap-4">
          <label className="flex items-start gap-3">
            <input type="checkbox" checked disabled className="mt-1 size-4" />
            <span>
              <span className="block font-semibold">{m.necessary.title}</span>
              <span className="block text-sm text-ink-secondary">{m.necessary.description}</span>
            </span>
          </label>
          {CONSENT_CATEGORIES.map((category) => (
            <label key={category} className="flex items-start gap-3">
              <input
                type="checkbox"
                checked={draft[category]}
                onChange={(event) => setDraft({ ...draft, [category]: event.target.checked })}
                className="mt-1 size-4"
              />
              <span>
                <span className="block font-semibold">{m[category].title}</span>
                <span className="block text-sm text-ink-secondary">{m[category].description}</span>
              </span>
            </label>
          ))}
          <div className="flex justify-end">
            <StoreButton onClick={() => choose(draft)}>{m.save}</StoreButton>
          </div>
        </div>
      </Dialog>
    </>
  );
}

/** Butonul din subsol care redeschide preferințele (retragerea consimțământului trebuie să fie la fel de ușoară ca darea lui). */
export function ConsentSettingsButton({ className }: { className?: string }) {
  return (
    <button
      type="button"
      data-consent-settings
      onClick={() => window.dispatchEvent(new CustomEvent(CONSENT_OPEN_EVENT))}
      className={cn("max-sm:min-h-11", className)}
    >
      {m.footerLink}
    </button>
  );
}
