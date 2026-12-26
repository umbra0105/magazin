import { COOKIE_REGISTRY, findLegalPlaceholders, LEGAL_KINDS, legalPath } from "@ecom/shared";
import { legalTitlesRo, WITHDRAWAL_FORM_HEADING_RO } from "@ecom/shared/legal-texts-ro";
import { describe, expect, it } from "vitest";
import { emptyLegalFacts, fullLegalFacts } from "../test-utils/legal-facts";
import { legalPlaceholdersIn, sanitizeLegalHtml } from "./content";
import { LEGAL_TEMPLATES, renderLegalDraft, templateStrings } from "./templates";

/** Generatorul de ciorne (Faza 16d): doar din date; ce lipsește rămâne vizibil «de completat»; nimic scris de mână. */
const full = (kind: (typeof LEGAL_KINDS)[number], over = {}) =>
  renderLegalDraft(kind, fullLegalFacts(over));
const empty = (kind: (typeof LEGAL_KINDS)[number]) => renderLegalDraft(kind, emptyLegalFacts());

describe("șabloanele", () => {
  it("câte unul pe tip, cu versiune și titlu din numele paginii", () => {
    expect(Object.keys(LEGAL_TEMPLATES).sort()).toEqual([...LEGAL_KINDS].sort());
    for (const kind of LEGAL_KINDS) {
      const draft = empty(kind);
      expect(draft.templateVersion, kind).toBeGreaterThanOrEqual(1);
      expect(draft.title, kind).toBe(legalTitlesRo[kind]);
      expect(draft.notes.length, kind).toBeGreaterThan(0);
    }
  });

  it("niciun număr, termen, sumă sau adresă scrise în șabloane: vin din date", () => {
    const strings = LEGAL_KINDS.flatMap((kind) => templateStrings(kind));
    expect(strings.length).toBeGreaterThan(40);
    for (const text of strings) {
      const bare = text.replace(/\{\{[^}]*\}\}/g, "");
      expect(bare, text).not.toMatch(/\d/);
      expect(bare, text).not.toMatch(/@|https?:|\bSRL\b|\blei\b|\bRON\b/);
    }
  });

  it("niciun act normativ citat (nu au fost verificate pe surse oficiale)", () => {
    for (const kind of LEGAL_KINDS) {
      const { html } = full(kind);
      expect(html, kind).not.toMatch(
        /\bOUG\b|\bLeg(?:ea|ii) nr\b|\bRegulamentul(?:ui)? \(|\bDirectiva \d|\bart\. ?\d|\bGDPR\b/,
      );
    }
  });

  it("textul iese deja curat din sanitizator și cu legături permise", () => {
    for (const kind of LEGAL_KINDS) {
      for (const draft of [empty(kind), full(kind)]) {
        expect(sanitizeLegalHtml(draft.html), kind).toBe(draft.html);
        expect(draft.html.length, kind).toBeGreaterThan(100);
      }
    }
  });

  it("aceleași date, același rezultat", () => {
    for (const kind of LEGAL_KINDS) expect(full(kind)).toEqual(full(kind));
  });
});

describe("funcția de retragere din contract", () => {
  it.each(["terms", "returns"] as const)("%s: spune că există și unde e", (kind) => {
    const { html } = full(kind);
    expect(html).toContain('<a href="/retragere">Retrageți-vă din contract aici</a>');
  });
});

describe("date lipsă", () => {
  it.each(["terms", "privacy", "returns", "gdpr", "anpc"] as const)(
    "%s: datele firmei necompletate rămân «de completat», nu spații goale",
    (kind) => {
      const draft = empty(kind);
      const found = legalPlaceholdersIn(draft.title, draft.html).join(" | ");
      expect(found).toContain("denumirea firmei");
      expect(found).toContain("emailul de contact");
      // fără etichete urmate de nimic
      expect(draft.html).not.toMatch(
        /(?:cu sediul în|identificare fiscală|scrie la|scrie-ne la|email:|telefonic, la) *(?:,|\.|<\/)/i,
      );
    },
  );

  it("adresele ANPC și SAL lipsă sau nesigure rămân «de completat»", () => {
    expect(findLegalPlaceholders(empty("anpc").html).join(" ")).toMatch(/ANPC/);
    const unsafe = full("anpc", {
      legal: { anpcUrl: "http://nesigur.example", salUrl: "javascript:x" },
    });
    expect(unsafe.html).not.toContain("nesigur.example");
    expect(unsafe.html).not.toContain("javascript:");
    expect(findLegalPlaceholders(unsafe.html).length).toBeGreaterThanOrEqual(2);
  });

  it("orice ciornă păstrează locuri pe care doar omul și avocatul le pot completa (nu se publică așa)", () => {
    for (const kind of LEGAL_KINDS) {
      const draft = full(kind);
      expect(legalPlaceholdersIn(draft.title, draft.html).length, kind).toBeGreaterThan(0);
    }
  });
});

