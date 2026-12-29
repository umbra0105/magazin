import type { FeatureKey, PermissionKey } from "@ecom/core";

/**
 * Registrul navigației de admin. Fiecare secțiune declară permisiunea (și, dacă e opțională,
 * flag-ul) de care depinde: meniul ascunde ce e oprit sau interzis, iar pagina își verifică singură
 * aceleași condiții (meniul nu e o măsură de securitate, doar de ordine).
 *
 * Meniul are 9 intrări (decizia utilizatorului, 2026-12-28): Acasă, Comenzi, Bani, Produse, Clienți, Promovare, Magazinul meu,
 * Rapoarte și Setări. O intrare de meniu pe GRUP, care se deschide și se închide în meniul din stânga și are ecranele grupului ca
 * sub-elemente (`children`), nu ca intrări separate de meniu și nu ca bară de taburi. Logica e generică: orice intrare cu
 * `children` e grup. Un ecran ține de grupul în lista căruia e, nu de începutul adresei: adresele au rămas cele de dinainte.
 */

/** Intrările de pe primul nivel al meniului (au pictogramă). */
export type AdminNavSectionId =
  | "dashboard"
  | "orders"
  | "money"
  | "catalog"
  | "customers"
  | "marketing"
  | "content"
  | "reports"
  | "settings";

/** Capitolele cu titlu din «Setări» (etichetele în `admin.navChapters.<id>`). */
export type AdminNavChapterId = "company" | "sales" | "billing" | "email" | "team" | "care";

/** Sub-elementele grupurilor (fără pictogramă; etichetele vin din traduceri). */
export type AdminNavItemId =
  | "payments"
  | "siteEditor"
  | "media"
  | "audit"
  | "discounts"
  | "reviews"
  | "subscribers"
  | "abandonedCart"
  | "merchantFeed"
  | "analytics"
  | "seoAudit"
  | "allProducts"
  | "categories"
  | "collections"
  | "brands"
  | "attributes"
  | "measureUnits"
  | "partsDiagrams"
  | "inventory"
  | "warehouses"
  | "users"
  | "roles"
  | "demoData"
  | "updates"
  | "queues"
  | "appearance"
  | "maintenance"
  | "features"
  | "securitySettings"
  | "cartSettings"
  | "shippingZones"
  | "paymentSettings"
  | "emailSettings"
  | "loyaltyPoints"
  | "loyaltyDebt"
  | "loyaltySettings"
  | "allOrders"
  | "offers"
  | "emailTemplates"
  | "installRequests"
  | "shipments"
  | "codReconciliation"
  | "palletSettings"
  | "carrierSettings"
  | "invoices"
  | "uninvoiced"
  | "returns"
  | "withdrawals"
  | "companyData"
  | "invoicingSettings"
  | "digitalAccess"
  | "digitalDelivery"
  | "nirImport"
  | "customerList"
  | "customerGroups"
  | "customerSales"
  | "reportsSales"
  | "reportsStock"
  | "reportsReturns"
  | "reportsDiscounts"
  | "reportsVat"
  | "reportsCustomers"
  | "reportsLate"
  | "reportsScheduled"
  | "voucherList"
  | "voucherDebt"
  | "voucherSettings"
  | "contentPages"
  | "contentMenus"
  | "contentBlocks"
  | "contentBanners"
  | "contentBlog"
  | "contentPortfolio"
  | "contentFaq"
  | "contentLegal"
  | "contentContact"
  | "contentPackage";

/** Orice id cu etichetă în `admin.nav.<id>`. */
export type AdminNavIcon = AdminNavSectionId | AdminNavItemId;

/**
 * Un ecran dintr-un grup de meniu, afișat ca sub-element sub grup. Fiecare element are permisiunea (și, dacă e
 * opțional, flag-ul) ecranului: meniul îl ascunde, iar pagina își verifică singură aceleași condiții.
 */
