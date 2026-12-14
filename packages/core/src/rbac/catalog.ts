/**
 * Catalogul permisiunilor (string-uri) și rolurile implicite din `docs/04-backend-admin.md` §6.
 * Seed-ul le scrie în DB; verificarea pe server (`can()` / `withPermission()`) vine în Promptul 3.
 * Un magazin poate adăuga roluri proprii din admin; rolurile de sistem de mai jos nu se șterg.
 */
export const PERMISSIONS = {
  "admin.access": "Intră în zona de administrare (/admin)",
  "orders.read": "Vede comenzile",
  "orders.write": "Modifică comenzile",
  "orders.cancel": "Anulează comenzi",
  "orders.refund":
    "Rambursează din detaliul comenzii; fără payments.refund, doar până la limita din setări (rolul Suport)",
  "orders.fulfill": "Pregătește și expediază comenzi (fulfillment, AWB)",
  "orders.offers":
    "Creează și gestionează ofertele de plată (link de plată pentru client); doar Manager, Admin, Owner",
  "orders.mark_paid":
    "Marchează ca plătite comenzile cu transfer bancar (suma primită și referința din extras)",
  "returns.view": "Vede retururile (cererile clienților, motivele, rapoartele de retur)",
  "returns.manage":
    "Gestionează retururile: aprobă sau respinge, introduce AWB-ul de retur, recepționează, inspectează, repune pe stoc; rambursarea cere și orders.refund",
  "products.read": "Vede produsele",
  "products.write": "Creează și modifică produse (prețuri, stoc, variante, clasă de livrare, TVA)",
  "products.content.write":
    "Editează conținutul produselor (descriere, SEO, media, documente), fără prețuri, stoc sau cost",
  "products.archive":
    "Rezervată, neaplicată: arhivarea, ștergerea, restaurarea și ștergerea definitivă a produselor cer products.write",
  "products.export": "Exportă produsele în CSV sau XLSX (fără prețul de achiziție, pentru nimeni)",
  "products.cost.view": "Vede prețul de achiziție (NIR) al produselor",
  "products.cost.edit": "Modifică prețul de achiziție (NIR) al produselor",
  "products.cost.import":
    "Importă prețurile de achiziție (NIR) din exportul SmartBill «mișcări produse»; cere și products.cost.view (previzualizarea și raportul conțin costuri); doar Owner și Admin",
  "catalog.legacy.edit":
    "Editează identificatorii și adresele din magazinul vechi (legacyId, legacyUrl) ale produselor, categoriilor și brandurilor",
  "inventory.read": "Vede stocul",
  "inventory.write": "Modifică stocul",
  "customers.read": "Vede clienții",
  "customers.read_pii": "Vede datele personale ale clienților",
  "customers.write": "Modifică clienții",
  "customers.groups.manage": "Gestionează grupurile de clienți",
  "discounts.read": "Vede reducerile și cupoanele",
  "discounts.write": "Creează și modifică reduceri și cupoane",
  "reviews.read":
    "Vede recenziile produselor (cele în așteptare, aprobate și respinse) și setările lor",
  "reviews.moderate":
    "Aprobă, respinge (cu motiv din lista fixă), răspunde public și șterge recenziile produselor",
  "marketing.read":
    "Vede abonații la newsletter (lista, starea și contoarele), mementourile de coș abandonat și setările lor",
  "marketing.manage":
    "Dezabonează sau șterge abonați, descarcă lista (CSV) și modifică setările newsletterului și ale coșului abandonat",
  "loyalty.view": "Vede punctele de loialitate ale clienților și raportul «datorie în puncte»",
  "loyalty.adjust": "Ajustează manual punctele unui client (cu motiv obligatoriu)",
  "loyalty.configure": "Modifică setările programului «Puncte de loialitate» (doar Owner și Admin)",
  "vouchers.view": "Vede voucherele cadou și raportul «datorie în vouchere»",
  "vouchers.adjust": "Scade soldul unui voucher cadou (cu motiv obligatoriu)",
  "vouchers.cancel":
    "Anulează un voucher cadou (cu motiv); retragerea în 14 zile cere și payments.refund",
  "vouchers.reveal_code":
    "Vede codul întreg al unui voucher cadou (scris în audit); doar Owner și Admin",
  "vouchers.report.export": "Descarcă raportul «datorie în vouchere»",
  "vouchers.configure":
    "Modifică setările voucherelor cadou și activează vânzarea lor (doar Owner și Admin)",
  "content.read": "Vede conținutul (CMS, blog, SEO)",
  "content.write": "Editează conținutul (CMS, blog, SEO)",
  "contact.read": "Vede mesajele din formularul de contact (date personale)",
  "contact.write": "Marchează, mută la spam și șterge mesajele de contact",
  "legal.read": "Vede paginile legale: versiuni, ciorne și textul acceptat pe comandă",
  "legal.write": "Creează, generează și editează ciornele paginilor legale",
  "legal.publish":
    "Marchează o ciornă «revizuit juridic» și publică paginile legale; doar Owner (publicarea nu se poate anula)",
  "media.read": "Vede biblioteca media și poate alege fișiere în formulare",
  "media.write": "Încarcă fișiere media și le editează (text alternativ, etichete, foldere)",
  "media.delete": "Șterge fișiere media (cele folosite undeva nu se pot șterge)",
  "payments.read": "Vede plățile cu card, rambursările și ce necesită atenție",
  "payments.refund":
    "Rambursează plăți cu card (parțial sau total) și confirmă rambursări făcute manual",
  "payments.configure":
    "Configurează furnizorii de plăți cu card (chei, mod test/live, activare); doar Owner, ca la cheile de integrare",
  "email.read":
    "Vede șabloanele de email, previzualizările și jurnalul de trimiteri (inclusiv emailurile blocate)",
  "email.write":
    "Suprascrie șabloanele de email, trimite emailuri de test și retrimite emailuri din jurnal",
  "email.configure":
    "Configurează serverul SMTP (parola, testul conexiunii); doar Owner, ca la cheile de integrare",
  "invoices.read": "Vede facturile",
  "invoices.write": "Emite și stornează facturi",
  "invoices.configure":
    "Configurează furnizorul de facturare (chei, mod test/live, activare); doar Owner, ca la cheile de integrare",
  "digital.view":
    "Vede conținutul digital al produselor, drepturile de acces ale clienților, jurnalul de accesări și alertele",
  "digital.manage":
    "Editează conținutul digital (module, fișiere, previzualizare), resetează contorul de descărcări, prelungește, revocă sau restabilește accesul",
  "digital.configure":
    "Configurează livrarea conținutului digital (chei Bunny Stream și S3, confirmarea testului cu cont real); doar Owner, ca la cheile de integrare",
  "reports.read": "Vede rapoartele operaționale",
  "reports.financial": "Vede rapoartele financiare",
  "settings.read": "Vede setările",
  "settings.write": "Modifică setările",
  "settings.security.write":
    "Modifică setările de securitate (autentificare, limite de încercări, proxy, importuri, monitorizare); implicit doar Owner",
  "integrations.write": "Modifică integrările și cheile lor",
  "users.manage": "Gestionează utilizatorii și rolurile",
  "audit.read": "Vede jurnalul de audit",
  "system.update": "Actualizează sistemul și rulează mentenanță",
} as const;

