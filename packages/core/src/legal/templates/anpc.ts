import type { LegalTemplate } from "./engine";
import { commonNotes } from "./notes";

/** ANPC, SAL și SOL: ciorna. Adresele vin din setări; fără o adresă https rămân «de completat». */
export const anpcTemplate: LegalTemplate = {
  version: 1,
  notes: (facts) => [
    ...commonNotes(facts),
    "Adresele ANPC, SAL și SOL sunt cele din formularul «Date ANPC/SAL/SOL»; informația obligatorie o confirmă avocatul.",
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
            "Soluționarea online a litigiilor (SOL): {{adresa:sol}}",
          ],
        },
        {
          p: "[de completat: informația obligatorie despre soluționarea litigiilor, de confirmat cu avocatul]",
        },
      ],
    },
  ],
};