export interface AdminNavItem {
  /** Cheia din traduceri (`admin.nav.<id>`). */
  id: AdminNavIcon;
  href: string;
  permission: PermissionKey;
  feature?: FeatureKey;
  /** Elementul există doar cât există datele lui (Faza 18c: «Date demo»). */
  when?: "demoData";
  /**
   * Parametrii din adresă pe care ecranul îi înțelege la fel ca alte elemente (ex. căutarea după produs). Se păstrează la
   * trecerea între două elemente care îi declară amândouă; orice altceva (filtre, pagina) se resetează.
   */
  keepParams?: readonly string[];
  /** Titlul de capitol sub care stă elementul (doar în «Setări»); capitolul apare cu primul lui element vizibil. */
  chapter?: AdminNavChapterId;
}

export interface AdminNavEntry {
  /** Cheia din traduceri (`admin.nav.<id>`). */
  id: AdminNavSectionId;
  href: string;
  /** Lipsă = vizibil oricui are `admin.access`. */
  permission?: PermissionKey;
  /** Lipsă = funcționalitate de bază. Prezent = apare doar cu flag-ul pornit. */
  feature?: FeatureKey;
  /**
   * Grup care se deschide și se închide: o singură intrare de meniu pentru toate ecranele grupului. Apare dacă
   * utilizatorul poate vedea cel puțin un element; `permission`/`feature` ale intrării nu se folosesc (drepturile sunt
   * ale elementelor). `href` e adresa de rezervă a grupului (paginile fără element propriu, ex. `/admin/setari`); grupul
   * deschis se alege după lista lui de ecrane.
   */
  children?: readonly AdminNavItem[];
}

/** Ecranele grupului «Catalog», în ordinea din meniu. «Produse» ține evidențiate și editorul, produsul nou și importul. */
export const CATALOG_ITEMS: readonly AdminNavItem[] = [
  { id: "allProducts", href: "/admin/produse", permission: "products.read", keepParams: ["q"] },
  { id: "categories", href: "/admin/produse/categorii", permission: "products.read" },
  { id: "collections", href: "/admin/produse/colectii", permission: "products.read" },
  { id: "brands", href: "/admin/produse/branduri", permission: "products.read" },
  { id: "attributes", href: "/admin/produse/atribute", permission: "products.read" },
  { id: "measureUnits", href: "/admin/produse/unitati-de-masura", permission: "products.read" },
  {
    id: "partsDiagrams",
    href: "/admin/produse/fise-explodate",
    permission: "products.read",
    feature: "partsDiagrams",
  },
  { id: "inventory", href: "/admin/produse/stoc", permission: "inventory.read", keepParams: ["q"] },
  // doar cu steagul «Multi-depozit» pornit (oprit: nici elementul, nici ruta, nici acțiunile)
  {
    id: "warehouses",
    href: "/admin/produse/depozite",
    permission: "inventory.read",
    feature: "multiWarehouse",
  },
  // importul prețurilor de achiziție (NIR) din fișier: conține costuri, deci cere `products.cost.import` (și `products.cost.view`)
  { id: "nirImport", href: "/admin/produse/import-nir", permission: "products.cost.import" },
];

/**
 * Ecranele grupului «Comenzi», în ordinea din meniu (pregătesc și trimit). «Comenzi» ține evidențiat și detaliul comenzii;
 * «Cereri de instalare» apare doar cu flag-ul `installationRequests`.
 */
export const ORDERS_ITEMS: readonly AdminNavItem[] = [
  { id: "allOrders", href: "/admin/comenzi", permission: "orders.read" },
  { id: "offers", href: "/admin/comenzi/oferte", permission: "orders.offers" },
  { id: "shipments", href: "/admin/comenzi/expedieri", permission: "orders.fulfill" },
  { id: "returns", href: "/admin/comenzi/retururi", permission: "returns.view" },
  // declarațiile de retragere trimise din vitrină (OUG 34/2014 art. 11^1)
  { id: "withdrawals", href: "/admin/comenzi/retrageri", permission: "returns.view" },
  {
    id: "installRequests",
    href: "/admin/comenzi/cereri-instalare",
    permission: "orders.read",
    feature: "installationRequests",
  },
  // drepturile de acces ale clienților la produsele digitale (Faza 14b), cu căutare după comandă sau email
  { id: "digitalAccess", href: "/admin/comenzi/digital", permission: "digital.view" },
];

