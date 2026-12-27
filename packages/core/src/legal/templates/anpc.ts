import type { LegalTemplate } from "./engine";
import { commonNotes } from "./notes";

/** ANPC și SAL: ciorna (platforma europeană SOL s-a închis la 20 iulie 2025). Adresele vin din setări; fără o adresă https rămân «de completat». */
export const anpcTemplate: LegalTemplate = {
  version: 2,
  notes: (facts) => [
    ...commonNotes(facts),
    "Adresele ANPC și SAL sunt cele din «Setări» → «Firmă»; informația obligatorie o confirmă avocatul.",
  ],
  sections: [
    {
      title: "Reclamații la noi",
      blocks: [
        { p: "Scrie-ne la {{email}} sau sună la {{telefon}}. {{denumireFirma}}, {{sediu}}." },
      ],
    },
    {
      title: "Protecția consumatorilor",
      blocks: [
        {
          list: [
            "ANPC: {{adresa:anpc}}",
            "Soluționarea alternativă a litigiilor (SAL): {{adresa:sal}}",
          ],
        },
        {
          p: "[de completat: informația obligatorie despre soluționarea litigiilor, de confirmat cu avocatul]",
        },
      ],
    },
  ],
};
