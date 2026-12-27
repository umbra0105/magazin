import { WITHDRAWAL_FORM_HEADING_RO } from "@ecom/shared/legal-texts-ro";
import type { LegalTemplate } from "./engine";
import { activeNotes, commonNotes } from "./notes";

/** Politica de retur: ciorna, cu formularul-model de retragere la sfârșit (de acolo se imprimă). */
export const returnsTemplate: LegalTemplate = {
  version: 2,
  notes: (facts) => [
    ...commonNotes(facts),
    ...activeNotes(facts),
    "Termenul de retragere e cel din setări; costurile, excepțiile și termenele de rambursare sunt lăsate de completat.",
    "Nu se afirmă că produsele «La comandă» nu se pot returna.",
    `Secțiunea «${WITHDRAWAL_FORM_HEADING_RO}» trebuie să rămână ultima: butonul «Imprimă» pornește de la titlul ei.`,
  ],
  sections: [
    {
      title: "Termenul de retragere",
      blocks: [
        {
          p: "Te poți retrage din contract în {{zileRetragere}} de la primirea produselor sau de la ridicarea lor.",
        },
        { p: "[de completat: condițiile dreptului de retragere, de confirmat cu avocatul]" },
      ],
    },
    {
      title: "Funcția de retragere din contract",
      blocks: [
        {
          p: "Te poți retrage din contract online, fără cont și fără motiv: {{retragere}}. Legătura e pe fiecare pagină a magazinului, pe pagina de urmărire a comenzii și în cont.",
        },
        {
          p: "Completezi numele, numărul comenzii și adresa de email, apoi apeși «Confirmați retragerea». Îți trimitem fără întârzieri nejustificate, pe email, confirmarea de primire, cu conținutul declarației și data și ora trimiterii.",
        },
      ],
    },
    {
      title: "Cum anunți returul",
      blocks: [
        {
          p: "Poți folosi {{retragere}}, poți cere returul din contul tău, din comanda respectivă, ne poți scrie la {{email}} sau poți folosi formularul de mai jos.",
        },
      ],
    },
    {
      title: "Produsele returnate și transportul",
      blocks: [
        {
          p: "[de completat: starea în care trebuie returnate produsele, de confirmat cu avocatul]",
        },
        { p: "[de completat: cine suportă transportul returului]" },
        { p: "[de completat: returul produselor voluminoase sau paletizate]" },
        {
          p: "[de completat: produsele aduse «La comandă» și eventualele excepții, de confirmat cu avocatul]",
        },
      ],
    },
    {
      title: "Rambursarea",
      blocks: [
        {
          p: "[de completat: termenul de rambursare și tratamentul costului livrării, de confirmat cu avocatul]",
        },
      ],
    },
    {
      title: "Conținutul digital",
      blocks: [
        {
          p: "La conținutul digital pentru care ai cerut livrarea imediată, dreptul de retragere se pierde după începerea livrării.",
        },
      ],
    },
    {
      title: "Vouchere cadou",
      when: (f) => f.vouchers !== null,
      blocks: [
        {
          p: "Un voucher cumpărat și nefolosit deloc se poate rambursa în {{zileRetragereVoucher}}; unul folosit, chiar și parțial, nu se mai rambursează.",
        },
        {
          p: "La returul unor produse plătite cu voucher, partea de voucher se întoarce pe același voucher, nu în bani; un voucher expirat nu se mai întoarce.",
        },
      ],
    },
    {
      title: WITHDRAWAL_FORM_HEADING_RO,
      blocks: [
        { p: "Completează și trimite acest formular doar dacă vrei să te retragi din contract." },
        { p: "Către: {{denumireFirma}}, {{sediu}}, email: {{email}}." },
        {
          p: "Vă informez prin prezenta că mă retrag din contractul de vânzare a următoarelor produse: ______________________________",
        },
        { p: "Numărul comenzii: ______________________________" },
        { p: "Comandate la data / primite la data: ______________________________" },
        { p: "Numele consumatorului: ______________________________" },
        { p: "Adresa consumatorului: ______________________________" },
        { p: "Semnătura consumatorului (doar pe hârtie): ______________________________" },
        { p: "Data: ______________________________" },
      ],
    },
  ],
};
