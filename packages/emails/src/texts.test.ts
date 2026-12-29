import { describe, expect, it } from "vitest";
import { TEMPLATE_CATALOG, templateDefinition } from "./catalog";
import { renderEmail, type EmailContent } from "./render";
import {
  renderTemplateEmail,
  sampleContext,
  SAMPLE_ORDER,
  templateTextKey,
} from "./render-template";
import type { TemplateContext, TemplateDefinition } from "./template-model";
import { emailTextEntries } from "./text-catalog";
import { EMAIL_TEXTS, emailTexts } from "./texts";
import type { EmailTheme } from "./theme";

const theme: EmailTheme = {
  storeName: "Magazin Exemplu",
  logoUrl: null,
  colors: {
    bg: "#ffffff",
    fg: "#111111",
    muted: "#555555",
    border: "#dddddd",
    primary: "#0b5cad",
    primaryFg: "#ffffff",
  },
  fontFamily: "Arial",
  radiusPx: 6,
};

/** Fiecare text, schimbat: un semn cu cheia, apoi variabilele lui. */
const marked = Object.fromEntries(
  Object.entries(EMAIL_TEXTS).map(([key, text]) => [
    key,
    `[[${key}]] ${text.vars.map((name) => `{${name}}`).join(" ")}`.trim(),
  ]),
);

const RICH_VARS = {
  awb: "AWB123",
  curier: "Curier Exemplu",
  linkPlata: "https://magazin.exemplu/plata",
  notaPlata: "Notă.",
  produse: "Pompă",
  dezabonare: "https://magazin.exemplu/dezabonare",
  puncteIntoarse: "da",
  linkUrmarire: "https://curier.exemplu/awb",
  adresaRetur: "Str. Exemplu 1",
  mesaj: "La mulți ani!",
  codMascat: "…ABCD",
  cod: "AAAA-BBBB",
};

const contexts = (definition: TemplateDefinition): TemplateContext[] => {
  const base = sampleContext(definition);
  const rich: TemplateContext = {
    ...base,
    vars: { ...base.vars, ...RICH_VARS, minim: "300,00 lei" },
    order: {
      ...SAMPLE_ORDER,
      totals: {
        ...SAMPLE_ORDER.totals,
        codFee: "5,00 lei",
        pointsDiscount: "-2,00 lei",
        voucher: { label: "V", amount: "-10,00 lei", payable: "1,00 lei", remaining: "0,00 lei" },
      },
      loyalty: { pointsUsed: "20 de puncte", pointsToEarn: "5 puncte" },
      digital: { consentText: "Sunt de acord.", accessRule: "after_delivery" },
      delivery: { ...SAMPLE_ORDER.delivery, transport: "Curier", pickupHoursText: "L–V 9–17" },
    },
  };
  const other: TemplateContext = {
    ...base,
    vars: { ...base.vars, ...RICH_VARS, minim: "" },
    order: { ...SAMPLE_ORDER, digital: { consentText: null, accessRule: "after_payment" } },
  };
  return [rich, other];
};

const ACCOUNT: readonly EmailContent[] = [
  { kind: "verify-email", name: "Ana", link: "https://m.exemplu/v", validForHours: 1 },
  { kind: "reset-password", name: "", link: "https://m.exemplu/r", validForMinutes: 30 },
  { kind: "two-factor-lock", name: "Ana", link: "https://m.exemplu/t", lockoutMinutes: 15 },
  {
    kind: "back-in-stock",
    productTitle: "Pompă",
    variantLabel: "Alb",
    link: "https://m.exemplu/p",
  },
  { kind: "back-in-stock", productTitle: "Pompă", variantLabel: null, link: "https://m.exemplu/p" },
];

const CUSTOMER = TEMPLATE_CATALOG.filter((d) => d.audience === "customer");

async function renderAll(texts: Record<string, string>): Promise<string> {
  const out: string[] = [];
  for (const definition of CUSTOMER) {
    for (const context of contexts(definition)) {
      const email = await renderTemplateEmail(theme, definition.key, context, { texts });
      out.push(email.subject, email.text, email.html);
    }
  }
  for (const content of ACCOUNT) {
    const email = await renderEmail(theme, content, texts);
    out.push(email.subject, email.text, email.html);
  }
  return out.join("\n");
}