/** Ecranele grupului «Bani»: ce s-a încasat și ce s-a facturat. «Plăți» ține evidențiat și detaliul unei plăți. */
export const MONEY_ITEMS: readonly AdminNavItem[] = [
  { id: "payments", href: "/admin/comenzi/plati", permission: "payments.read" },
  { id: "codReconciliation", href: "/admin/comenzi/rambursuri", permission: "orders.read" },
  { id: "invoices", href: "/admin/comenzi/facturi", permission: "invoices.read" },
  { id: "uninvoiced", href: "/admin/comenzi/fara-factura", permission: "invoices.read" },
];

/**
 * Ecranele grupului «Clienți»: cine cumpără și ce îmi scrie. Lista cere `customers.read`; grupurile se văd cu `customers.read` și
 * se modifică doar cu `customers.groups.manage` (verificat pe server la fiecare acțiune). Mesajele de contact sunt date
 * personale și cer `contact.read`, deci un rol de suport poate vedea din grup doar mesajele.
 */
export const CUSTOMERS_ITEMS: readonly AdminNavItem[] = [
  { id: "customerList", href: "/admin/clienti", permission: "customers.read", keepParams: ["q"] },
  { id: "customerGroups", href: "/admin/clienti/grupuri", permission: "customers.read" },
  { id: "contentContact", href: "/admin/continut/mesaje", permission: "contact.read" },
  {
    id: "reviews",
    href: "/admin/marketing/recenzii",
    permission: "reviews.read",
    feature: "reviews",
  },
  // punctele de loialitate (Faza 15b), doar cu flag-ul `loyalty`: clienții cu puncte (fișa, ajustarea)
  {
    id: "loyaltyPoints",
    href: "/admin/clienti/puncte",
    permission: "loyalty.view",
    feature: "loyalty",
  },
  // voucherele cadou (Faza 15c), doar cu flag-ul `vouchers`: lista (fișa, ajustarea, anularea)
  {
    id: "voucherList",
    href: "/admin/clienti/vouchere",
    permission: "vouchers.view",
    feature: "vouchers",
  },
];

/** Ecranele grupului «Promovare»: cupoanele (Faza 17a), abonații și coșul abandonat (Faza 17c), feed-ul Merchant (Faza 17d), fiecare în spatele flag-ului lui. */
export const MARKETING_ITEMS: readonly AdminNavItem[] = [
  { id: "discounts", href: "/admin/marketing/reduceri", permission: "discounts.read" },
  // newsletterul (Faza 17c): abonații, în spatele flag-ului `newsletter`; coșul abandonat, în spatele lui `abandonedCart`
  {
    id: "subscribers",
    href: "/admin/marketing/abonati",
    permission: "marketing.read",
    feature: "newsletter",
  },
  {
    id: "abandonedCart",
    href: "/admin/marketing/cos-abandonat",
    permission: "marketing.read",
    feature: "abandonedCart",
  },
  // feed-ul Google Merchant (Faza 17d), în spatele flag-ului `merchantFeed`
  {
    id: "merchantFeed",
    href: "/admin/marketing/feed-merchant",
    permission: "marketing.read",
    feature: "merchantFeed",
  },
  // Google Analytics 4 (Faza 17d), în spatele flag-ului `analytics`
  {
    id: "analytics",
    href: "/admin/marketing/analytics",
    permission: "marketing.read",
    feature: "analytics",
  },
  // auditul SEO intern (Faza 17d): doar citire, fără flag (nu trimite și nu încarcă nimic)
  { id: "seoAudit", href: "/admin/marketing/audit-seo", permission: "marketing.read" },
];

/** Destinația unui element, cu parametrii păstrați din ecranul curent (vezi `keepParams`). */
export function itemHref(
  item: Pick<AdminNavItem, "href" | "keepParams">,
  current: Pick<AdminNavItem, "keepParams"> | undefined,
  params: { get(name: string): string | null },
): string {
  const kept = new URLSearchParams();
  for (const name of item.keepParams ?? []) {
    if (!current?.keepParams?.includes(name)) continue;
    const value = params.get(name);
    if (value) kept.set(name, value);
  }
  const query = kept.toString();
  return query ? `${item.href}?${query}` : item.href;
}

/**
 * Ecranele grupului «Setări» (se configurează rar), pe capitole cu titlu, în ordinea din meniu. Cheile curierilor, ale
 * facturării, ale plăților și ale emailului cer permisiunile lor (implicit doar Owner); «Actualizări» cere
 * `settings.security.write`, iar «Cozi de lucru» `system.update`.
 */
