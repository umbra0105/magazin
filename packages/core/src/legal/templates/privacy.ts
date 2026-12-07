import type { LegalTemplate } from "./engine";
import { activeNotes, commonNotes } from "./notes";

/** Politica de confidențialitate: ciorna. Prelucrările și termenele sunt cele ale aplicației și ale setărilor. */
export const privacyTemplate: LegalTemplate = {
  version: 1,
  notes: (facts) => [
    ...commonNotes(facts),
    ...activeNotes(facts),
    "Prelucrările enumerate sunt cele pe care le face aplicația; temeiurile și termenele nelegate de setări sunt lăsate de completat.",
    "Sunt numiți doar furnizorii activi în setări; găzduirea și trimiterea emailurilor rămân de completat.",
  ],
  sections: [
    {
      title: "Operatorul",
      blocks: [
        {
          p: "Datele sunt prelucrate de {{denumireFirma}}, cu codul de identificare fiscală {{cui}} și sediul în {{sediu}}, pentru {{numeMagazin}}.",
        },
        { p: "Pentru întrebări despre datele tale scrie la {{email}}." },
        { p: "[de completat: responsabilul cu protecția datelor, dacă există]" },
      ],
    },
    {
      title: "Ce date prelucrăm și cât le păstrăm",
      blocks: [
        {
          list: [
            "Comenzi: nume, adrese, email, telefon, produsele comandate și plata, pentru executarea comenzii și obligațiile fiscale. După ștergerea unui cont, datele comenzilor se păstrează {{aniComenzi}}.",
            "Cont de client: nume, email, parola (doar o amprentă criptografică), adrese salvate și preferințe, până la ștergerea contului.",
            "Formularul de contact: datele completate și mesajul, pentru a răspunde; se șterg după {{zileContact}}.",
            "Cererea «Anunță-mă când revine»: adresa de email, pentru un singur mesaj; se șterge după trimitere sau după {{zileAnunta}}.",
            "Accesările la produsele digitale: momentul, adresa IP și identificatorul browserului, pentru prevenirea abuzului; adresa IP și identificatorul se șterg după {{zileAccesDigital}}.",
            "Jurnalul acțiunilor din administrare: [de completat: temeiul și termenul de păstrare, de confirmat cu avocatul]",
          ],
        },
      ],
    },
    {
      title: "Temeiul prelucrării",
      blocks: [{ p: "[de completat: temeiul fiecărei prelucrări, de confirmat cu avocatul]" }],
    },
    {
      title: "Cui transmitem date",
      blocks: [
        {
          list: [
            {
              text: "Procesatorul plăților cu cardul: {{procesatorPlati}}.",
              when: (f) => f.cardProvider !== null,
            },
            {
              text: "Firma de curierat, pentru livrare: {{curier}}.",
              when: (f) => f.carrier !== null,
            },
            {
              text: "Furnizorul de facturare, {{facturare}}, pentru emiterea facturilor și transmiterea lor în sistemul e-Factura.",
              when: (f) => f.invoicingProvider !== null,
            },
            {
              text: "Furnizorul de livrare video: {{video}}.",
              when: (f) => f.videoProvider !== null,
            },
            "Furnizorul de găzduire: [de completat: numele și țara]",
            "Furnizorul serviciului de email: [de completat: numele și țara]",
            "Alți destinatari: [de completat: autorități și alți împuterniciți, de confirmat cu avocatul]",
          ],
        },
        {
          p: "[de completat: transferuri în afara Spațiului Economic European, de confirmat cu avocatul]",
        },
      ],
    },
    {
      title: "Drepturile tale",
      blocks: [{ p: "Drepturile și felul în care le exerciți sunt în {{pagina:gdpr}}." }],
    },
    {
      title: "Cookie-uri",
      blocks: [{ p: "Vezi {{pagina:cookies}}." }],
    },
  ],
};
