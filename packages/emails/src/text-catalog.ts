/**
 * Lista textelor de email pentru editorul din administrare: textele din `texts.ts` plus titlul și previzualizarea fiecărui
 * email trimis clientului. Modul fără React, ca să poată fi citit de aplicația web.
 */
import { TEMPLATE_CATALOG } from "./catalog";
import { EMAIL_TEXTS, type EmailTextDefinition, type EmailTextGroup } from "./texts";

export interface EmailTextEntry extends EmailTextDefinition {
  key: string;
}

/** Confirmarea primirii declarației de retragere e dovada cerută de lege: nimic din ea nu se schimbă. */
const LEGAL_TEMPLATES: ReadonlySet<string> = new Set(["withdrawal.acknowledgment"]);

const AFTER_SALE = /^(voucher|return|loyalty|marketing)\./;
const ACCOUNT = /^account\./;

const groupOf = (template: string): EmailTextGroup => {
  if (ACCOUNT.test(template)) return "emailAccount";
  return AFTER_SALE.test(template) ? "emailAfterSale" : "emailOrder";
};

export function emailTextEntries(): EmailTextEntry[] {
  const fixed = Object.entries(EMAIL_TEXTS).map(([key, text]) => ({ key, ...text }));
  const headings = TEMPLATE_CATALOG.filter(
    (d) => d.audience === "customer" && d.wired && !d.fixedText && !LEGAL_TEMPLATES.has(d.key),
  ).flatMap((definition) =>
    (["heading", "preview"] as const).map((part) => ({
      key: `email.template.${definition.key}.${part}`,
      group: groupOf(definition.key),
      original: definition[part].replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, "{$1}"),
      vars: definition.variables.map((variable) => variable.name),
      variant: `${definition.label}: ${part === "heading" ? "titlul" : "previzualizarea din inbox"}`,
    })),
  );
  return [...fixed, ...headings];
}
