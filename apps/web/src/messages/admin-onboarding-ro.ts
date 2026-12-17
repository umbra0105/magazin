/** Checklistul «Primii pași» din Panou (Faza 18d). Titlurile și explicațiile pașilor; starea vine din `@ecom/core`. */
export const adminOnboardingRo = {
  heading: "Primii pași",
  description:
    "Ce mai are magazinul de configurat înainte de lansare. Lista se actualizează singură și dispare când pașii obligatorii sunt făcuți.",
  progress: (done: number, total: number) =>
    `${done} din ${total} ${total === 1 ? "pas obligatoriu făcut" : "pași obligatorii făcuți"}`,
  status: {
    done: "Făcut",
    todo: "De făcut",
    unknown: "Nu se poate verifica acum",
  },
  optional: "Opțional",
  openScreen: (title: string) => `${title}: deschide ecranul`,
  hide: {
    button: "Ascunde lista",
    hint: "Doar Owner-ul poate ascunde lista.",
    title: "Ascunzi lista «Primii pași»?",
    body: "Lista nu se mai arată în Panou, pentru niciun utilizator. Ecranele pașilor rămân în meniu. Nu se poate reafișa din interfață.",
    confirm: "Ascunde lista",
    cancel: "Anulează",
    close: "Închide",
    failed: "Nu am putut ascunde lista. Încearcă din nou.",
  },
  appKey: {
    button: "Am salvat-o",
    working: "Se salvează…",
    failed: "Nu am putut salva confirmarea. Încearcă din nou.",
    hint: "Doar Owner-ul poate confirma.",
  },
  steps: {
    company: {
      title: "Datele firmei",
      why: "Denumirea, CUI-ul, adresa, emailul și telefonul apar pe facturi, în subsol și în paginile legale.",
    },
    logo: {
      title: "Logo-ul magazinului",
      why: "Apare în antetul magazinului și în emailuri. Până îl încarci, se vede doar numele magazinului.",
    },
    email: {
      title: "Emailul magazinului",
      why: "Fără un server de email configurat și încercat cu un mesaj de test, clienții nu primesc confirmările comenzilor și nici linkurile de resetare a parolei.",
    },
    legal: {
      title: "Paginile legale",
      why: "Termenii și condițiile și Politica de confidențialitate trebuie publicate înainte de lansare. Textele generate sunt doar ciorne: se revizuiesc cu un avocat.",
    },
    products: {
      title: "Produsele magazinului",
      why: "Magazinul are nevoie de cel puțin un produs activ al lui. Produsele demo nu se numără.",
    },
    demo: {
      title: "Șterge datele demo înainte de lansare",
      why: "Categoriile și produsele demo create la instalare nu trebuie să ajungă la clienți.",
    },
    shipping: {
      title: "Livrarea",
      why: "Ai nevoie de cel puțin o metodă de livrare activă, ca să se poată calcula transportul.",
    },
    payments: {
      title: "Plata cu cardul",
      why: "Rambursul și transferul bancar merg fără configurare. Pentru plata cu cardul, activează un furnizor.",
    },
    invoicing: {
      title: "Facturarea",
      why: "Facturile se emit prin integrarea de facturare. Fără ea, comenzile rămân fără factură.",
    },
    security: {
      title: "Adresa vizitatorilor (proxy-uri de încredere)",
      why: "În producție, valoarea 0 înseamnă că limitele de încercări nu pot deosebi vizitatorii. Dacă aplicația stă în spatele unui proxy, valoarea e de obicei 1.",
    },
    appKey: {
      title: "Păstrează APP_KEY într-un manager de parole",
      why: "Cheia din .env criptează credențialele din bază (plăți, curieri, facturare, email). Fără ea devin ilizibile, chiar dacă ai o copie a bazei. Păstreaz-o separat de copiile de siguranță.",
    },
    invite: {
      title: "Alți administratori",
      why: "Invită colegii care vor lucra în administrare, fiecare cu rolul potrivit.",
    },
  },
} as const;