export const SETTINGS_ITEMS: readonly AdminNavItem[] = [
  // datele firmei (facturare, subsol, JSON-LD, ridicare): citire cu `settings.read`, salvare cu `settings.write`
  {
    id: "companyData",
    href: "/admin/setari/firma",
    permission: "settings.read",
    chapter: "company",
  },
  // funcțiile opționale: pornire și oprire, cu dreptul de a schimba setările
  {
    id: "features",
    href: "/admin/setari/functii",
    permission: "settings.write",
    chapter: "company",
  },
  // datele demo ale instalării: cât există, cu dreptul de a modifica produse
  {
    id: "demoData",
    href: "/admin/setari/date-demo",
    permission: "products.write",
    when: "demoData",
    chapter: "company",
  },
  { id: "cartSettings", href: "/admin/setari/cos", permission: "settings.read", chapter: "sales" },
  {
    id: "shippingZones",
    href: "/admin/setari/livrare",
    permission: "settings.read",
    chapter: "sales",
  },
  {
    id: "palletSettings",
    href: "/admin/setari/paleti",
    permission: "settings.read",
    chapter: "sales",
  },
  // cheile curierilor (criptate): doar cu `integrations.write` (Owner), ca la plăți
  {
    id: "carrierSettings",
    href: "/admin/setari/curieri",
    permission: "integrations.write",
    chapter: "sales",
  },
  // livrarea conținutului digital: setările cu `settings.read`/`settings.write`, cheile (Bunny, S3) doar cu `digital.configure` (Owner)
  {
    id: "digitalDelivery",
    href: "/admin/setari/livrare-digitala",
    permission: "settings.read",
    chapter: "sales",
  },
  // cheile furnizorilor de plată: doar cu `payments.configure` (Owner), ca la integrări
  {
    id: "paymentSettings",
    href: "/admin/setari/plati",
    permission: "payments.configure",
    chapter: "billing",
  },
  // cheile furnizorului de facturare (criptate): doar cu `invoices.configure` (Owner), ca la integrări
  {
    id: "invoicingSettings",
    href: "/admin/setari/facturare",
    permission: "invoices.configure",
    chapter: "billing",
  },
  // programul «Puncte de loialitate» (Faza 15b): reguli de bani și tratamentul TVA, doar cu `loyalty.configure`
  {
    id: "loyaltySettings",
    href: "/admin/setari/puncte",
    permission: "loyalty.configure",
    feature: "loyalty",
    chapter: "billing",
  },
  // voucherele cadou (Faza 15c): setările și activarea vânzării, doar cu `vouchers.configure`
  {
    id: "voucherSettings",
    href: "/admin/setari/vouchere",
    permission: "vouchers.configure",
    feature: "vouchers",
    chapter: "billing",
  },
  // serverul SMTP (parola criptată): doar cu `email.configure` (Owner), ca la integrări
  {
    id: "emailSettings",
    href: "/admin/setari/email",
    permission: "email.configure",
    chapter: "email",
  },
  // șabloanele au și jurnalul de trimiteri
  {
    id: "emailTemplates",
    href: "/admin/comenzi/sabloane-email",
    permission: "email.read",
    chapter: "email",
  },
  // conturile cu acces la administrare și rolurile lor (mini-faza utilizatori-roluri)
  { id: "users", href: "/admin/setari/utilizatori", permission: "users.manage", chapter: "team" },
  { id: "roles", href: "/admin/setari/roluri", permission: "users.manage", chapter: "team" },
  // autentificare, limite, proxy și importuri: doar cu `settings.security.write` (implicit Owner)
  {
    id: "securitySettings",
    href: "/admin/setari/securitate",
    permission: "settings.security.write",
    chapter: "team",
  },
  { id: "audit", href: "/admin/jurnal", permission: "audit.read", chapter: "team" },
  {
    id: "maintenance",
    href: "/admin/setari/mentenanta",
    permission: "settings.read",
    chapter: "care",
  },
  {
    id: "updates",
    href: "/admin/sistem/actualizari",
    permission: "settings.security.write",
    chapter: "care",
  },
  { id: "queues", href: "/admin/sistem/cozi", permission: "system.update", chapter: "care" },
];

