import { render } from "@react-email/render";
import { createElement } from "react";
import { emailTexts, type EmailTextOverrides, type EmailTexts } from "./texts";
import type { EmailTheme } from "./theme";
import { ActionEmail, type ActionEmailProps } from "./templates/action-email";

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export type EmailContent =
  | { kind: "verify-email"; name: string; link: string; validForHours: number }
  | { kind: "reset-password"; name: string; link: string; validForMinutes: number }
  | { kind: "two-factor-lock"; name: string; lockoutMinutes: number; link: string }
  | { kind: "back-in-stock"; productTitle: string; variantLabel: string | null; link: string };

/** Subiectul și previzualizarea stau pe o singură linie, indiferent ce conține titlul produsului. */
const oneLine = (value: string): string => value.replace(/\s+/g, " ").trim();

/** «Bună, Ana,» sau «Bună,» când nu avem numele. */
export const greetingOf = (t: EmailTexts, name: string): string =>
  name.trim()
    ? t("email.common.greeting", { nume: name.trim() })
    : t("email.common.greetingNoName");

// condiția despre ștergerea adresei la «Anunță-mă» ține de datele personale: rămâne în cod
const BACK_IN_STOCK_ONCE =
  "Acesta este singurul mesaj pe care îl primești pentru această cerere; adresa ta a fost ștearsă.";
const BACK_IN_STOCK_IGNORE =
  "Dacă nu ai cerut tu această notificare, poți ignora mesajul; adresa ta a fost ștearsă și nu vei mai primi altele.";

const validity = (t: EmailTexts, unit: "hour" | "minute", amount: number): string =>
  t("email.common.linkValidity", { durata: t.count(unit, amount) });

function propsFor(theme: EmailTheme, content: EmailContent, t: EmailTexts): ActionEmailProps {
  const store = { magazin: theme.storeName };
  const footer = t("email.common.sentBy", store);
  const linkFallback = t("email.common.linkFallback");
  switch (content.kind) {
    case "verify-email":
      return {
        theme,
        preview: t("email.verify.preview"),
        heading: t("email.verify.heading"),
        greeting: greetingOf(t, content.name),
        paragraphs: [t("email.verify.intro", store)],
        buttonLabel: t("email.verify.button"),
        link: content.link,
        linkFallback,
        validity: validity(t, "hour", content.validForHours),
        ignoreNotice: t("email.common.ignoreNotice"),
        footer,
      };
    case "reset-password":
      return {
        theme,
        preview: t("email.reset.preview"),
        heading: t("email.reset.heading"),
        greeting: greetingOf(t, content.name),
        paragraphs: [t("email.reset.intro", store), t("email.reset.afterNotice")],
        buttonLabel: t("email.reset.button"),
        link: content.link,
        linkFallback,
        validity:
          content.validForMinutes % 60 === 0
            ? validity(t, "hour", content.validForMinutes / 60)
            : validity(t, "minute", content.validForMinutes),
        ignoreNotice: t("email.common.ignoreNotice"),
        footer,
      };
    case "two-factor-lock":
      return {
        theme,
        preview: t("email.twoFactor.preview"),
        heading: t("email.twoFactor.heading"),
        greeting: greetingOf(t, content.name),
        paragraphs: [
          t("email.twoFactor.intro", store),
          t("email.twoFactor.locked", { durata: t.count("minute", content.lockoutMinutes) }),
          t("email.twoFactor.notYou"),
        ],
        buttonLabel: t("email.twoFactor.button"),
        link: content.link,
        linkFallback,
        ignoreNotice: t("email.twoFactor.ignoreNotice"),
        footer,
      };
    case "back-in-stock":
      return {
        theme,
        preview: t("email.backInStock.preview", { produs: oneLine(content.productTitle) }),
        heading: t("email.backInStock.heading"),
        greeting: greetingOf(t, ""),
        paragraphs: [
          content.variantLabel
            ? t("email.backInStock.introVariant", {
                produs: oneLine(content.productTitle),
                varianta: content.variantLabel,
              })
            : t("email.backInStock.intro", { produs: oneLine(content.productTitle) }),
          BACK_IN_STOCK_ONCE,
        ],
        buttonLabel: t("email.backInStock.button"),
        link: content.link,
        linkFallback,
        ignoreNotice: BACK_IN_STOCK_IGNORE,
        footer,
      };
  }
}

function subjectFor(theme: EmailTheme, content: EmailContent, t: EmailTexts): string {
  const store = { magazin: theme.storeName };
  switch (content.kind) {
    case "verify-email":
      return oneLine(t("email.verify.subject", store));
    case "reset-password":
      return oneLine(t("email.reset.subject", store));
    case "two-factor-lock":
      return oneLine(t("email.twoFactor.subject", store));
    case "back-in-stock":
      return oneLine(
        t("email.backInStock.subject", {
          magazin: theme.storeName,
          produs: content.productTitle,
        }),
      );
  }
}

/** Randează un email tranzacțional în HTML + variantă text, în română, cu tema dată. */
export async function renderEmail(
  theme: EmailTheme,
  content: EmailContent,
  texts: EmailTextOverrides = {},
): Promise<RenderedEmail> {
  const t = emailTexts(texts);
  const element = createElement(ActionEmail, propsFor(theme, content, t));
  const [html, text] = await Promise.all([render(element), render(element, { plainText: true })]);
  return { subject: subjectFor(theme, content, t), html, text };
}
