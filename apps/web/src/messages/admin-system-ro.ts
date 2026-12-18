/** Ecranul «Sistem» → «Actualizări» (Faza 19). Textele sunt pe înțelesul celui care administrează serverul. */
export const adminSystemRo = {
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
        "Compară fișierele de cod din imagine cu cele de la construire. E doar un avertisment: nu oprește niciodată magazinul. Un fișier modificat înseamnă că cineva a umblat în cod, în loc să folosească setările, tema sau blocurile CMS.",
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
          "Cineva a modificat codul din imagine, în loc să folosească setările, tema sau blocurile CMS. Magazinul merge în continuare; vezi fișierele de mai jos.",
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