/**
 * Ecranele grupului «Magazinul meu» (cum arată site-ul): aspectul și tema, paginile din blocuri, meniurile, bannerele, blogul,
 * lucrările, întrebările frecvente, paginile legale și biblioteca de imagini și fișiere. Conținutul se vede cu `content.read`
 * (scrierile cer `content.write`); «Blog», «Lucrări» și «Întrebări frecvente» apar doar cu flag-ul lor.
 */
export const CONTENT_ITEMS: readonly AdminNavItem[] = [
  { id: "siteEditor", href: "/admin/editor", permission: "content.read" },
  { id: "appearance", href: "/admin/setari/aspect", permission: "settings.read" },
  // pachetul de conținut: aceleași drepturi ca ruta de încărcare (pagina le verifică pe toate)
  { id: "contentPackage", href: "/admin/continut/incarcare", permission: "settings.write" },
  { id: "contentPages", href: "/admin/continut/pagini", permission: "content.read" },
  { id: "contentMenus", href: "/admin/continut/meniuri", permission: "content.read" },
  { id: "contentBlocks", href: "/admin/continut/blocuri", permission: "content.read" },
  { id: "contentBanners", href: "/admin/continut/bannere", permission: "content.read" },
  { id: "contentBlog", href: "/admin/continut/blog", permission: "content.read", feature: "blog" },
  {
    id: "contentPortfolio",
    href: "/admin/continut/lucrari",
    permission: "content.read",
    feature: "portfolio",
  },
  {
    id: "contentFaq",
    href: "/admin/continut/intrebari-frecvente",
    permission: "content.read",
    feature: "faq",
  },
  // paginile legale au permisiunile lor: citirea și ciornele Owner și Admin, publicarea doar Owner
  { id: "contentLegal", href: "/admin/continut/pagini-legale", permission: "legal.read" },
  { id: "media", href: "/admin/media", permission: "media.read" },
];

/**
 * Ecranele grupului «Rapoarte» (Faza 20a), în ordinea din meniu. Rapoartele cer `reports.read`; «TVA de raportat» cere `reports.financial`
 * (sume în bani); configurarea rapoartelor programate pe email cere `settings.write`. Nicio permisiune nouă.
 */
export const REPORTS_ITEMS: readonly AdminNavItem[] = [
  { id: "reportsSales", href: "/admin/rapoarte/vanzari", permission: "reports.read" },
  // vânzările per grup și avantajul acordat (fără costuri)
  { id: "customerSales", href: "/admin/clienti/vanzari", permission: "reports.read" },
  { id: "reportsStock", href: "/admin/rapoarte/stoc", permission: "reports.read" },
  { id: "reportsReturns", href: "/admin/rapoarte/retururi", permission: "reports.read" },
  { id: "reportsDiscounts", href: "/admin/rapoarte/reduceri", permission: "reports.read" },
  { id: "reportsVat", href: "/admin/rapoarte/tva", permission: "reports.financial" },
  { id: "reportsCustomers", href: "/admin/rapoarte/clienti", permission: "reports.read" },
  { id: "reportsLate", href: "/admin/rapoarte/colete-intarziate", permission: "reports.read" },
  {
    id: "loyaltyDebt",
    href: "/admin/clienti/puncte/datorie",
    permission: "loyalty.view",
    feature: "loyalty",
  },
  {
    id: "voucherDebt",
    href: "/admin/clienti/vouchere/datorie",
    permission: "vouchers.view",
    feature: "vouchers",
  },
  { id: "reportsScheduled", href: "/admin/rapoarte/programate", permission: "settings.write" },
];

export const ADMIN_NAV: readonly AdminNavEntry[] = [
  { id: "dashboard", href: "/admin" },
  { id: "orders", href: "/admin/comenzi", children: ORDERS_ITEMS },
  { id: "money", href: "/admin/comenzi/plati", children: MONEY_ITEMS },
  { id: "catalog", href: "/admin/produse", children: CATALOG_ITEMS },
  { id: "customers", href: "/admin/clienti", children: CUSTOMERS_ITEMS },
  { id: "marketing", href: "/admin/marketing", children: MARKETING_ITEMS },
  { id: "content", href: "/admin/continut", children: CONTENT_ITEMS },
  { id: "reports", href: "/admin/rapoarte", children: REPORTS_ITEMS },
  { id: "settings", href: "/admin/setari", children: SETTINGS_ITEMS },
];