export type PermissionKey = keyof typeof PERMISSIONS;
export const PERMISSION_KEYS = Object.keys(PERMISSIONS) as PermissionKey[];

export interface RoleDefinition {
  key: string;
  name: string;
  description: string;
  permissions: readonly PermissionKey[];
}

const ALL = PERMISSION_KEYS;

export const DEFAULT_ROLES: readonly RoleDefinition[] = [
  {
    key: "owner",
    name: "Owner",
    description: "Tot, inclusiv setări de sistem, actualizări și integrări",
    permissions: ALL,
  },
  {
    key: "admin",
    name: "Admin",
    description:
      "Tot, mai puțin actualizări de sistem, setări de securitate, chei de integrare, chei de plăți, serverul SMTP și publicarea paginilor legale",
    permissions: ALL.filter(
      (p) =>
        p !== "legal.publish" &&
        p !== "system.update" &&
        p !== "settings.security.write" &&
        p !== "integrations.write" &&
        p !== "payments.configure" &&
        p !== "invoices.configure" &&
        p !== "digital.configure" &&
        p !== "email.configure",
    ),
  },
  {
    key: "manager",
    name: "Manager",
    description: "Comenzi, produse (inclusiv prețul de achiziție), clienți, reduceri, rapoarte",
    permissions: [
      "admin.access",
      "orders.read",
      "orders.write",
      "orders.cancel",
      "orders.refund",
      "orders.fulfill",
      "orders.mark_paid",
      "orders.offers",
      "returns.view",
      "returns.manage",
      "email.read",
      "payments.read",
      "payments.refund",
      "invoices.read",
      "invoices.write",
      "digital.view",
      "digital.manage",
      "products.read",
      "products.write",
      "products.content.write",
      "products.archive",
      "products.export",
      "products.cost.view",
      "media.read",
      "media.write",
      "inventory.read",
      "inventory.write",
      "customers.read",
      "customers.read_pii",
      "customers.write",
      "discounts.read",
      "discounts.write",
      "reviews.read",
      "reviews.moderate",
      "marketing.read",
      "marketing.manage",
      "loyalty.view",
      "loyalty.adjust",
      "vouchers.view",
      "vouchers.adjust",
      "vouchers.cancel",
      "vouchers.report.export",
      "contact.read",
      "contact.write",
      "reports.read",
    ],
  },
  {
    key: "editor",
    name: "Editor conținut",
    description: "CMS, blog, SEO, media și conținutul produselor (fără prețuri, stoc sau cost)",
    permissions: [
      "admin.access",
      "content.read",
      "content.write",
      "media.read",
      "media.write",
      "media.delete",
      "products.read",
      "products.content.write",
    ],
  },
  {
    key: "support",
    name: "Suport clienți",
    description:
      "Vede comenzi și clienți, poate anula comenzi și rambursa DOAR până la limita de rambursare din setări (payment.supportRefundLimit); peste limită rambursează Manager, Admin sau Owner",
    permissions: [
      "admin.access",
      "orders.read",
      "orders.cancel",
      // rambursare cu LIMITĂ: fără `payments.refund` (care înlătură limita), deci nu poate ocoli limita pe nicio cale
      "orders.refund",
      "returns.view",
      "returns.manage",
      "digital.view",
      "customers.read",
      "customers.read_pii",
      "reviews.read",
      "reviews.moderate",
      "loyalty.view",
      "vouchers.view",
      "contact.read",
      "contact.write",
    ],
  },
  {
    key: "warehouse",
    name: "Depozit",
    description: "Comenzi (doar fulfillment), stoc, AWB — fără prețuri și date financiare",
    permissions: [
      "admin.access",
      "orders.read",
      "orders.fulfill",
      "inventory.read",
      "inventory.write",
      "media.read",
      "products.read",
    ],
  },
  {
    key: "accountant",
    name: "Contabil",
    description: "Rapoarte, facturi, export — doar citire",
    permissions: [
      "admin.access",
      "reports.read",
      "reports.financial",
      "invoices.read",
      "orders.read",
      "payments.read",
      "loyalty.view",
      "vouchers.view",
      "vouchers.report.export",
      "products.cost.view",
    ],
  },
];
