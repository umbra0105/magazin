import type { LegalTemplate } from "./engine";
import { commonNotes } from "./notes";

/** Drepturile persoanei vizate: ciorna. */
export const gdprTemplate: LegalTemplate = {
  version: 1,
  notes: (facts) => [
    ...commonNotes(facts),
    "Lista drepturilor e un text-model general; formulările, termenele și autoritatea le confirmă avocatul.",
    "Descărcarea datelor și ștergerea contului sunt funcții ale aplicației, din contul clientului.",
  ],
  sections: [
    {
      title: "Cine răspunde",
      blocks: [
        {
          p: "Operatorul datelor este {{denumireFirma}}, cu sediul în {{sediu}}. Scrie-ne la {{email}}.",
        },
      ],
    },
    {
      title: "Drepturile tale",
      blocks: [
        {
          list: [
            "să afli ce date avem despre tine și să primești o copie;",
            "să ceri corectarea datelor greșite;",
            "să ceri ștergerea datelor sau restricționarea prelucrării;",
            "să primești datele într-un format care se poate muta;",
            "să te opui unei prelucrări;",
            "să îți retragi acordul, oricând, pentru prelucrările bazate pe acord;",
            "să depui o plângere la autoritatea de supraveghere: [de completat: denumirea și adresa autorității]",
          ],
        },
        { p: "[de completat: condițiile și limitele fiecărui drept, de confirmat cu avocatul]" },
      ],
    },
    {
      title: "Cum le exerciți",
      blocks: [
        {
          p: "Din contul tău poți descărca datele și poți cere ștergerea contului. Ne poți scrie și la {{email}}.",
        },
        { p: "[de completat: termenul de răspuns, de confirmat cu avocatul]" },
      ],
    },
    {
      title: "Ce păstrăm după ștergerea contului",
      blocks: [
        {
          p: "Datele comenzilor se păstrează {{aniComenzi}} după ștergerea contului, pentru obligații fiscale și contabile.",
        },
      ],
    },
    {
      title: "Vezi și",
      blocks: [{ p: "{{pagina:privacy}} și {{pagina:cookies}}." }],
    },
  ],
};