describe("textele emailurilor care se schimbă din administrare", () => {
  it("fiecare text din listă chiar ajunge într-un email", async () => {
    const all = (await renderAll(marked)).toLocaleLowerCase("ro");
    // textele din datele comenzii se compun în lucrător; numerele cu zi și punct, la fel
    const fromRenderer = Object.keys(EMAIL_TEXTS).filter(
      (key) => !/^email\.(ctx\.|unit\.(day|point))/.test(key),
    );
    // unitățile au câte trei forme: ajunge una din ele
    const missing = fromRenderer.filter((key) => {
      const stem = key.split("#")[0] as string;
      return !all.includes(`[[${stem}`.toLocaleLowerCase("ro"));
    });
    expect(missing).toEqual([]);
  });

  it("textele cerute de lege rămân, orice s-ar schimba din administrare", async () => {
    const all = await renderAll(marked);
    for (const legal of [
      "Cine ți-a vândut",
      "Dreptul de retragere (14 zile)",
      "Formularul-model de retragere",
      "Garanția legală",
      "Reclamații și soluționarea litigiilor",
      "Ai acceptat, separat de termeni",
      "din care TVA",
      "Total de plată (TVA inclus)",
      "Termen de executare",
      "Suma de plată",
      "Voucherul nu se schimbă în bani.",
      "nu se restituie în bani",
      "Poți cere rambursarea în 14 zile",
      "Dezabonează-te",
      "Nu mai primi cereri de recenzie",
      "Confirmă abonarea",
      "După confirmare te poți dezabona oricând",
      "adresa ta a fost ștearsă",
      "Conținutul declarației",
    ]) {
      // titlurile apar cu majuscule în varianta text
      expect(all.toLocaleLowerCase("ro"), legal).toContain(legal.toLocaleLowerCase("ro"));
    }
  });

  it("un text gol sau doar cu spații revine la cel din cod", () => {
    const t = emailTexts({ "email.block.order": "  ", "email.row.products": "" });
    expect(t("email.block.order")).toBe("Comanda ta");
    expect(t("email.row.products")).toBe("Produse");
  });

  it("acordul numerelor și schimbarea unei forme", () => {
    const t = emailTexts({ "email.unit.day#few": "{numar} zile lucrătoare" });
    expect([1, 2, 19, 20, 101].map((n) => t.count("day", n))).toEqual([
      "1 zi",
      "2 zile lucrătoare",
      "19 zile lucrătoare",
      "20 de zile",
      "101 zile lucrătoare",
    ]);
    expect(t.count("point", 1250)).toBe("1.250 de puncte");
  });

  it("titlul unui șablon se schimbă, cu variabilele lui; textul fix al invitației nu", async () => {
    const texts = {
      [templateTextKey("order.confirmation", "heading")]: "Comanda {numar} e la noi",
      [templateTextKey("auth.admin_invite", "heading")]: "Altceva",
      "email.common.greetingNoName": "Salut,",
    };
    const confirmation = templateDefinition("order.confirmation") as TemplateDefinition;
    const email = await renderTemplateEmail(theme, confirmation.key, sampleContext(confirmation), {
      texts,
    });
    expect(email.text).toContain("COMANDA WEB-000123 E LA NOI");
    const invite = templateDefinition("auth.admin_invite") as TemplateDefinition;
    const fixed = await renderTemplateEmail(theme, invite.key, sampleContext(invite), { texts });
    expect(fixed.text).not.toContain("ALTCEVA");
    expect(fixed.text).not.toContain("Salut,");
  });
});

describe("lista pentru editor", () => {
  const entries = emailTextEntries();

  it("chei unice, fiecare cu textul din cod și cu variabilele lui", () => {
    expect(new Set(entries.map((e) => e.key)).size).toBe(entries.length);
    for (const entry of entries) {
      expect(entry.original.trim(), entry.key).not.toBe("");
      const used = [...entry.original.matchAll(/\{([^{}]*)\}/g)].map((m) => m[1] as string);
      expect(
        used.filter((name) => !entry.vars.includes(name)),
        entry.key,
      ).toEqual([]);
    }
  });

  it("titlul și previzualizarea fiecărui email trimis clientului, fără confirmarea retragerii", () => {
    const keys = new Set(entries.map((e) => e.key));
    for (const definition of CUSTOMER.filter((d) => d.wired)) {
      const editable = definition.key !== "withdrawal.acknowledgment";
      expect(keys.has(templateTextKey(definition.key, "heading")), definition.key).toBe(editable);
      expect(keys.has(templateTextKey(definition.key, "preview")), definition.key).toBe(editable);
    }
    expect([...keys].filter((key) => key.includes("internal.") || key.includes("auth."))).toEqual(
      [],
    );
  });

  it("niciun text cerut de lege nu e în listă", () => {
    const legal =
      /retragere|garanți|ANPC|litigii|Ai acceptat|TVA|Total de plată|Total comandă|Suma de plată|Termen de executare|Dezabon|Nu mai primi|^Confirmă abonarea$|nu se schimbă în bani|nu se restituie|rambursarea în 14 zile|fost ștearsă/i;
    expect(entries.filter((e) => legal.test(e.original)).map((e) => e.key)).toEqual([]);
  });
});