describe("platforma SOL, închisă la 20 iulie 2025", () => {
  it("nu apare în nicio ciornă", () => {
    for (const kind of LEGAL_KINDS) {
      const { html, title } = full(kind);
      // adresa paginii («/anpc-sal-sol») e fixată în baza de date și rămâne: contează textul
      const text = `${title} ${html}`.replaceAll("/anpc-sal-sol", "");
      expect(text, kind).not.toMatch(/\bSOL\b|soluționare online|consumers\/odr/i);
    }
  });
});

describe("garanția legală în Termeni (OUG 34/2014 art. 6 alin. (1) lit. l și l^2)", () => {
  it("spune durata minimă, trimite la notificare și pomenește conținutul digital", () => {
    const { html } = full("terms");
    expect(html).toContain("minimum doi ani");
    expect(html).toContain('href="/garantie-legala"');
    expect(html).toContain("Conținutul digital și serviciile digitale beneficiază");
  });
});

describe("datele din setări ajung în text", () => {
  it("firma, contactul, termenele și limitele", () => {
    const { html } = full("terms");
    for (const value of [
      "Magazinul Santinelă",
      "Santinelă Comerț",
      "RO-SANT-001",
      "J-SANT-002",
      "Strada Santinelei 3, Orașul Probă",
      "contact@santinela.example",
      "0700 000 111",
      "RO00SANT0000000000000001",
      "Banca Santinelă",
      "33",
      "România",
      "10.000,00",
      "5.000,00",
      "1.234,00",
      "Livrare până la poartă.",
    ]) {
      expect(html, value).toContain(value);
    }
    expect(html).toContain(`href="${legalPath("returns")}"`);
    expect(findLegalPlaceholders(html).join(" ")).not.toMatch(/denumirea firmei|emailul|IBAN/);
  });

  it("metodele de plată și de livrare apar doar când sunt active", () => {
    const on = full("terms").html;
    expect(on).toContain("Netopia");
    expect(on).toContain("Transfer bancar");
    expect(on).toContain("Ridicare personală");
    expect(on).toContain("wootPRO");
    const off = full("terms", {
      cardProvider: null,
      transfer: null,
      pickupEnabled: false,
      carrier: null,
    }).html;
    for (const word of [
      "Netopia",
      "Card online",
      "Transfer bancar",
      "Ridicare personală",
      "wootPRO",
    ]) {
      expect(off, word).not.toContain(word);
    }
  });

  it("voucherele și punctele apar doar cu funcția pornită", () => {
    expect(full("terms").html).toMatch(/voucher/i);
    expect(full("returns").html).toMatch(/voucher/i);
    expect(full("terms").html).toMatch(/puncte/i);
    const off = { vouchers: null, loyalty: null };
    expect(full("terms", off).html).not.toMatch(/voucher|puncte/i);
    expect(full("returns", off).html).not.toMatch(/voucher/i);
  });

  it("magazinul neplătitor de TVA nu afirmă că prețurile includ TVA", () => {
    expect(full("terms").html).toContain("includ TVA");
    const company = { ...fullLegalFacts().company, isVatPayer: false };
    expect(full("terms", { company }).html).not.toContain("includ TVA");
  });

  it("textul din setări nu poate strecura HTML", () => {
    const company = { ...fullLegalFacts().company, legalName: '<script>x</script> "Firma" & fiii' };
    const { html } = full("terms", { company });
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("politica de cookie-uri listează fiecare cookie din registrul din cod", () => {
    const { html } = full("cookies");
    for (const cookie of COOKIE_REGISTRY) expect(html, cookie.name).toContain(cookie.name);
    expect(html).toContain("31 de zile");
  });

  it("politica de cookie-uri: cele ale Google Analytics apar la «Statistici și marketing», nu printre cele strict necesare", () => {
    const { html } = full("cookies");
    const necessary = html.slice(
      html.indexOf("Cookie-urile strict necesare"),
      html.indexOf("Date păstrate în browser"),
    );
    const analytics = html.slice(
      html.indexOf("Statistici și marketing"),
      html.indexOf("Cum îți schimbi alegerea"),
    );
    expect(necessary).toContain("ecom_cart");
    expect(necessary).not.toContain("_ga");
    expect(analytics).toContain("<strong>_ga</strong>");
    expect(analytics).toContain("<strong>_ga_*</strong>");
    expect(analytics).not.toContain("ecom_cart");
    expect(analytics).toContain("730 de zile");
  });

  it("politica de retur are la sfârșit formularul-model, cu datele firmei", () => {
    const { html } = full("returns");
    const at = html.indexOf(`<h2>${WITHDRAWAL_FORM_HEADING_RO}</h2>`);
    expect(at).toBeGreaterThan(0);
    const form = html.slice(at);
    expect(form).toContain("Santinelă Comerț");
    expect(form).toContain("contact@santinela.example");
    expect(form.indexOf("<h2>", 1)).toBe(-1);
  });
});