export interface NavVisibility {
  can: (permission: PermissionKey) => boolean;
  isEnabled: (feature: FeatureKey) => boolean;
  /** Există datele de care depinde elementul? Fără funcție, elementele cu `when` nu apar. */
  has?: (data: NonNullable<AdminNavItem["when"]>) => boolean;
}

/**
 * Intrarea vizibilă: la grupuri, `href` e primul element permis (destinația „implicită” a grupului) și `children` doar
 * elementele permise; `basePath` e adresa intrării din registru.
 */
export interface VisibleNavEntry extends AdminNavEntry {
  basePath: string;
}

/** Elementele pe care utilizatorul le poate vedea: permisiunea există ȘI flag-ul (dacă are) e pornit. */
export function visibleItems(
  items: readonly AdminNavItem[],
  visibility: NavVisibility,
): AdminNavItem[] {
  return items.filter(
    (item) =>
      visibility.can(item.permission) &&
      (!item.feature || visibility.isEnabled(item.feature)) &&
      (!item.when || visibility.has?.(item.when) === true),
  );
}

/**
 * Intrările pe care utilizatorul le poate vedea: permisiunea există ȘI flag-ul (dacă are) e pornit. Un grup apare doar
 * dacă are cel puțin un element vizibil, și atunci le păstrează doar pe acelea.
 */
export function visibleNav(
  entries: readonly AdminNavEntry[],
  visibility: NavVisibility,
): VisibleNavEntry[] {
  const result: VisibleNavEntry[] = [];
  for (const entry of entries) {
    if (entry.children) {
      const children = visibleItems(entry.children, visibility);
      const first = children[0];
      if (first) result.push({ ...entry, href: first.href, basePath: entry.href, children });
      continue;
    }
    if (
      (!entry.permission || visibility.can(entry.permission)) &&
      (!entry.feature || visibility.isEnabled(entry.feature))
    ) {
      result.push({ ...entry, basePath: entry.href });
    }
  }
  return result;
}

const matchesPath = (pathname: string, href: string): boolean =>
  pathname === href || pathname.startsWith(`${href}/`);

/**
 * Elementul evidențiat pentru o cale: cel cu prefixul cel mai lung, deci editorul de produs, produsul nou și importul
 * (care nu au element propriu) țin evidențiat «Produse», al cărui prefix e adresa grupului. `undefined` în afara grupului.
 */
export function activeItemId(
  pathname: string,
  items: readonly Pick<AdminNavItem, "id" | "href">[],
): AdminNavIcon | undefined {
  return items
    .filter((item) => matchesPath(pathname, item.href))
    .sort((a, b) => b.href.length - a.href.length)[0]?.id;
}

/** Cât trebuie pentru potrivirea unei căi: și registrul, și intrările vizibile trimise meniului din browser. */
export interface NavPathEntry {
  id: AdminNavSectionId;
  href: string;
  children?: readonly { id: AdminNavIcon; href: string }[];
}

/**
 * Intrarea de meniu pentru o cale (`/admin/comenzi/123` → comenzi): grupul în lista căruia e elementul cu prefixul cel mai
 * lung; pentru adresele fără element (ex. `/admin/setari`), intrarea cu adresa cea mai lungă care se potrivește.
 */
export function navEntryForPath<E extends NavPathEntry = AdminNavEntry>(
  pathname: string,
  entries: readonly E[] = ADMIN_NAV as readonly NavPathEntry[] as readonly E[],
): E | undefined {
  const itemId = activeItemId(
    pathname,
    entries.flatMap((entry) => entry.children ?? []),
  );
  if (itemId) return entries.find((entry) => entry.children?.some((item) => item.id === itemId));
  return entries
    .filter((entry) => matchesPath(pathname, entry.href))
    .sort((a, b) => b.href.length - a.href.length)[0];
}

