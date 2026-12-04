import { WITHDRAWAL_FORM_HEADING_RO } from "@ecom/shared/legal-texts-ro";
import { describe, expect, it } from "vitest";
import { splitWithdrawalForm } from "./legal-withdrawal";

/** Formularul de retragere din pagina de retur: o secțiune a textului, scoasă separat ca să poată fi tipărită singură. */
const heading = `<h2>${WITHDRAWAL_FORM_HEADING_RO}</h2>`;

describe("splitWithdrawalForm", () => {
  it("fără titlul formularului nu există secțiune", () => {
    expect(splitWithdrawalForm("<h2>Retur</h2><p>Text.</p>")).toBeNull();
    expect(splitWithdrawalForm(`<p>${WITHDRAWAL_FORM_HEADING_RO}</p>`)).toBeNull();
    expect(splitWithdrawalForm("")).toBeNull();
  });

  it("secțiunea ține de la titlul ei până la sfârșit; nimic nu se pierde", () => {
    const before = "<h2>Retur</h2><p>Text.</p>";
    const form = `${heading}<p>Către: …</p><ul><li><p>Numele</p></li></ul>`;
    expect(splitWithdrawalForm(before + form)).toEqual({ before, form, after: "" });
  });

  it("se oprește la următorul titlu de același nivel; un subtitlu rămâne în secțiune", () => {
    const form = `${heading}<h3>Datele tale</h3><p>Numele</p>`;
    const after = "<h2>Alte informații</h2><p>Text.</p>";
    expect(splitWithdrawalForm(`<p>Intro</p>${form}${after}`)).toEqual({
      before: "<p>Intro</p>",
      form,
      after,
    });
  });

  it("recunoaște titlul cu formatare, cu spații și cu alte litere mari", () => {
    const form = `<h2><strong> formularul&nbsp;</strong></h2><p>x</p>`;
    expect(splitWithdrawalForm(form)).toBeNull();
    const decorated = `<h2><strong> FORMULAR&nbsp;de   retragere </strong></h2><p>x</p>`;
    expect(splitWithdrawalForm(decorated)?.form).toBe(decorated);
  });

  it("un titlu aflat într-un citat sau într-o listă nu taie textul în două", () => {
    expect(splitWithdrawalForm(`<blockquote>${heading}<p>x</p></blockquote>`)).toBeNull();
    expect(splitWithdrawalForm(`<ul><li>${heading}</li></ul>`)).toBeNull();
    const nested = `<blockquote><p>a</p></blockquote>${heading}<p>x</p>`;
    expect(splitWithdrawalForm(nested)?.before).toBe("<blockquote><p>a</p></blockquote>");
  });
});
