import {
  COOKIE_REGISTRY,
  legalPath,
  legalPlaceholder,
  pluralRo,
  type CookieEntry,
  type LegalKind,
  storeMoneyText,
} from "@ecom/shared";
import { GUARANTEE_PATH } from "@ecom/shared/legal";
import { cookiePurposesRo, legalTitlesRo } from "@ecom/shared/legal-texts-ro";
import type { LegalFacts } from "../facts";

/**
 * Motorul șabloanelor de pagini legale (Faza 16d). Un șablon e text românesc cu marcaje `{{…}}`; valorile vin DOAR din
 * datele magazinului. O valoare lipsă devine «[de completat: ce lipsește]», vizibil, iar pagina nu se poate publica până
 * dispare. În șabloane nu se scriu numere, termene, sume sau adrese (un test o verifică).
 */

export type Condition = (facts: LegalFacts) => boolean;
export type ListItem = string | { text: string; when: Condition };

export type TemplateBlock =
  | { p: string; when?: Condition }
  | { list: readonly ListItem[]; when?: Condition }
  /** Lista cookie-urilor dintr-o categorie a registrului. */
  | { cookieList: "necessary" | "analytics" };

export interface TemplateSection {
  title: string;
  when?: Condition;
  blocks: readonly TemplateBlock[];
}

export interface LegalTemplate {
  /** Crește la orice schimbare de text a șablonului. */
  version: number;
  sections: readonly TemplateSection[];
  /** Ce a presupus generatorul, pentru cel care revizuiește (nu apare public). */
  notes: (facts: LegalFacts) => string[];
}

interface Marker {
  label: string;
  value: (facts: LegalFacts) => string;
}

const money = (facts: LegalFacts, minor: number): string =>
  storeMoneyText(
    new Intl.NumberFormat(facts.locale, { style: "currency", currency: facts.currency }).format(
      minor / 100,
    ),
    facts.currency,
  );

const days = (n: number) => pluralRo(n, "zi", "zile", "de zile");
const workdays = (n: number) =>
  pluralRo(n, "zi lucrătoare", "zile lucrătoare", "de zile lucrătoare");

const PROVIDERS = {
  netopia: "Netopia",
  euplatesc: "EuPlătesc",
  wootpro: "wootPRO",
  oblio: "Oblio",
  bunny: "Bunny Stream",
} as const;

const provider = (code: keyof typeof PROVIDERS | null): string => (code ? PROVIDERS[code] : "");

