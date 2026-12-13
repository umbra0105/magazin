import type { LegalTemplate } from "./engine";
import { commonNotes } from "./notes";

/** Politica de cookie-uri: ciorna. Lista cookie-urilor vine din registrul din cod, nu e scrisă de mână. */
export const cookiesTemplate: LegalTemplate = {
  version: 2,
  notes: (facts) => [
    ...commonNotes(facts),
    "Lista cookie-urilor e generată din registrul din cod; un cookie nou apare la următoarea generare.",
    "Memoria locală a browserului nu e cookie; e descrisă separat și lăsată de confirmat.",
  ],
  sections: [
    {
      title: "Ce sunt cookie-urile",
      blocks: [
        { p: "Cookie-urile sunt fișiere mici pe care un site le păstrează în browserul tău." },
        {
          p: "{{numeMagazin}} este un magazin online operat de {{denumireFirma}}; ne poți scrie la {{email}}.",
        },
      ],
    },
    {
      title: "Cookie-urile strict necesare",
      blocks: [
        { p: "Fără ele magazinul nu funcționează, de aceea nu cer acord. Sunt ale magazinului." },
        { cookieList: "necessary" },
      ],
    },
    {
      title: "Date păstrate în browser, în afara cookie-urilor",
      blocks: [
        {
          p: "Formularul de comandă își păstrează o ciornă în memoria locală a browserului, ștearsă după plasarea comenzii.",
        },
        {
          p: "[de completat: mențiunea despre memoria locală a browserului, de confirmat cu avocatul]",
        },
      ],
    },
    {
      title: "Statistici și marketing",
      blocks: [
        {
          p: "Sunt oprite până când le accepți. Un instrument de statistici sau de marketing pornește doar cu acordul tău și se oprește când îl retragi.",
        },
        { p: "Dacă magazinul folosește statistici (Google Analytics), cookie-urile lor sunt:" },
        { cookieList: "analytics" },
        { p: "Alegerea ta se păstrează {{zileConsimtamant}}." },
      ],
    },
    {
      title: "Cum îți schimbi alegerea",
      blocks: [
        {
          p: "Din subsolul magazinului, «Setările cookie-urilor», sau ștergând cookie-urile din browser.",
        },
        { p: "Detalii despre datele personale: {{pagina:privacy}}." },
      ],
    },
  ],
};
