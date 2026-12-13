/**
 * Textele ecranului «Marketing» → «Audit SEO» (Faza 17d, docs/17 §13f). Raportul se calculează din datele magazinului, fără
 * cereri în afară și fără să modifice ceva; nicio valoare de business nu e scrisă în text.
 */
export const adminSeoAuditRo = {
  crumb: "Audit SEO",
  title: "Audit SEO",
  description:
    "Probleme găsite în datele magazinului care pot strica indexarea. Se calculează la fiecare deschidere, din baza de date; nu se face nicio cerere în afară și nu se modifică nimic.",
  countsLabel: "Probleme pe tip",
  recalc: "Recalculează",
  generatedAt: (when: string) => `Calculat: ${when}`,
  limited:
    "Limita de timp sau de rânduri a fost atinsă: cifrele de mai jos sunt cel puțin cele afișate, iar unele verificări pot lipsi.",
  skipped: (types: string) => `Verificări sărite din lipsă de timp: ${types}.`,
  filter: "Tip de problemă",
  all: "Toate tipurile",
  apply: "Filtrează",
  reset: "Șterge filtrul",
  listLabel: "Problemele găsite",
  columns: { issue: "Problemă", entity: "Entitate", detail: "Detalii" },
  open: "Deschide în editor",
  empty: {
    title: "Nicio problemă găsită",
    description: "Datele magazinului nu au probleme de acest tip.",
  },
  filtered: "Nicio problemă de acest tip.",
  types: {
    no_seo_title: "Fără titlu SEO",
    no_seo_description: "Fără descriere SEO",
    duplicate_seo_title: "Titlu SEO duplicat",
    duplicate_seo_description: "Descriere SEO duplicată",
    image_no_alt: "Imagine fără text alternativ",
    no_description: "Fără descriere",
    short_description: "Descriere foarte scurtă",
    category_no_text: "Categorie fără text",
    noindex_page: "Pagină marcată noindex",
    broken_link: "Link intern rupt",
    long_url: "Adresă lungă",
  } as Readonly<Record<string, string>>,
  kinds: {
    product: "Produs",
    category: "Categorie",
    page: "Pagină",
    post: "Articol",
    banner: "Banner",
    faq: "Întrebare frecventă",
    menuItem: "Element de meniu",
  } as Readonly<Record<string, string>>,
  pagination: {
    label: "Paginile listei",
    previous: "Înapoi",
    next: "Înainte",
    of: (page: number, pages: number) => `Pagina ${page} din ${pages}`,
  },
} as const;