/** Grupul se deschide singur pe paginile ecranelor lui. */
export function pathInGroup(
  pathname: string,
  groupId: AdminNavSectionId,
  entries: readonly NavPathEntry[] = ADMIN_NAV,
): boolean {
  return navEntryForPath(pathname, entries)?.id === groupId;
}

export interface Crumb {
  label: string;
  /** `null` pentru ultima migă (pagina curentă, fără link). */
  href: string | null;
}

/** Pagini de admin care nu au intrare de meniu; numele lor vine din `segmentLabel`. */
const OFF_MENU_PAGES: ReadonlySet<string> = new Set(["/admin/contul-meu"]);

/**
 * Firimiturile pentru o cale de admin: Panou › secțiune › [element] › segmente. Etichetele secțiunilor vin din
 * traduceri (`labelFor`), segmentele necunoscute (ex. un id) se afișează decodate. La grupuri, `segmentLabel` primește
 * id-ul elementului (ex. `inventory`, `allProducts`) ca secțiune când calea e sub un element.
 */
export function breadcrumbsFor(
  pathname: string,
  labelFor: (id: AdminNavIcon) => string,
  homeLabel: string,
  entries: readonly AdminNavEntry[] = ADMIN_NAV,
  /** Eticheta unui segment după secțiune (ex. „nou”, un id); `null` = afișat decodat. */
  segmentLabel?: (
    sectionId: AdminNavIcon | null,
    raw: string,
    previous: string | null,
    /** Adresa completă până la acest segment (cheia etichetelor înregistrate de pagini). */
    href: string,
  ) => string | null,
  /**
   * Eticheta fixă pentru o cale care nu aparține niciunei secțiuni (pagina 404 din admin): o singură migă după Panou, în loc de
   * slug-ul brut al adresei. Fără ea, segmentele necunoscute se afișează decodate.
   */
  unknownLabel?: string,
  /** Destinația migii de grup (primul ecran permis); fără ea, adresa de rezervă a grupului. */
  sectionHref?: (id: AdminNavSectionId) => string | undefined,
): Crumb[] {
  const path = pathname.split(/[?#]/)[0] ?? "";
  const segments = path.split("/").filter(Boolean);
  if (segments[0] !== "admin") return [];
  const crumbs: Crumb[] = [{ label: homeLabel, href: "/admin" }];
  const section = navEntryForPath(path, entries);
  // «Panou» (/admin) potrivește orice cale de sub el: dacă nu e chiar /admin, adresa nu aparține niciunei secțiuni
  const outsideMenu = !section || section.href === "/admin";
  if (outsideMenu && unknownLabel && segments.length > 1 && !OFF_MENU_PAGES.has(path)) {
    return [crumbs[0] as Crumb, { label: unknownLabel, href: null }];
  }
  let sectionId: AdminNavIcon | null = section?.id ?? null;
  let consumed = 1;
  if (section && section.href !== "/admin") {
    crumbs.push({ label: labelFor(section.id), href: sectionHref?.(section.id) ?? section.href });
    consumed = section.href.split("/").filter(Boolean).length;
    // elementul grupului (Produse › Stoc); pe adresa lui `/admin/produse` sau sub una fără element propriu e «Toate produsele»
    const item = section.children
      ?.filter((candidate) => matchesPath(path, candidate.href))
      .sort((a, b) => b.href.length - a.href.length)[0];
    if (item) {
      // ecran cu numele grupului (Comenzi › Comenzi): o singură migă, cu adresa ecranului
      if (labelFor(item.id) === labelFor(section.id)) crumbs.pop();
      crumbs.push({ label: labelFor(item.id), href: item.href });
      consumed = item.href.split("/").filter(Boolean).length;
      sectionId = item.id;
    }
  }
  let href = `/${segments.slice(0, consumed).join("/")}`;
  const rest = segments.slice(consumed);
  for (const [index, raw] of rest.entries()) {
    href += `/${raw}`;
    let label = raw;
    try {
      label = decodeURIComponent(raw);
    } catch {
      // segment cu % invalid: îl afișăm cum e
    }
    crumbs.push({
      label: segmentLabel?.(sectionId, raw, rest[index - 1] ?? null, href) ?? label,
      href,
    });
  }
  const last = crumbs[crumbs.length - 1];
  if (last) last.href = null;
  return crumbs;
}
