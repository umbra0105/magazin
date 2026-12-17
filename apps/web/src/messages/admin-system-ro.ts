/** Ecranele «Sistem» → «Extensii» și «Sistem» → «Actualizări» (Faza 19). Textele sunt pe înțelesul celui care administrează serverul. */
export const adminSystemRo = {
  extensions: {
    title: "Extensii",
    description:
      "Personalizări de comportament puse pe server de cine administrează serverul. Lista e doar de citit: din browser nu se încarcă și nu se șterge nicio extensie.",
    trust:
      "O extensie rulează cu drepturile procesului aplicației, nu într-un spațiu izolat. Pune pe server doar cod în care ai încredere.",
    mode: {
      label: "Stare",
      none: "Nicio extensie: folderul nu există sau e gol. Magazinul rulează ca în versiunea de bază.",
      safe: "Mod sigur: extensiile sunt oprite, chiar dacă folderul are conținut.",
      active: "Extensiile din folder au fost citite la pornire.",
    },
    folder: { label: "Folder", notSet: "Nesetat (variabila EXTENSIONS_DIR lipsește)" },
    core: {
      label: "Versiunea de bază",
      range: (min: string, max?: string) =>
        max ? `cere de la ${min} până la ${max} (exclusiv)` : `cere de la ${min}`,
    },
    loadedAt: { label: "Citite la" },
    loaded: {
      heading: "Extensii încărcate",
      none: "Nicio extensie încărcată.",
      columns: {
        name: "Extensie",
        version: "Versiune",
        coreRange: "Versiunea de bază cerută",
        hooks: "Puncte de extensie",
      },
      events: "Evenimente",
      filters: "Filtre",
      noHooks: "Fără puncte de extensie",
      status: "Încărcată",
    },
    disabled: {
      heading: "Extensii dezactivate",
      none: "Nicio extensie dezactivată.",
      columns: { name: "Extensie", reason: "Motiv" },
      status: "Dezactivată",
    },
    runtimeOff: "Oprită după erori repetate",
    ui: {
      heading: "Extensii de interfață",
      description:
        "Înlocuirile de componente și blocurile noi se includ la construirea imaginii magazinului (nu se pot adăuga la rulare). Aici vezi doar ce s-a găsit în folder.",
      overrides: "Înlocuiri de componente",
      blocks: "Blocuri noi",
      none: "Nimic găsit.",
    },
    safeMode: {
      heading: "Modul sigur",
      description:
        "Dacă o extensie strică magazinul, pornește modul sigur: la următoarea repornire a aplicației și a worker-ului, nicio extensie nu se mai încarcă. Dacă aplicația nu mai pornește deloc, scoate montarea folderului din fișierul Compose (vezi docs/EXTENSII.md).",
      current: { on: "Modul sigur este pornit.", off: "Modul sigur este oprit." },
      turnOn: "Pornește modul sigur",
      turnOff: "Oprește modul sigur",
      confirmOnTitle: "Pornești modul sigur?",
      confirmOnBody:
        "La următoarea repornire, extensiile nu se mai încarcă. Nu se șterge nimic din folder. Poți opri modul sigur oricând.",
      confirmOffTitle: "Oprești modul sigur?",
      confirmOffBody: "La următoarea repornire, extensiile din folder se încarcă din nou.",
      confirm: "Confirmă",
      cancel: "Anulează",
      close: "Închide",
      saved: "Salvat. Se aplică la următoarea repornire a aplicației și a worker-ului.",
      failed: "Nu am putut salva. Încearcă din nou.",
      forbidden: "Doar Owner-ul sau un rol cu permisiunea de securitate poate schimba modul sigur.",
    },
  },
  updates: {
    title: "Actualizări",
    description:
      "Versiunea instalată, jurnalul de modificări și istoricul actualizărilor. Magazinul nu verifică niciodată online dacă există o versiune nouă: actualizarea se face de pe server, cu scripts/update.sh.",
    version: {
      heading: "Versiunea",
      installed: "Instalată",
      database: "În baza de date",
      available: "Disponibilă",
      noneAvailable:
        "Nicio versiune nouă înregistrată (se înregistrează cu scripts/update.sh --check dintr-o arhivă).",
      availableAt: (date: string) => `înregistrată la ${date}`,
      mismatch:
        "Versiunea din baza de date e mai nouă decât cea din cod. Nu s-a modificat nimic: verifică dacă ai pornit o versiune mai veche peste o bază nouă.",
      unaligned:
        "Versiunea din baza de date încă nu e înregistrată (se înregistrează la următoarea pornire a stivei).",
    },
    changelog: {
      heading: "Jurnal de modificări",
      none: "Jurnalul de modificări nu e disponibil în această instalare.",
      entry: (version: string, date: string) =>
        date ? `Versiunea ${version}, ${date}` : `Versiunea ${version}`,
    },
    history: {
      heading: "Istoricul actualizărilor",
      none: "Nicio actualizare încă.",
      columns: { at: "Data", from: "De la", to: "La", result: "Rezultat", note: "Notă" },
      results: {
        success: "Reușită",
        rolled_back: "Revenit la versiunea veche",
        failed: "Eșuată",
        refused: "Refuzată",
      },
    },
    integrity: {
      heading: "Integritatea fișierelor",
      description:
        "Compară fișierele de cod din imagine cu cele de la construire. E doar un avertisment: nu oprește niciodată magazinul. Un fișier modificat înseamnă că cineva a umblat în cod, în loc să folosească o extensie.",
      /** Etichete SCURTE (pastila nu se rupe pe două rânduri); explicația stă în text normal, dedesubt. */
      status: {
        ok: "Niciun fișier modificat",
        modified: "Avertisment: fișiere modificate",
        manifest_missing: "Fără manifest",
        error: "Verificare imposibilă",
        never: "Neverificat",
      },
      explain: {
        ok: "Fișierele de cod coincid cu cele de la construirea imaginii.",
        modified:
          "Cineva a modificat codul din imagine, în loc să folosească o extensie. Magazinul merge în continuare; vezi fișierele de mai jos.",
        manifest_missing:
          "Imaginile de producție conțin un manifest de integritate; în dezvoltare nu există, deci nu se poate compara nimic (nu e o eroare).",
        error: "Manifestul de integritate nu se poate citi: nu s-a putut compara nimic.",
        never: "Apasă «Verifică acum».",
      },
      checkedAt: (date: string) => `Verificat la ${date}`,
      total: (count: number) => `${count.toLocaleString("ro-RO")} de fișiere în manifest`,
      modified: "Modificate",
      missing: "Lipsă",
      added: "Adăugate",
      truncated: "Lista e trunchiată.",
      check: "Verifică acum",
      checking: "Se verifică…",
      failed: "Nu am putut face verificarea. Încearcă din nou.",
    },
  },
} as const;