export const MARKERS = {
  numeMagazin: { label: "numele magazinului", value: (f) => f.storeName },
  denumireFirma: { label: "denumirea firmei", value: (f) => f.company.legalName },
  cui: { label: "codul de identificare fiscală", value: (f) => f.company.vatId },
  regCom: { label: "numărul de la registrul comerțului", value: (f) => f.company.tradeRegisterNo },
  sediu: { label: "sediul firmei", value: (f) => f.company.address },
  email: { label: "emailul de contact", value: (f) => f.company.email },
  telefon: { label: "telefonul de contact", value: (f) => f.company.phone },
  programContact: { label: "programul de contact", value: (f) => f.company.contactHours },
  iban: { label: "contul bancar (IBAN)", value: (f) => f.company.iban },
  banca: { label: "banca", value: (f) => f.company.bankName },
  tari: { label: "țările în care se vinde", value: (f) => f.countries.join(", ") },
  moneda: { label: "moneda", value: (f) => f.currency },
  cotaTva: {
    label: "cota de TVA",
    value: (f) => `${new Intl.NumberFormat(f.locale).format(f.vatRatePercent)}%`,
  },
  zileRetragere: { label: "termenul de retragere", value: (f) => days(f.returnWindowDays) },
  limitaRambursPf: {
    label: "limita de ramburs pentru persoane fizice",
    value: (f) => money(f, f.cod.individualMinor),
  },
  limitaRambursPj: {
    label: "limita de ramburs pentru persoane juridice",
    value: (f) => money(f, f.cod.companyMinor),
  },
  zileTransfer: {
    label: "termenul de plată prin transfer",
    value: (f) => (f.transfer ? workdays(f.transfer.workdays) : ""),
  },
  minuteRezervare: {
    label: "durata rezervării la plata cu cardul",
    value: (f) => pluralRo(f.reservationMinutes, "minut", "minute", "de minute"),
  },
  procesatorPlati: { label: "procesatorul de plăți", value: (f) => provider(f.cardProvider) },
  curier: { label: "firma de curierat", value: (f) => provider(f.carrier) },
  facturare: { label: "furnizorul de facturare", value: (f) => provider(f.invoicingProvider) },
  video: { label: "furnizorul de livrare video", value: (f) => provider(f.videoProvider) },
  notaLivrare: { label: "condițiile de livrare", value: (f) => f.deliveryNotice },
  pragTransportGratuit: {
    label: "pragul de transport gratuit",
    value: (f) =>
      f.freeShippingThresholdMinor === null ? "" : money(f, f.freeShippingThresholdMinor),
  },
  adresaRidicare: { label: "adresa de ridicare", value: (f) => f.company.address },
  programRidicare: { label: "programul de ridicare", value: (f) => f.company.pickupHours },
  zileVoucher: {
    label: "valabilitatea voucherelor",
    value: (f) => (f.vouchers ? days(f.vouchers.validityDays) : ""),
  },
  zileRetragereVoucher: {
    label: "termenul de retragere din voucher",
    value: (f) => (f.vouchers ? days(f.vouchers.withdrawalDays) : ""),
  },
  luniPuncte: {
    label: "valabilitatea punctelor",
    value: (f) => (f.loyalty ? pluralRo(f.loyalty.expiryMonths, "lună", "luni", "de luni") : ""),
  },
  zileContact: {
    label: "păstrarea mesajelor de contact",
    value: (f) => days(f.retention.contactDays),
  },
  zileAnunta: {
    label: "păstrarea cererilor «Anunță-mă»",
    value: (f) => days(f.retention.backInStockDays),
  },
  zileAccesDigital: {
    label: "păstrarea jurnalului de accesări",
    value: (f) => days(f.retention.digitalAccessLogDays),
  },
  aniComenzi: {
    label: "păstrarea comenzilor",
    value: (f) => pluralRo(f.retention.orderYears, "an", "ani", "de ani"),
  },
  zileConsimtamant: {
    label: "durata alegerii despre cookie-uri",
    value: () => cookieDuration(CONSENT_ENTRY, null),
  },
} satisfies Record<string, Marker>;

export type MarkerName = keyof typeof MARKERS;

const URLS = {
  anpc: { label: "adresa https a paginii ANPC", value: (f: LegalFacts) => f.legal.anpcUrl },
  sal: { label: "adresa https a paginii SAL", value: (f: LegalFacts) => f.legal.salUrl },
};

const CONSENT_ENTRY = COOKIE_REGISTRY.find((c) => c.purpose === "consent") as CookieEntry;

function cookieDuration(cookie: CookieEntry, facts: LegalFacts | null): string {
  const { duration } = cookie;
  if ("session" in duration) return "până la închiderea browserului";
  if ("daysFromSetting" in duration) {
    if (!facts) return "";
    return days(
      duration.daysFromSetting === "cart.guestCartDays"
        ? facts.retention.guestCartDays
        : facts.retention.sessionDays,
    );
  }
  if (duration.seconds >= 86_400) return days(Math.round(duration.seconds / 86_400));
  if (duration.seconds < 3_600) {
    return pluralRo(Math.round(duration.seconds / 60), "minut", "minute", "de minute");
  }
  return pluralRo(Math.round(duration.seconds / 3_600), "oră", "ore", "de ore");
}

const escape = (text: string): string =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

const attribute = (text: string): string => escape(text).replaceAll('"', "&quot;");

const missing = (label: string) => escape(legalPlaceholder(label));

const link = (href: string, label: string) => `<a href="${attribute(href)}">${escape(label)}</a>`;

/** Funcția de retragere din contract: aceeași adresă și același text ca legătura din subsol. */
const WITHDRAWAL_LINK = { href: "/retragere", label: "Retrageți-vă din contract aici" };

