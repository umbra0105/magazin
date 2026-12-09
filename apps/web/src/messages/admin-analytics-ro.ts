/**
 * Textele ecranului «Marketing» → «Analytics» (Faza 17d, docs/17 §13e). ID-ul de măsurare nu e scris în text: vine din setări.
 */
export const adminAnalyticsRo = {
  crumb: "Analytics",
  title: "Analytics",
  description:
    "Google Analytics 4. Măsurarea pornește doar după ce vizitatorul acceptă cookie-urile de statistici și nu se încarcă niciodată în administrare.",
  readOnly:
    "Poți doar să vezi starea. Pentru modificări e nevoie de dreptul de a administra marketingul.",
  section: "Google Analytics 4",
  field: "ID de măsurare",
  placeholder: "G-XXXXXXXXXX",
  help: "Îl găsești în Google Analytics, la «Administrare» → «Fluxuri de date». Lasă gol ca să nu se încarce nimic.",
  note: "Înainte de acord nu se încarcă niciun script Google, nu se pune niciun cookie și nu pleacă nicio cerere. Evenimentele (vizualizare produs, coș, început de comandă, comandă plasată) nu conțin email, nume, telefon, adrese sau coduri de reducere. Comenzile cu preț de grup nu se trimit.",
  state: {
    label: "Stare",
    loads: "Pornit: se încarcă după acordul vizitatorului.",
    noId: "Fără ID: nu se încarcă nimic.",
    off: "Funcția «Analytics» e oprită: nu se încarcă nimic.",
  },
  save: "Salvează",
  saving: "Se salvează…",
  unsaved: "Modificări nesalvate",
  saved: "Setarea a fost salvată.",
  error: "Nu am putut salva setarea. Încearcă din nou.",
  invalid: "ID-ul trebuie să aibă forma G-XXXXXXXXXX (litere mari și cifre).",
  fixErrors: "Corectează câmpul marcat.",
} as const;