function marker(token: string, facts: LegalFacts, used: Record<string, string>): string {
  const [kind, argument] = token.split(":") as [string, string | undefined];
  if (token === "retragere") return link(WITHDRAWAL_LINK.href, WITHDRAWAL_LINK.label);
  if (token === "garantie") return link(GUARANTEE_PATH, "Garanția legală");
  if (kind === "pagina" && argument) {
    const page = argument as LegalKind;
    return link(legalPath(page), legalTitlesRo[page]);
  }
  if (kind === "adresa" && argument) {
    const source = URLS[argument as keyof typeof URLS];
    const url = source.value(facts);
    used[token] = url;
    return /^https:\/\/[^\s"<>]+$/i.test(url) ? link(url, url) : missing(source.label);
  }
  const definition = MARKERS[token as MarkerName];
  if (!definition) throw new Error(`marcaj necunoscut în șablon: ${token}`);
  const value = definition.value(facts);
  used[token] = value;
  return value === "" ? missing(definition.label) : escape(value);
}

const fill = (text: string, facts: LegalFacts, used: Record<string, string>): string =>
  escape(text).replace(/\{\{([^}]+)\}\}/g, (_match, token: string) => marker(token, facts, used));

function cookieList(
  category: "necessary" | "analytics",
  facts: LegalFacts,
  used: Record<string, string>,
): string {
  const items = COOKIE_REGISTRY.filter((cookie) => cookie.category === category).map((cookie) => {
    const secure = cookie.secureName ? ` (pe HTTPS: ${escape(cookie.secureName)})` : "";
    const life = cookieDuration(cookie, facts);
    used[`cookie:${cookie.name}`] = life;
    return `<li><strong>${escape(cookie.name)}</strong>${secure}: ${escape(cookiePurposesRo[cookie.purpose])}. Durată: ${escape(life)}.</li>`;
  });
  return `<ul>${items.join("")}</ul>`;
}

const applies = (item: { when?: Condition }, facts: LegalFacts) => item.when?.(facts) ?? true;

function renderBlock(
  block: TemplateBlock,
  facts: LegalFacts,
  used: Record<string, string>,
): string {
  if ("cookieList" in block) return cookieList(block.cookieList, facts, used);
  if (!applies(block, facts)) return "";
  if ("p" in block) return `<p>${fill(block.p, facts, used)}</p>`;
  const items = block.list
    .filter((item) => typeof item === "string" || item.when(facts))
    .map((item) => `<li>${fill(typeof item === "string" ? item : item.text, facts, used)}</li>`);
  return items.length > 0 ? `<ul>${items.join("")}</ul>` : "";
}

/** HTML-ul unui șablon pe datele date, și valoarea fiecărui marcaj folosit. */
export function renderTemplate(
  template: LegalTemplate,
  facts: LegalFacts,
): { html: string; values: Record<string, string> } {
  const values: Record<string, string> = {};
  const html = template.sections
    .filter((section) => applies(section, facts))
    .map(
      (section) =>
        `<h2>${fill(section.title, facts, values)}</h2>` +
        section.blocks.map((block) => renderBlock(block, facts, values)).join(""),
    )
    .join("");
  return { html, values };
}

/** Numele omenesc al unei valori folosite (pentru «datele s-au schimbat»). */
export function markerLabel(token: string): string {
  if (token.startsWith("cookie:")) return "duratele cookie-urilor";
  if (token.startsWith("adresa:")) return URLS[token.slice(7) as keyof typeof URLS].label;
  return MARKERS[token as MarkerName]?.label ?? token;
}

/** Textele scrise ale unui șablon (fără valori), pentru verificarea «nimic scris de mână». */
export function stringsOf(template: LegalTemplate): string[] {
  return template.sections.flatMap((section) => [
    section.title,
    ...section.blocks.flatMap((block) => {
      if ("p" in block) return [block.p];
      if ("list" in block) {
        return block.list.map((item) => (typeof item === "string" ? item : item.text));
      }
      return [];
    }),
  ]);
}
