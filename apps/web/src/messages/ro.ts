/**
 * Fișierul de traduceri (română). Toate textele vizibile ale paginilor de autentificare stau aici,
 * nu în componente: traducerea în altă limbă (ex. engleză, la cerere) înseamnă un fișier nou cu
 * aceeași formă. Funcțiile primesc valorile dinamice (minute, lungimi), ca acordul să fie corect.
 */
import { cmsMenuLabelsRo } from "@ecom/shared/cms-texts-ro";
import { pluralRo } from "@ecom/shared/plural";
import { adminEmailRo, adminOrdersRo } from "./admin-orders-ro";
import { accountRo } from "./account-ro";
import { digitalAdminRo } from "./digital-admin-ro";
import { digitalRo } from "./digital-ro";
import { adminInvoicingRo } from "./admin-invoicing-ro";
import { adminReturnsRo } from "./admin-returns-ro";
import { adminLoyaltyRo } from "./admin-loyalty-ro";
import { adminAuditRo } from "./admin-audit-ro";
import { adminQueuesRo } from "./admin-queues-ro";
import { adminSecurityRo } from "./admin-security-ro";
import { twoFactorAccountRo, twoFactorLoginRo } from "./two-factor-ro";
import { adminOnboardingRo } from "./admin-onboarding-ro";
import { adminSystemRo } from "./admin-system-ro";
import { installRo } from "./install-ro";
import { adminShippingRo } from "./admin-shipping-ro";
import { adminReportsRo } from "./admin-reports-ro";
import { adminVouchersRo } from "./admin-vouchers-ro";
import { adminBannersRo } from "./admin-banners-ro";
import { adminDiscountsRo } from "./admin-discounts-ro";
import { adminReviewsRo } from "./admin-reviews-ro";
import { adminAnalyticsRo } from "./admin-analytics-ro";
import { adminFeedRo } from "./admin-feed-ro";
import { adminSeoAuditRo } from "./admin-seo-audit-ro";
import { adminMarketingRo } from "./admin-marketing-ro";
import { reviewsRo } from "./reviews-ro";
import { newsletterRo } from "./newsletter-ro";
import { adminBlogRo } from "./admin-blog-ro";
import { adminContactRo } from "./admin-contact-ro";
import { adminFaqRo } from "./admin-faq-ro";
import { adminLegalRo } from "./admin-legal-ro";
import { adminCollectionsRo } from "./admin-collections-ro";
import { adminContentRo } from "./admin-content-ro";
import { adminInviteRo, adminRolesRo, adminStaffRo } from "./admin-staff-ro";

/** Acord cu numărul în română (1 = singular, 0 și 2–19 = plural, 20+ cu «de»); funcția comună și testată din `@ecom/shared`. */
const countOf = pluralRo;
const produse = (n: number): string => countOf(n, "produs", "produse", "de produse");
const randuri = (n: number): string => countOf(n, "rând", "rânduri", "de rânduri");
const variante = (n: number): string => countOf(n, "variantă", "variante", "de variante");
const imagini = (n: number): string => countOf(n, "imagine", "imagini", "de imagini");
const fisiere = (n: number): string => countOf(n, "fișier", "fișiere", "de fișiere");
const hotspoturi = (n: number): string => countOf(n, "hotspot", "hotspot-uri", "de hotspot-uri");

export const ro = {
  install: installRo,
  /** Recenziile de produs (Faza 17b): vitrina, contul și formularul; textele stau în `reviews-ro.ts`. */
  reviews: reviewsRo,
  newsletter: newsletterRo,
  /** Contul clientului și retururile (Faza 14): textele stau în `account-ro.ts`. */
  account: accountRo,
  /** Produsele digitale (Faza 14b): pagina produsului, biblioteca clientului, erorile accesului; textele stau în `digital-ro.ts`. */
  digital: digitalRo,
  /** Produsele digitale în administrare (Faza 14b): tabul produsului, panoul din comandă, lista de acces și livrarea. */
  digitalAdmin: digitalAdminRo,
  /** Stări comune ale paginilor: negăsit (404), eroare neprevăzută și încărcare (docs/17, Lotul 4). */
  states: {
    notFound: {
      title: "Pagina nu a fost găsită",
      /** Ultima migă din admin pe o adresă care nu aparține niciunei secțiuni (în loc de slug-ul brut). */
      crumb: "Pagină negăsită",
      description: "Adresa nu există sau pagina a fost mutată.",
      home: "Înapoi la prima pagină",
      admin: "Înapoi la panou",
    },
    error: {
      title: "Ceva nu a mers bine",
      description:
        "Pagina nu a putut fi încărcată. Încearcă din nou; dacă problema continuă, spune-i administratorului codul de mai jos.",
      retry: "Reîncearcă",
      reference: (digest: string) => `Cod de referință: ${digest}`,
    },
    loading: "Se încarcă…",
  },
  auth: {
    twoFactor: twoFactorLoginRo,
    common: {
      email: "Email",
      password: "Parolă",
      name: "Nume",
      showPassword: "Arată parola",
      hidePassword: "Ascunde parola",
      submitting: "Se trimite…",
      backToLogin: "Înapoi la autentificare",
      errorTitle: "Nu am putut continua",
      required: "Câmpul este obligatoriu.",
      invalidEmail: "Introdu o adresă de email validă.",
      passwordMin: (min: number) => `Parola trebuie să aibă cel puțin ${min} de caractere.`,
      passwordMax: (max: number) => `Parola poate avea cel mult ${max} de caractere.`,
      genericError: "A apărut o eroare. Încearcă din nou.",
      networkError: "Nu ne-am putut conecta. Verifică conexiunea și încearcă din nou.",
      rateLimited: (retryAfterSeconds: number | null) => {
        if (retryAfterSeconds === null || retryAfterSeconds <= 0) {
          return "Prea multe încercări. Încearcă din nou mai târziu.";
        }
        const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
        return `Prea multe încercări. Poți încerca din nou peste ${minutes} ${
          minutes === 1 ? "minut" : "minute"
        }.`;
      },
    },
    login: {
      metaTitle: "Autentificare",
      title: "Autentificare",
      description: "Intră în contul tău.",
      submit: "Intră în cont",
      forgot: "Ai uitat parola?",
      noAccount: "Nu ai cont?",
      register: "Creează un cont",
      // Același mesaj pentru email inexistent, parolă greșită și cont blocat (fără enumerare).
      invalidCredentials: "Email sau parolă incorecte.",
      emailNotVerified:
        "Emailul nu este verificat. Deschide linkul din mesajul de confirmare sau cere unul nou.",
      resend: "Trimite din nou emailul de verificare",
      resent: "Dacă adresa există și nu e verificată, am trimis un nou mesaj de confirmare.",
    },
    register: {
      metaTitle: "Creare cont",
      title: "Creează un cont",
      description: "Câteva date și ești gata.",
      submit: "Creează contul",
      haveAccount: "Ai deja cont?",
      login: "Autentifică-te",
      emailTaken: "Există deja un cont cu această adresă de email.",
      passwordHint: (min: number) => `Minim ${min} de caractere.`,
      checkEmailTitle: "Verifică-ți emailul",
      checkEmail:
        "Ți-am trimis un mesaj de confirmare. Deschide linkul din el ca să-ți activezi contul.",
    },
    forgot: {
      metaTitle: "Recuperare parolă",
      title: "Ai uitat parola?",
      description: "Introdu emailul și îți trimitem instrucțiunile de resetare.",
      submit: "Trimite instrucțiunile",
      // Același mesaj indiferent dacă există sau nu un cont cu acest email.
      sent: "Dacă există un cont cu această adresă de email, am trimis instrucțiunile de resetare.",
    },
    reset: {
      metaTitle: "Resetare parolă",
      title: "Alege o parolă nouă",
      description: "După schimbare, vei fi deconectat de pe toate dispozitivele.",
      newPassword: "Parolă nouă",
      submit: "Schimbă parola",
      invalidToken:
        "Linkul de resetare a expirat sau a fost deja folosit. Cere un link nou de la pagina de recuperare.",
      loading: "Se verifică linkul…",
      requestNew: "Cere un link nou",
      done: "Parola a fost schimbată. Te poți autentifica cu parola nouă.",
      missingToken: "Linkul de resetare este incomplet. Cere un link nou.",
    },
    verify: {
      metaTitle: "Verificare email",
      successTitle: "Email verificat",
      success: "Adresa ta de email a fost confirmată. Te poți autentifica.",
      errorTitle: "Link invalid sau expirat",
      error: "Linkul de verificare a expirat sau a fost deja folosit. Cere un mesaj nou.",
      incomplete: "Linkul de verificare este incomplet. Cere un mesaj nou.",
      confirmTitle: "Confirmă adresa de email",
      confirmDescription: "Apasă butonul ca să-ți activezi contul.",
      confirm: "Confirmă adresa de email",
      confirming: "Se confirmă…",
      loading: "Se verifică linkul…",
      resendDescription: "Introdu emailul și îți trimitem un nou mesaj de confirmare.",
      resend: "Trimite mesajul de verificare",
      sent: "Dacă adresa există și nu e verificată, am trimis un nou mesaj de confirmare.",
    },
    account: {
      metaTitle: "Contul meu",
      title: (name: string) => `Bună, ${name}`,
      description: "Ești autentificat.",
      email: "Email",
      signOut: "Deconectare",
      signingOut: "Se deconectează…",
    },
  },
  admin: {
    content: adminContentRo,
    /** Conturile cu acces, rolurile și invitația: textele stau în `admin-staff-ro.ts`. */
    staff: adminStaffRo,
    roles: adminRolesRo,
    invite: adminInviteRo,
    collections: adminCollectionsRo,
    banners: adminBannersRo,
    discounts: adminDiscountsRo,
    reviews: adminReviewsRo,
    marketing: adminMarketingRo,
    feed: adminFeedRo,
    analytics: adminAnalyticsRo,
    seoAudit: adminSeoAuditRo,
    blog: adminBlogRo,
    faq: adminFaqRo,
    legal: adminLegalRo,
    contact: adminContactRo,
    /** Comenzile și emailurile lor (Faza 11): textele stau în `admin-orders-ro.ts`. */
    orders: adminOrdersRo,
    /** Livrare și AWB (Faza 12): textele stau în `admin-shipping-ro.ts`. */
    security: adminSecurityRo,
    twoFactor: twoFactorAccountRo,
    journal: adminAuditRo,
    queues: adminQueuesRo,
    onboarding: adminOnboardingRo,
    system: adminSystemRo,
    shipping: adminShippingRo,
    /** Rapoartele, indicatorii din Panou, exportul și rapoartele programate: textele stau în `admin-reports-ro.ts`. */
    reports: adminReportsRo,
    /** Facturare (Faza 13): textele stau în `admin-invoicing-ro.ts`. */
    invoicing: adminInvoicingRo,
    /** Retururile (Faza 14): textele stau în `admin-returns-ro.ts`. */
    returns: adminReturnsRo,
    /** Punctele de loialitate (Faza 15b): textele stau în `admin-loyalty-ro.ts`. */
    loyalty: adminLoyaltyRo,
    /** Voucherele cadou (Faza 15c): textele stau în `admin-vouchers-ro.ts`. */
    vouchers: adminVouchersRo,
    email: adminEmailRo,
    notifications: {
      title: "Notificări",
      open: "Notificări",
      openUnread: (n: number) => `Notificări: ${n} necitite`,
      close: "Închide notificările",
      markAll: "Marchează toate citite",
      empty: "Nicio notificare.",
      unread: "Necitită",
    },
    counters: {
      pending: (n: number) => `${n} de rezolvat`,
    },
    metaTitle: "Administrare",
    skipToContent: "Sari la conținut",
    sidebarLabel: "Navigare principală",
    openMenu: "Deschide meniul",
    closeMenu: "Închide meniul",
    collapseMenu: "Restrânge meniul",
    expandMenu: "Extinde meniul",
    breadcrumbLabel: "Poziția în pagină",
    home: "Panou",
    dashboard: {
      title: "Panou de control",
      /** Cardurile de stoc (doar cu `inventory.read`), cu legături spre vederea «Stoc mic» a paginii Stoc. */
      stock: {
        heading: "Alerte de stoc",
        seeVariants: "Vezi variantele",
        lowStock: {
          title: "Stoc mic",
          detail: (outOfStock: number) =>
            outOfStock === 0
              ? "Nicio variantă epuizată"
              : outOfStock === 1
                ? "din care 1 epuizată"
                : `din care ${outOfStock} epuizate`,
        },
        remainder: {
          title: "Doar rest nevandabil",
          detail: "Au rămas doar cantități sub un pas de vânzare",
        },
        snapshot: {
          title: "Sincronizare SmartBill",
          action: "Vezi starea în pagina Stoc",
        },
      },
    },
    nav: {
      dashboard: "Panou",
      orders: "Comenzi",
      catalog: "Catalog",
      collections: "Colecții",
      allProducts: "Produse",
      inventory: "Stoc",
      customers: "Clienți",
      nirImport: "Import prețuri NIR",
      customerList: "Lista clienților",
      customerGroups: "Grupuri de clienți",
      customerSales: "Vânzări per grup",
      marketing: "Marketing",
      discounts: "Reduceri",
      reviews: "Recenzii",
      subscribers: "Abonați",
      abandonedCart: "Coș abandonat",
      merchantFeed: "Feed Merchant",
      analytics: "Analytics",
      seoAudit: "Audit SEO",
      loyaltyPoints: "Puncte",
      loyaltyDebt: "Datorie în puncte",
      loyaltySettings: "Puncte de loialitate",
      voucherList: "Vouchere cadou",
      voucherDebt: "Datorie în vouchere",
      voucherSettings: "Vouchere cadou",
      content: "Conținut",
      contentPages: "Pagini",
      contentMenus: "Meniuri",
      contentBlocks: "Blocuri salvate",
      contentBanners: "Bannere",
      contentBlog: "Blog",
      contentFaq: "Întrebări frecvente",
      contentLegal: "Pagini legale",
      contentContact: "Mesaje de contact",
      reports: "Rapoarte",
      reportsSales: "Vânzări",
      reportsStock: "Stoc",
      reportsReturns: "Retururi",
      reportsDiscounts: "Cupoane și vouchere",
      reportsVat: "TVA de raportat",
      reportsCustomers: "Clienți",
      reportsLate: "Colete întârziate",
      reportsScheduled: "Rapoarte programate",
      settings: "Setări",
      system: "Sistem",
      updates: "Actualizări",
      queues: "Cozi de lucru",
      users: "Utilizatori",
      roles: "Roluri",
      audit: "Jurnal de audit",
      media: "Media",
      categories: "Categorii",
      brands: "Branduri",
      attributes: "Atribute",
      measureUnits: "Unități de măsură",
      partsDiagrams: "Fișe explodate",
      warehouses: "Depozite",
      appearance: "Aspect",
      maintenance: "Mentenanță",
      securitySettings: "Securitate",
      demoData: "Date demo",
      cartSettings: "Coș și transport",
      shippingZones: "Zone de livrare",
      paymentSettings: "Plăți cu card",
      payments: "Plăți",
      emailSettings: "Email (SMTP)",
      allOrders: "Comenzi",
      emailTemplates: "Șabloane email",
      installRequests: "Cereri de instalare",
      offers: "Oferte de plată",
      shipments: "Expediere în masă",
      codReconciliation: "Rambursuri",
      palletSettings: "Transport paletizat",
      carrierSettings: "Curieri",
      invoices: "Facturi",
      uninvoiced: "Fără factură",
      returns: "Retururi",
      companyData: "Datele firmei",
      invoicingSettings: "Facturare",
      digitalAccess: "Acces digital",
      digitalDelivery: "Livrare conținut digital",
    },
    /** Editorul de temă (Nivel 2): `/admin/setari/aspect`. */
    appearance: {
      title: "Aspect",
      description:
        "Culorile, fonturile și forma vitrinei, variantele de header și footer, bara de anunț și CSS-ul personalizat. Previzualizarea se actualizează pe măsură ce modifici.",
      readOnly: "Poți vedea aspectul, dar nu îl poți modifica.",
      save: "Salvează aspectul",
      saving: "Se salvează…",
      saved: "Aspectul a fost salvat.",
      unsaved: "Modificări nesalvate",
      saveFailed: "Nu am putut salva aspectul. Încearcă din nou.",
      fixErrors: "Corectează câmpurile marcate, apoi salvează.",
      forbidden: "Nu ai permisiunea să modifici aspectul.",
      sections: {
        preset: "Preset",
        presetHelp:
          "Un preset stabilește culorile, fonturile, raza și forma butoanelor. Poți ajusta apoi orice valoare.",
        colors: "Culori",
        colorsHelp:
          "Culori în format #rrggbb. Perechile cu contrast sub 4,5:1 (nivel AA) sunt semnalate, dar nu blochează salvarea.",
        typography: "Fonturi și rază",
        brandAssets: "Logo, favicon și imagine de partajare",
        brandAssetsHelp:
          "Adrese https:// sau căi locale care încep cu / (de exemplu /media/…). Gol = fără imagine.",
        layout: "Aspectul paginilor",
        announcement: "Bara de anunț",
        announcementHelp: "O frază scurtă deasupra header-ului, opțional cu un link.",
        customCss: "CSS personalizat",
        customCssHelp:
          "Regulile se aplică doar în vitrină. Sunt permise doar @media și @supports; adresele url(), @import și fonturile externe sunt respinse.",
        preview: "Previzualizare",
      },
      preset: {
        apply: "Aplică presetul",
        current: "Presetul curent",
        confirmTitle: "Înlocuiești valorile cu cele ale presetului?",
        confirmBody:
          "Culorile, fonturile și raza din formular se înlocuiesc cu cele ale presetului ales. Logo-ul, variantele de pagină și CSS-ul personalizat rămân. Nu se salvează nimic până nu apeși «Salvează aspectul».",
        confirm: "Înlocuiește",
        cancel: "Renunță",
        close: "Închide fereastra",
      },
      colors: {
        light: "Tema deschisă",
        dark: "Tema închisă",
        darkMode: "Folosește tema închisă când vizitatorul o are în sistem",
        tokens: {
          bg: "Fundal",
          fg: "Text",
          muted: "Text secundar",
          border: "Bordură",
          primary: "Acțiune",
          primaryFg: "Text pe acțiune",
          accent: "Accent",
          success: "Succes",
          danger: "Eroare",
        },
        swatch: (name: string) => `Mostră de culoare: ${name}`,
        invalid: "Folosește formatul #rrggbb.",
        contrast: (fg: string, bg: string, ratio: number) =>
          `Contrast ${ratio.toLocaleString("ro-RO")}:1 între «${fg}» și «${bg}» (minim 4,5:1).`,
        contrastOk: "Toate perechile de culori trec de contrastul AA.",
      },
      typography: {
        headingFont: "Font pentru titluri",
        bodyFont: "Font pentru text",
        radius: "Raza colțurilor",
        radiusOptions: {
          none: "Fără rotunjire",
          sm: "Mică",
          md: "Medie",
          lg: "Mare",
          xl: "Foarte mare",
        },
      },
      assets: {
        logo: "Logo",
        favicon: "Favicon",
        ogImage: "Imagine de partajare",
        invalid: "Folosește https:// sau o cale care începe cu /.",
      },
      layout: {
        headerVariant: "Header",
        footerVariant: "Footer",
        containerWidth: "Lățimea conținutului",
        cardLayout: "Cardul de produs",
        headerOptions: {
          default: "Standard: bară opacă",
          glass: "Sticlă: translucid peste imaginea din hero",
        },
        footerOptions: {
          default: "Complet: coloane de linkuri și date firmă",
          compact: "Compact: un singur bloc",
        },
        containerOptions: {
          lg: "Îngustă (72 rem)",
          xl: "Standard (80 rem)",
          "2xl": "Largă (90 rem)",
        },
        cardOptions: {
          vertical: "Vertical: imaginea sus (grilă)",
          horizontal: "Orizontal: imaginea în stânga (listă)",
        },
      },
      announcement: {
        enabled: "Afișează bara de anunț",
        text: "Textul anunțului",
        textHint: (used: number, max: number) => `${used} din ${max} de caractere`,
        href: "Link (opțional)",
        hrefHelp: "O cale locală (/oferte) sau o adresă https://. Gol = doar text.",
        hrefInvalid: "Folosește o cale care începe cu / sau o adresă https://.",
        tone: "Culoare",
        toneOptions: { brand: "Culoarea de acțiune", neutral: "Neutră" },
        needsText: "Scrie textul anunțului sau oprește bara.",
      },
      customCss: {
        label: "Reguli CSS",
        counter: (used: number, max: number) => `${used} din ${max} de caractere`,
        invalid: "CSS-ul nu a fost acceptat.",
        valid: "CSS-ul este valid.",
      },
      preview: {
        mode: "Tema afișată",
        light: "Deschisă",
        dark: "Închisă",
        updating: "Se actualizează previzualizarea…",
        failed: "Previzualizarea nu s-a putut actualiza.",
        heroTitle: "Piscina ta, pregătită pentru",
        heroAccent: "tot sezonul.",
        heroLede: "Pompe, filtre și accesorii alese cu grijă.",
        heroAction: "Vezi categoriile",
        cardNames: ["Pompă de filtrare 0,5 CP", "Filtru cu nisip 400 mm"],
        cardPrices: ["1.290 lei", "890 lei"],
        cardStatus: "În stoc",
        brandName: "Magazinul tău",
        imageCaption: "Imagine demonstrativă",
      },
    },
    /** Coșul și transportul gratuit: `/admin/setari/cos`. */
    cartSettings: {
      title: "Coș și transport",
      description:
        "Pragul de transport gratuit apare în coș ca indicator («Mai ai … până la transport gratuit»). Se compară cu totalul coșului după reduceri, cu TVA, fără transport.",
      readOnly: "Poți vedea setările coșului, dar nu le poți modifica.",
      threshold: "Prag de transport gratuit",
      thresholdHelp:
        "Suma în lei, cu TVA (de exemplu 500 sau 499,90). Gol = dezactivat: indicatorul nu apare deloc în coș. Mai jos alegi clasele de transport la care se aplică pragul și produsele excluse.",
      thresholdOn: (amount: string) => `Indicatorul e pornit: transport gratuit de la ${amount}.`,
      thresholdOff: "Indicatorul e oprit: coșul nu arată niciun prag.",
      thresholdInvalid:
        "Introdu o sumă în lei, cu cel mult două zecimale (de exemplu 500 sau 499,90), sau lasă gol.",
      save: "Salvează",
      saving: "Se salvează…",
      saved: "Setările coșului au fost salvate.",
      unsaved: "Modificări nesalvate",
      saveFailed: "Nu am putut salva. Încearcă din nou.",
      fixErrors: "Corectează câmpul marcat, apoi salvează.",
      delayNote: "Schimbarea apare în coș imediat.",
      sections: {
        freeShipping: "Transport gratuit",
        shipping: "Livrare",
        payment: "Plată",
        orders: "Comenzi",
      },
      classesTitle: "Clasele de transport la care se aplică pragul",
      classesHelp:
        "Implicit doar «Standard»: la produsele voluminoase transportul costă mult mai mult decât un prag obișnuit. Dacă în coș e un produs dintr-o clasă bifată aici lipsă, transportul nu e gratuit pentru toată comanda.",
      classes: { standard: "Standard", oversized: "Voluminos (oversized)", pallet: "Palet" },
      exclusionsTitle: "Produse excluse de la transportul gratuit",
      exclusionsHelp:
        "Un produs din listă dezactivează transportul gratuit pentru toată comanda în care apare. Adaugă-l după SKU.",
      exclusionSku: "SKU-ul produsului",
      exclusionAdd: "Adaugă",
      exclusionRemove: (title: string) => `Scoate din listă: ${title}`,
      exclusionsEmpty: "Niciun produs exclus.",
      exclusionNotFound: "Nu există niciun produs cu acest SKU.",
      exclusionFailed: "Nu am putut actualiza lista. Încearcă din nou.",
      exclusionAdded: "Produsul a fost adăugat în listă.",
      exclusionRemoved: "Produsul a fost scos din listă.",
      pickup: "Ridicare personală de la sediu",
      pickupHelp: "Adresa sediului e cea din datele firmei. Ridicarea nu are cost de transport.",
      pickupNeedsAddress:
        "Ridicarea personală are nevoie de adresa firmei, pe care o completezi în «Setări» → «Datele firmei». Până o completezi, ridicarea nu apare în checkout, chiar dacă e bifată.",
      pickupAddressIs: (address: string) => `Adresa de ridicare din setări: ${address}`,
      groundNotice: "Mesajul despre livrarea la nivelul solului",
      groundNoticeHelp: "Apare la alegerea metodei de livrare, în checkout.",
      groundNoticeInvalid: "Mesajul poate avea cel mult 500 de caractere.",
      lateAfterWorkdays: "Colet întârziat după (zile lucrătoare)",
      lateAfterWorkdaysHelp:
        "După câte zile lucrătoare o expediere neridicată sau nelivrată devine «colet întârziat» (notificare în clopoțel, Panou și raportul «Colete întârziate»). Ziua expedierii nu se numără; sâmbăta, duminica și zilele nelucrătoare de mai jos se sar. Între 1 și 30. Nu se trimite nimic clientului.",
      lateAfterWorkdaysInvalid: "Alege un număr întreg între 1 și 30.",
      codIndividual: "Limita de ramburs, persoană fizică",
      codCompany: "Limita de ramburs, persoană juridică",
      codHelp:
        "Suma în lei, cu TVA. Peste limită, rambursul dispare din checkout, cu explicație. Rambursul nu se oferă niciodată la comenzile cu produse «La comandă» (regulă fixă).",
      codInvalid:
        "Introdu o sumă în lei, cu cel mult două zecimale (de exemplu 10000 sau 5000,50).",
      supportRefundLimit: "Limita de rambursare a rolului Suport",
      supportRefundLimitHelp:
        "Suma maximă, cumulată pe comandă, pe care o poate rambursa un rol fără permisiunea «Rambursează plăți» (Suport clienți). Peste ea rambursează doar Manager, Admin sau Owner. 0 = Suportul nu poate rambursa. Se aplică pe server, imediat.",
      supportRefundLimitInvalid:
        "Introdu o sumă în lei, cu cel mult două zecimale (de exemplu 500 sau 0).",
      orderPrefix: "Prefixul numărului de comandă",
      orderPrefixHelp:
        "Cel mult 10 caractere: litere, cifre sau cratimă (de exemplu WEB-). Gol = doar cifre.",
      orderPrefixInvalid: "Folosește doar litere, cifre și cratimă, cel mult 10 caractere.",
      orderDigits: "Câte cifre are numărul",
      orderDigitsHelp: "Contorul se completează cu zerouri la stânga (de exemplu 6 cifre: 000123).",
      orderDigitsInvalid: "Alege un număr între 1 și 12.",
      nonWorkingDates: "Zile nelucrătoare",
      nonWorkingDatesHelp:
        "O dată pe rând, în formatul AAAA-LL-ZZ (de exemplu 2026-12-25). Se sar la calculul termenului de rezervare pentru transfer bancar (zile lucrătoare).",
      nonWorkingDatesInvalid:
        "Fiecare rând trebuie să fie o dată care există, în formatul AAAA-LL-ZZ.",
      saveFailedField: "Verifică câmpurile marcate.",
    },
    /** Furnizorii de plăți cu card (Faza 10): `/admin/setari/plati`. Cheile nu se afișează niciodată după salvare. */
    paymentSettings: {
      title: "Plăți cu card",
      description:
        "Furnizorii de plăți online. Cheile se salvează criptat și nu se mai afișează după salvare: lasă un câmp gol ca să păstrezi valoarea salvată.",
      readOnly: "Poți vedea configurarea, dar nu o poți modifica.",
      health: {
        rejected: (n: number) => `IPN-uri respinse în ultimele 24 h: ${n}`,
        rejectedHelp:
          "Procesatorul a trimis notificări pe care nu le-am putut verifica (semnătură greșită sau chei lipsă). Nicio plată nu se confirmă dintr-o notificare nevalidată. Verifică cheile și modul (test sau LIVE) al furnizorului, apoi cere procesatorului să retrimită.",
        attention: (n: number) => `Plăți care necesită atenție: ${n}`,
        attentionLink: "Deschide lista",
        stuck: (n: number) => `Notificări valide rămase neprocesate: ${n}`,
        stuckHelp:
          "Au epuizat încercările automate. Apar în lista de plăți și se reiau de un administrator.",
        ok: "Nicio problemă la notificări în ultimele 24 h.",
      },
      cardProvider: {
        title: "Butonul «Card online»",
        help: "Clienții văd un singur buton, «Card online». Apare în checkout doar dacă furnizorul ales e activ și configurat; altfel magazinul oferă doar ramburs și transfer bancar.",
        label: "Furnizorul folosit",
        none: "Niciunul (cardul nu apare)",
        save: "Salvează alegerea",
        saved: "Alegerea a fost salvată.",
        unavailable:
          "Acest furnizor nu e activ și configurat: cardul nu va apărea în checkout până îl activezi.",
      },
      provider: {
        active: "Activ",
        inactive: "Inactiv",
        configured: "Configurat",
        notConfigured: "Neconfigurat",
        activeLabel: "Furnizor activ",
        activeHelp:
          "Un furnizor inactiv nu primește plăți noi, dar notificările și rambursările plăților deja făcute merg în continuare.",
        mode: "Mod",
        modeTest: "Test (sandbox)",
        modeLive: "LIVE",
        verifiedAt: (when: string) => `Verificat în sandbox la ${when}`,
        notVerified:
          "Neverificat în sandbox. O plată de probă în modul test, confirmată prin notificare cu semnătură validă, deblochează trecerea în LIVE.",
        unconfirmed:
          "Protocolul acestui furnizor nu a fost încă verificat cu un cont real (neconfirmat, de verificat cu sandbox real). Folosește mai întâi modul test.",
        saved: "Salvat",
        savedPlaceholder: "Salvat (lasă gol ca să păstrezi)",
        required: "obligatoriu",
        save: "Salvează",
        saving: "Se salvează…",
        savedOk: "Configurarea a fost salvată.",
        testConnection: "Testează conexiunea",
        testing: "Se verifică…",
        goLive: "Treci în LIVE…",
        backToTest: "Revino în test",
        revertedToTest:
          "Ai schimbat cheile: modul a revenit în test, iar verificarea în sandbox trebuie refăcută.",
        liveTitle: "Treci în LIVE",
        liveBody:
          "Plățile reale ale clienților vor fi încasate prin acest furnizor. Confirmi trecerea în LIVE?",
        liveConfirm: "Treci în LIVE",
        cancel: "Anulează",
        fixErrors: "Verifică câmpurile marcate.",
        saveFailed: "Nu am putut salva. Încearcă din nou.",
        forbidden: "Nu ai permisiunea să configurezi plățile.",
        demoNote: "Furnizor fals, doar pentru dezvoltare și teste. Nu există în producție.",
        demoRefund: "La rambursare, DEMO răspunde",
        errors: {
          PAYMENT_LIVE_NOT_VERIFIED:
            "Trecerea în LIVE e refuzată: nu există încă o plată de probă confirmată în modul test. Fă o plată de probă, apoi încearcă din nou.",
          PAYMENT_LIVE_CONFIRMATION_REQUIRED: "Trecerea în LIVE cere confirmare explicită.",
          PAYMENT_NOT_CONFIGURED:
            "Nu poți activa furnizorul până nu completezi câmpurile obligatorii.",
          PAYMENT_CREDENTIALS_INVALID: "Una dintre valori nu are formatul corect.",
          PAYMENT_DEMO_FORBIDDEN: "Furnizorul DEMO nu e disponibil în această instalare.",
        } as Record<string, string>,
      },
    },
    /** Plățile cu cardul și rambursările (Faza 10): acum sub grupul «Comenzi». Se integrează în detaliul comenzii în Faza 11. */
    payments: {
      title: "Plăți cu cardul",
      description:
        "Plățile online, rambursările și ce necesită atenție. Rambursarea face doar banii: nu modifică stocul și nu înregistrează un retur.",
      readOnly: "Poți vedea plățile, dar nu poți rambursa.",
      views: {
        all: "Toate",
        attention: (n: number) => `Necesită atenție (${n})`,
        refunds: "Rambursări",
      },
      columns: {
        order: "Comandă",
        provider: "Furnizor",
        amount: "Sumă",
        status: "Stare",
        refunded: "Rambursat",
        date: "Data",
        actions: "Acțiuni",
      },
      view: "Detalii",
      empty: "Nu există plăți în această vedere.",
      attempt: (n: number) => `Încercarea ${n}`,
      providers: { netopia: "Netopia", euplatesc: "EuPlătesc", demo: "DEMO" } as Record<
        string,
        string
      >,
      modes: { test: "test", live: "LIVE", demo: "demo" } as Record<string, string>,
      paymentStatus: {
        pending: "În așteptare",
        paid: "Încasată",
        failed: "Eșuată",
        cancelled: "Anulată",
        refunded: "Rambursată",
      } as Record<string, string>,
      refundStatus: {
        requested: "Cerută",
        confirmed: "Confirmată",
        failed: "Refuzată",
        manual_required: "Manuală necesară",
      } as Record<string, string>,
      refundKind: {
        admin: "Cerută de administrator",
        auto_stock_lost: "Automată: fără stoc după plată",
        auto_late_payment: "Automată: plată în plus sau pe comandă anulată",
      } as Record<string, string>,
      attentionTitle: "Necesită atenție",
      attention: {
        amount_mismatch: {
          label: "Sumă diferită",
          help: "Suma raportată de procesator nu e totalul comenzii. Comanda NU a fost confirmată și nu s-a rambursat nimic. Verifică plata în contul procesatorului; dacă banii sunt la tine, rambursează-i din contul procesatorului.",
        },
        currency_mismatch: {
          label: "Altă monedă",
          help: "Procesatorul a raportat o plată în altă monedă decât RON. Comanda NU a fost confirmată. Verifică plata în contul procesatorului.",
        },
        stock_reservation_lost: {
          label: "Fără stoc după plată",
          help: "Plata a ajuns după expirarea rezervării, iar produsele nu mai erau în stoc. Comanda a fost anulată și s-a cerut rambursarea automată. Urmărește starea rambursării mai jos.",
        },
        voucher_balance_lost: {
          label: "Fără sold pe voucher după plată",
          help: "Plata cu cardul a ajuns când voucherul folosit nu mai avea soldul necesar. Comanda a fost anulată și s-a cerut rambursarea automată a sumei de pe card. Urmărește starea rambursării mai jos.",
        },
        late_payment_cancelled_order: {
          label: "Plată pe comandă anulată",
          help: "Plata a ajuns după anularea comenzii. S-a cerut rambursarea automată; urmărește starea ei mai jos.",
        },
        duplicate_payment: {
          label: "Plată dublă",
          help: "Comanda era deja plătită printr-o altă încercare. S-a cerut rambursarea automată a plății în plus.",
        },
        refund_manual_required: {
          label: "Rambursare manuală",
          help: "Procesatorul nu a confirmat rambursarea prin API. Rambursează din contul procesatorului, apoi apasă «Am rambursat manual», cu referința operațiunii.",
        },
        refund_failed: {
          label: "Rambursare refuzată",
          help: "Procesatorul a refuzat rambursarea. Verifică motivul în contul lui și cere din nou rambursarea (suma nu mai e angajată).",
        },
        unknown_status: {
          label: "Stare necunoscută",
          help: "Procesatorul a raportat o stare pe care nu o cunoaștem. Verifică plata în contul lui.",
        },
        unexpected_order_state: {
          label: "Stare neașteptată a comenzii",
          help: "Procesatorul a confirmat o plată pe o comandă într-o stare care nu permite confirmarea. Verifică comanda și plata.",
        },
        reconciliation_mismatch: {
          label: "Diferență la reconciliere",
          help: "Reconcilierea zilnică a găsit o diferență pe care nu o putem repara sigur. Verifică plata în contul procesatorului.",
        },
        credit_unmatched: {
          label: "Credit fără rambursare",
          help: "Procesatorul a notificat o rambursare pe care nu o avem înregistrată. Verifică în contul lui și în lista rambursărilor.",
        },
      } as Record<string, { label: string; help: string }>,
      detail: {
        back: "Înapoi la plăți",
        order: "Comandă",
        provider: "Furnizor",
        mode: "Mod",
        amount: "Sumă",
        captured: "Confirmat de procesator",
        card: "Card",
        providerRef: "Referința procesatorului",
        failure: "Cod eșec",
        date: "Creată",
        capturedAt: "Încasată",
        refundedTotal: "Rambursat (angajat)",
        remaining: "Rămas de rambursat",
        attempts: "Încercări de plată",
        timeline: "Cronologie",
        refundsTitle: "Rambursări",
        noRefunds: "Nicio rambursare.",
        manualReference: "Referință manuală",
        notFound: "Plata nu există.",
      },
      refund: {
        title: "Rambursează",
        help: "Rambursarea pleacă la procesator imediat ce o confirmi. Poți rambursa parțial sau tot, până la suma rămasă.",
        amount: "Suma de rambursat (lei)",
        reason: "Motivul rambursării",
        reasonHelp: "Se păstrează în istoric și în jurnalul de audit.",
        refundAll: "Rambursează tot",
        submit: "Rambursează…",
        confirmTitle: "Confirmi rambursarea?",
        confirmBody: (amount: string) =>
          `Suma de ${amount} va fi trimisă procesatorului. Operațiunea nu se poate anula din aplicație.`,
        confirm: "Rambursează",
        cancel: "Anulează",
        done: "Rambursarea a fost trimisă. Starea ei apare mai jos.",
        amountInvalid: "Introdu o sumă în lei, cu cel mult două zecimale, mai mare ca zero.",
        amountTooHigh: "Suma depășește ce a rămas de rambursat.",
        voucherLive:
          "Suma atinge banii unui voucher cadou cumpărat și încă valabil. Aceștia se întorc doar prin «Retragere voucher», care îl anulează.",
        reasonRequired: "Scrie motivul rambursării.",
        notRefundable: "Această plată nu poate fi rambursată (nu e încasată).",
        failed: "Nu am putut trimite rambursarea. Verifică datele și încearcă din nou.",
        forbidden: "Nu ai permisiunea să rambursezi.",
      },
      manual: {
        title: "Am rambursat manual",
        help: "După ce ai rambursat din contul procesatorului, scrie referința operațiunii. Starea plății se actualizează abia după confirmare.",
        reference: "Referința operațiunii din contul procesatorului",
        submit: "Am rambursat manual…",
        confirmTitle: "Confirmi că suma a fost rambursată din contul procesatorului?",
        confirmBody:
          "Confirmarea trece plata în starea rambursată. Confirmă doar dacă ai verificat în contul procesatorului că banii au plecat.",
        confirm: "Da, am rambursat",
        done: "Rambursarea a fost marcată ca făcută manual.",
        referenceRequired: "Scrie referința operațiunii.",
        failed: "Nu am putut confirma. Încearcă din nou.",
      },
      stuck: {
        title: "Notificări blocate",
        help: "Notificări cu semnătură validă care nu s-au putut procesa după toate încercările.",
        none: "Nicio notificare blocată.",
      },
    },
    /** Zonele de livrare (rezerva când furnizorul de tarife nu răspunde): `/admin/setari/livrare`. */
    shippingZones: {
      title: "Zone de livrare",
      description:
        "Tarife fixe pe județe, folosite când furnizorul de tarife nu răspunde, ca finalizarea comenzii să nu se blocheze niciodată. Un județ poate fi în cel mult o zonă activă. Sumele sunt în lei, cu TVA inclus.",
      readOnly: "Poți vedea zonele, dar nu le poți modifica.",
      close: "Închide",
      none: "Fără",
      activeBadge: "Activă",
      selectAll: "Toate județele",
      selectNone: "Niciun județ",
      columns: {
        name: "Zona",
        counties: "Județe",
        tariff: "Tarif",
        freeAbove: "Gratuit de la",
        codFee: "Taxă ramburs",
        status: "Stare",
        actions: "Acțiuni",
      },
      add: "Adaugă o zonă",
      empty: "Nu există nicio zonă. Fără zone, rezerva folosește un tarif provizoriu DEMO.",
      edit: "Editează",
      remove: "Șterge",
      removeTitle: (name: string) => `Ștergi zona «${name}»?`,
      removeBody: "Județele ei rămân fără tarif de rezervă. Acțiunea nu se poate anula.",
      removeConfirm: "Șterge zona",
      cancel: "Renunță",
      counties: (count: number) => (count === 1 ? "1 județ" : `${count} județe`),
      inactive: "Inactivă",
      formTitleNew: "Zonă nouă",
      formTitleEdit: (name: string) => `Editează zona «${name}»`,
      name: "Numele zonei",
      active: "Zona e activă",
      countiesTitle: "Județele zonei",
      countiesHelp: "Bifează județele care primesc acest tarif.",
      methodName: "Numele metodei de livrare (apare în checkout)",
      carrier: "Curier (opțional)",
      type: "Tipul tarifului",
      typeFlat: "Preț fix",
      typeWeight: "Preț de bază + tarif pe kg în plus",
      price: "Preț de bază",
      includedKg: "Kilograme incluse în prețul de bază",
      perExtraKg: "Tarif pe fiecare kg început în plus",
      freeAbove: "Transport gratuit de la (opțional)",
      codFee: "Taxă de ramburs",
      days: "Termen estimat, în zile (opțional)",
      save: "Salvează zona",
      saving: "Se salvează…",
      saved: "Zona a fost salvată.",
      deleted: "Zona a fost ștearsă.",
      cancelEdit: "Renunță la modificări",
      saveFailed: "Nu am putut salva. Încearcă din nou.",
      fixErrors: "Corectează câmpurile marcate, apoi salvează.",
      forbidden: "Nu ai permisiunea să modifici zonele.",
      invalidMoney: "Introdu o sumă în lei, cu cel mult două zecimale.",
      invalidNumber: "Introdu un număr valid.",
      nameRequired: "Scrie numele zonei (cel puțin 2 caractere).",
      methodRequired: "Scrie numele metodei (cel puțin 2 caractere).",
      countiesRequired: "Alege cel puțin un județ.",
      overlap: (zone: string) => `Un județ ales aparține deja zonei active «${zone}».`,
      summary: (price: string, days: number | null) =>
        days === null ? price : `${price}, ${days === 1 ? "1 zi" : `${days} zile`}`,
    },
    /** Modul de mentenanță: `/admin/setari/mentenanta`. */
    maintenance: {
      title: "Mentenanță",
      description:
        "Cât modul e pornit, vizitatorii vitrinei văd pagina de mentenanță (răspuns 503, temporar pentru motoarele de căutare). Adminul, autentificarea și API-ul rămân accesibile, ca tu să poți opri modul.",
      readOnly: "Poți vedea starea mentenanței, dar nu o poți modifica.",
      enabled: "Pornește modul de mentenanță",
      enabledOn: "Vitrina este în mentenanță acum.",
      enabledOff: "Vitrina este deschisă vizitatorilor.",
      message: "Mesaj pentru vizitatori",
      messageHelp:
        "Gol = textul implicit: «Magazinul este în mentenanță. Revino peste puțin timp.»",
      messageHint: (used: number, max: number) => `${used} din ${max} de caractere`,
      messageInvalid: "Mesajul este prea lung.",
      save: "Salvează",
      saving: "Se salvează…",
      saved: "Setările mentenanței au fost salvate.",
      unsaved: "Modificări nesalvate",
      saveFailed: "Nu am putut salva. Încearcă din nou.",
      fixErrors: "Corectează câmpurile marcate, apoi salvează.",
      delayNote: "Schimbarea ajunge la vizitatori în câteva secunde.",
    },
    userMenu: {
      button: "Meniul utilizatorului",
      account: "Contul meu",
      twoFactor: "Securitatea contului",
      theme: "Aspect",
      signOut: "Deconectare",
      signingOut: "Se deconectează…",
    },
    theme: {
      system: "Sistem",
      light: "Luminos",
      dark: "Întunecat",
    },
    session: {
      expired: "Sesiunea a expirat. Autentifică-te din nou.",
    },
    forbidden: {
      title: "Acces interzis",
      noAdminAccess: "Contul tău nu are acces la zona de administrare.",
      noPermission: "Nu ai permisiunea necesară pentru această secțiune.",
      backHome: "Înapoi la panou",
      toAccount: "Spre contul meu",
    },
    media: {
      title: "Biblioteca media",
      description:
        "Imaginile magazinului: încarcă, caută, organizează în foldere și completează textul alternativ.",
      readOnly:
        "Ai acces doar de citire: poți vedea biblioteca, dar nu poți încărca, edita sau șterge fișiere.",
      search: {
        label: "Caută după nume, text alternativ sau tag",
        placeholder: "Caută fișiere…",
        submit: "Caută",
        reset: "Resetează filtrele",
      },
      filters: {
        folder: "Folder",
        allFolders: "Toate folderele",
        noFolder: "Fără folder",
        status: "Stare",
        allStatuses: "Toate stările",
        apply: "Aplică",
      },
      status: {
        pending: "În așteptare",
        processing: "Se procesează",
        ready: "Gata",
        failed: "Eșuat",
      },
      processingErrors: {
        STORAGE_UNAVAILABLE: "Stocarea fișierelor nu a răspuns. Încearcă regenerarea.",
        IMAGE_TOO_LARGE: "Imaginea are prea mulți pixeli pentru limita setată.",
        IMAGE_CORRUPT: "Imaginea este coruptă și nu poate fi procesată.",
        ORIGINAL_MISSING: "Fișierul original lipsește din stocare. Încarcă-l din nou.",
        UNEXPECTED: "A apărut o eroare neașteptată la procesare. Încearcă regenerarea.",
      },
      folders: {
        title: "Foldere",
        nav: "Foldere",
        create: "Folder nou",
        createIn: "Creează folder",
        rename: "Redenumește",
        move: "Mută",
        name: "Nume folder",
        parent: "Folder părinte",
        noParent: "(rădăcină)",
        save: "Salvează",
        cancel: "Anulează",
        count: (n: number) => `${n}`,
      },
      upload: {
        title: "Încarcă imagini",
        dropHere: "Trage imaginile aici",
        or: "sau",
        choose: "Alege fișiere",
        rules: (maxMb: number, types: string) => `${types}. Cel mult ${maxMb} MB per fișier.`,
        queued: "În coadă",
        uploading: "Se încarcă",
        done: "Încărcat",
        retryingIn: (s: number) => `Serverul e ocupat; reîncerc în ${s} s`,
        retry: "Reîncearcă",
        remove: "Scoate din listă",
        clearDone: "Curăță lista",
        summary: (done: number, total: number) => `${done} din ${total} încărcate`,
        errors: {
          tooLarge: "Fișierul depășește mărimea maximă permisă.",
          unsupported: "Tip de fișier neacceptat. Folosește JPEG, PNG, WebP sau AVIF.",
          rateLimited: (s: number | null) =>
            s
              ? `Prea multe încărcări. Încearcă din nou peste ${s} s.`
              : "Prea multe încărcări. Încearcă din nou mai târziu.",
          busy: "Serverul procesează prea multe imagini în acest moment. Am renunțat după mai multe încercări.",
          storageUnavailable:
            "Stocarea fișierelor nu este disponibilă momentan. Încearcă din nou peste puțin timp.",
          unauthenticated: "Sesiunea a expirat. Autentifică-te din nou.",
          forbidden: "Nu ai permisiunea să încarci fișiere.",
          originInvalid: "Cererea a fost refuzată (origine invalidă). Reîncarcă pagina.",
          empty: "Fișierul este gol.",
          corrupt: "Imaginea este coruptă și nu poate fi citită.",
          tooManyPixels: "Imaginea are prea mulți pixeli.",
          folderMissing: "Folderul ales nu mai există. Reîncarcă pagina.",
          network: "Conexiunea a căzut în timpul încărcării.",
          generic: "Încărcarea a eșuat. Încearcă din nou.",
        },
      },
      grid: {
        label: "Fișiere media",
        empty: "Biblioteca este goală. Încarcă prima imagine.",
        emptyFiltered: "Niciun fișier nu corespunde filtrelor.",
        noPreview: "Fără previzualizare",
        pageOf: (page: number, count: number) => `Pagina ${page} din ${count}`,
        previous: "Pagina anterioară",
        next: "Pagina următoare",
        pagination: "Paginare",
        open: (name: string) => `Deschide ${name}`,
        noAlt: "fără text alternativ",
      },
      detail: {
        title: "Detalii fișier",
        description: "Editează textul alternativ, tagurile și folderul.",
        alt: "Text alternativ",
        altHint:
          "Recomandat: descrie în 1–2 propoziții ce se vede în imagine (ex. „Pompă de căldură aer-apă 12 kW, montată lângă piscină”). Îl citesc cititoarele de ecran și îl folosesc motoarele de căutare. Lasă gol doar pentru imagini decorative.",
        altMissing: "Lipsește textul alternativ.",
        tags: "Taguri",
        tagsHint: "Separate prin virgulă. Litere mici; cel mult 20, câte 30 de caractere.",
        folder: "Folder",
        save: "Salvează",
        saving: "Se salvează…",
        saved: "Salvat.",
        regenerate: "Regenerează variantele",
        regenerating: "Se pune în coadă…",
        regenerated: "Regenerarea a început.",
        delete: "Șterge…",
        info: "Informații",
        dimensions: "Dimensiuni",
        size: "Mărime",
        type: "Tip",
        uploaded: "Încărcat",
        originalName: "Nume original",
        failedTitle: "Procesarea a eșuat",
        close: "Închide",
      },
      delete: {
        title: "Ștergi acest fișier?",
        description:
          "Fișierul și toate variantele lui se șterg definitiv din stocare. Nu se poate anula.",
        confirm: "Șterge definitiv",
        cancel: "Anulează",
        deleting: "Se șterge…",
        deleted: "Fișierul a fost șters.",
        inUseTitle: "Fișierul este folosit",
        inUseDescription:
          "Nu poate fi șters cât timp e folosit în locurile de mai jos. Scoate-l mai întâi de acolo.",
      },
      errors: {
        generic: "Acțiunea a eșuat. Încearcă din nou.",
        nameRequired: "Numele dosarului e obligatoriu.",
        forbidden: "Nu ai permisiunea pentru această acțiune.",
        unauthenticated: "Sesiunea a expirat. Autentifică-te din nou.",
        MEDIA_NOT_FOUND: "Fișierul nu mai există. Reîncarcă pagina.",
        FOLDER_NOT_FOUND: "Folderul nu mai există. Reîncarcă pagina.",
        FOLDER_NAME_TAKEN: "Există deja un folder cu acest nume în acest loc.",
        FOLDER_CYCLE: "Un folder nu poate fi mutat în el însuși sau într-un subfolder al lui.",
        FOLDER_TOO_DEEP: "Foldere imbricate pe prea multe niveluri (cel mult 5).",
        AUDIT_WRITE_FAILED:
          "Acțiunea a fost executată, dar nu a putut fi înregistrată în jurnalul de audit.",
      },
      picker: {
        titleSingle: "Alege o imagine",
        titleMultiple: "Alege imagini",
        descriptionSingle: "Alege o imagine din biblioteca media.",
        descriptionMultiple: (max: number) =>
          `Alege cel mult ${max} imagini. Ordinea în care le alegi se păstrează.`,
        onlyReady: "Se afișează doar fișierele procesate (gata).",
        loading: "Se încarcă fișierele…",
        loadError: "Nu am putut încărca biblioteca. Încearcă din nou.",
        retry: "Reîncearcă",
        empty: "Nu există fișiere gata în această căutare.",
        selectItem: (name: string) => `Alege ${name}`,
        selectedItem: (name: string, order: number) =>
          `${name}, ales (poziția ${order}). Apasă pentru a scoate.`,
        selectedCount: (n: number, max: number) =>
          max === 1 ? `${n} din 1 ales` : `${n} din ${max} alese`,
        maxReached: (max: number) =>
          `Ai atins maximul de ${max} imagini. Scoate una ca să alegi alta.`,
        tray: "Imaginile alese, în ordine",
        removeFromSelection: (name: string) => `Scoate din selecție: ${name}`,
        unknownItem: "Fișier ales",
        confirm: (n: number) => `Alege ${imagini(n)}`,
        cancel: "Anulează",
        uploadTitle: "Încarcă imagini noi",
        processingNew: (n: number) =>
          `${n === 1 ? "1 fișier încărcat se procesează" : `${fisiere(n)} încărcate se procesează`}…`,
        becameReady: "Un fișier încărcat e gata și a apărut în listă.",
        applyFilters: "Caută",
      },
      live: {
        uploaded: (n: number) => (n === 1 ? "1 fișier încărcat" : `${fisiere(n)} încărcate`),
        ready: "Un fișier a fost procesat.",
      },
    },
    categories: {
      title: "Categorii",
      description: "Arborele de categorii al magazinului; ordinea de aici e ordinea din magazin.",
      dragIntro:
        "Poți trage o categorie peste alta ca să devină subcategoria ei, sau deasupra/dedesubtul ei ca să o reordonezi.",
      moveAlt: "Alternativ, folosește butoanele „Mută”.",
      moveOnly: "Folosește butoanele „Mută” pentru a muta o categorie.",
      readOnly: "Poți vedea categoriile, dar nu le poți modifica.",
      contentOnly:
        "Poți edita numele, descrierea, SEO-ul și imaginea categoriilor. Structura (creare, mutare, adresă, ștergere) cere permisiunea de gestionare a produselor.",
      create: "Categorie nouă",
      nameCharsWarning:
        "Numele conține «>» sau «|» (separatoarele din import/export): redenumește categoria ca să se poată reimporta.",
      empty: "Nu există nicio categorie încă.",
      treeLabel: "Arborele de categorii",
      rootDrop: "Trage aici pentru a muta la rădăcină",
      products: (n: number) => produse(n),
      level: (n: number) => `nivel ${n + 1}`,
      actions: {
        edit: (name: string) => `Editează categoria ${name}`,
        editLabel: "Editează",
        up: (name: string) => `Mută ${name} mai sus`,
        down: (name: string) => `Mută ${name} mai jos`,
        moveTo: (name: string) => `Mută categoria ${name} în alt loc`,
        moveToLabel: "Mută…",
        delete: (name: string) => `Șterge categoria ${name}`,
        deleteLabel: "Șterge",
        drag: (name: string) => `Trage categoria ${name}`,
      },
      form: {
        createTitle: "Categorie nouă",
        editTitle: (name: string) => `Editează «${name}»`,
        name: "Nume",
        slug: "Adresă (slug)",
        slugHelp: "Se generează din nume dacă o lași goală. Doar litere mici, cifre și cratime.",
        parent: "Categorie părinte",
        parentRoot: "— La rădăcină —",
        description: "Descriere",
        seoTitle: "Titlu SEO",
        seoDescription: "Descriere SEO",
        image: "Imagine",
        imageNone: "Nicio imagine aleasă.",
        imagePick: "Alege imaginea",
        imageChange: "Schimbă imaginea",
        imageRemove: "Scoate imaginea",
        imageAlt: "Imaginea categoriei",
        excludeFromGroupDiscount: "Exclude de la discountul de grup",
        excludeHelp:
          "Produsele din categorie costă prețul public pentru toate grupurile de clienți.",
        legacyTitle: "Magazinul vechi",
        legacyId: "Identificator din magazinul vechi",
        legacyUrl: "Adresă din magazinul vechi",
        legacyHelp:
          "Folosite la import și la redirecționările 301. Doar Admin și Owner le pot edita.",
        save: "Salvează",
        saving: "Se salvează…",
        cancel: "Anulează",
        saved: "Salvat.",
        close: "Închide",
      },
      move: {
        title: (name: string) => `Mută «${name}»`,
        description: "Alege noua categorie părinte și poziția. Sunt afișate doar locurile permise.",
        parent: "Mută sub",
        position: "Poziția",
        first: "La început",
        last: "La sfârșit",
        after: (name: string) => `După «${name}»`,
        submit: "Mută",
        moving: "Se mută…",
        noOptions: "Nu există niciun alt loc în care să poată fi mutată.",
      },
      delete: {
        title: (name: string) => `Ștergi «${name}»?`,
        description:
          "Ștergerea este definitivă. O categorie cu produse sau subcategorii nu poate fi ștearsă.",
        confirm: "Șterge definitiv",
        deleting: "Se șterge…",
        cancel: "Anulează",
      },
      live: {
        moved: (name: string, target: string | null, position: number) =>
          target
            ? `${name} a fost mutată sub ${target}, poziția ${position}.`
            : `${name} a fost mutată la rădăcină, poziția ${position}.`,
        reordered: (name: string, position: number) => `${name}: poziția ${position}.`,
        created: (name: string) => `Categoria ${name} a fost creată.`,
        deleted: (name: string) => `Categoria ${name} a fost ștearsă.`,
      },
      errors: {
        generic: "Acțiunea a eșuat. Încearcă din nou.",
        nameRequired: "Numele categoriei e obligatoriu.",
        NOT_ALLOWED: "Nu poți muta categoria acolo.",
        CATEGORY_NOT_FOUND: "Categoria nu mai există. Reîncarcă pagina.",
        CATEGORY_PARENT_NOT_FOUND: "Categoria părinte nu mai există. Reîncarcă pagina.",
        CATEGORY_SELF_PARENT: "O categorie nu poate fi propriul ei părinte.",
        CATEGORY_CYCLE: "Categoria nu poate fi mutată într-una dintre propriile subcategorii.",
        CATEGORY_SIBLING_GONE:
          "Categoria de referință nu mai este în acest loc (a fost mutată sau ștearsă de altcineva). Reîncarcă lista și încearcă din nou.",
        CATEGORY_TOO_DEEP: "Arborele poate avea cel mult 5 niveluri.",
        CATEGORY_SLUG_CONFLICT: "Adresa e deja folosită de o categorie din același loc.",
        CATEGORY_IMAGE_NOT_FOUND: "Imaginea aleasă nu mai există în bibliotecă.",
        AUTH_FORBIDDEN: "Nu ai permisiunea pentru această acțiune.",
        AUDIT_WRITE_FAILED:
          "Acțiunea a fost executată, dar nu a putut fi înregistrată în jurnalul de audit.",
      },
    },
    brands: {
      title: "Branduri",
      description: "Brandurile produselor. Un brand este opțional pe produs.",
      readOnly: "Poți vedea brandurile, dar nu le poți modifica.",
      contentOnly:
        "Poți edita numele, descrierea, SEO-ul și logoul brandurilor. Crearea, adresa și ștergerea cer permisiunea de gestionare a produselor.",
      create: "Brand nou",
      empty: "Nu există niciun brand încă.",
      listLabel: "Lista brandurilor",
      columns: {
        name: "Nume",
        slug: "Adresă",
        products: "Produse",
        leadTime: "Termen «La comandă»",
        actions: "Acțiuni",
      },
      leadTimeCell: {
        none: "Setarea magazinului",
      },
      products: (n: number) => produse(n),
      actions: {
        edit: (name: string) => `Editează brandul ${name}`,
        editLabel: "Editează",
        delete: (name: string) => `Șterge brandul ${name}`,
        deleteLabel: "Șterge",
      },
      form: {
        createTitle: "Brand nou",
        editTitle: (name: string) => `Editează «${name}»`,
        name: "Nume",
        slug: "Adresă (slug)",
        slugHelp: "Se generează din nume dacă o lași goală. Doar litere mici, cifre și cratime.",
        description: "Descriere",
        seoTitle: "Titlu SEO",
        seoDescription: "Descriere SEO",
        leadTime: "Termen implicit «La comandă» (zile)",
        leadTimeHelp:
          "Se aplică produselor brandului care nu au termen propriu. Gol = setarea magazinului. Îl modifică cine poate gestiona produsele.",
        logo: "Logo",
        logoNone: "Niciun logo ales.",
        logoPick: "Alege logoul",
        logoChange: "Schimbă logoul",
        logoRemove: "Scoate logoul",
        logoAlt: "Logoul brandului",
        legacyTitle: "Magazinul vechi",
        legacyId: "Identificator din magazinul vechi",
        legacyUrl: "Adresă din magazinul vechi",
        legacyHelp:
          "Folosite la import și la redirecționările 301. Doar Admin și Owner le pot edita.",
        save: "Salvează",
        saving: "Se salvează…",
        cancel: "Anulează",
        saved: "Salvat.",
        close: "Închide",
      },
      delete: {
        title: (name: string) => `Ștergi brandul «${name}»?`,
        description: "Ștergerea este definitivă. Un brand folosit de produse nu poate fi șters.",
        confirm: "Șterge definitiv",
        deleting: "Se șterge…",
        cancel: "Anulează",
      },
      live: {
        created: (name: string) => `Brandul ${name} a fost creat.`,
        deleted: (name: string) => `Brandul ${name} a fost șters.`,
      },
      errors: {
        generic: "Acțiunea a eșuat. Încearcă din nou.",
        nameRequired: "Numele brandului e obligatoriu.",
        BRAND_NOT_FOUND: "Brandul nu mai există. Reîncarcă pagina.",
        BRAND_SLUG_CONFLICT: "Adresa e deja folosită de alt brand.",
        BRAND_LOGO_NOT_FOUND: "Logoul ales nu mai există în bibliotecă.",
        AUTH_FORBIDDEN: "Nu ai permisiunea pentru această acțiune.",
        AUDIT_WRITE_FAILED:
          "Acțiunea a fost executată, dar nu a putut fi înregistrată în jurnalul de audit.",
      },
    },
    /** Depozitele (13c): ecran vizibil doar cu steagul «Multi-depozit» pornit. */
    warehouses: {
      title: "Depozite",
      description:
        "Locațiile în care se ține stocul. Rezervările, importul «stoc la zi» din SmartBill și disponibilitatea din magazin citesc din depozitul implicit.",
      readOnly: "Poți vedea depozitele, dar nu le poți modifica.",
      defaultNote:
        "Depozitul implicit se poate redenumi, dar nu se dezactivează și nu se schimbă: de el depind rezervările, importul din SmartBill și disponibilitatea afișată în magazin.",
      create: "Depozit nou",
      empty: "Nu există niciun depozit.",
      listLabel: "Lista depozitelor",
      columns: {
        name: "Nume",
        code: "Cod",
        stock: "Stoc",
        status: "Stare",
        actions: "Acțiuni",
      },
      stockedItems: (n: number) =>
        n === 0 ? "fără stoc" : n === 1 ? "1 rând cu stoc" : `${n} rânduri cu stoc`,
      status: { active: "Activ", inactive: "Dezactivat", default: "Implicit" },
      actions: {
        rename: (name: string) => `Redenumește depozitul ${name}`,
        renameLabel: "Redenumește",
        deactivate: (name: string) => `Dezactivează depozitul ${name}`,
        deactivateLabel: "Dezactivează",
        activate: (name: string) => `Activează depozitul ${name}`,
        activateLabel: "Activează",
      },
      form: {
        createTitle: "Depozit nou",
        renameTitle: (name: string) => `Redenumește «${name}»`,
        name: "Nume",
        nameHelp:
          "Cel mult 100 de caractere. Codul depozitului se alege automat din nume și nu se mai schimbă.",
        save: "Salvează",
        saving: "Se salvează…",
        cancel: "Anulează",
        close: "Închide",
      },
      confirm: {
        title: (name: string) => `Dezactivezi «${name}»?`,
        body: "Depozitul nu se mai poate alege în selectoare și nu primește transferuri. Îl poți reactiva oricând.",
        hasStock: (n: number) =>
          `Depozitul are stoc (${n === 1 ? "1 rând" : `${n} rânduri`} cu cantitate fizică, angajată sau rezervată). Mută sau scoate stocul înainte să-l dezactivezi.`,
        confirm: "Dezactivează",
        confirming: "Se dezactivează…",
        cancel: "Anulează",
        close: "Închide",
      },
      live: {
        created: (name: string) => `Depozitul ${name} a fost creat.`,
        renamed: (name: string) => `Depozitul a fost redenumit «${name}».`,
        activated: (name: string) => `Depozitul ${name} a fost activat.`,
        deactivated: (name: string) => `Depozitul ${name} a fost dezactivat.`,
      },
      errors: {
        generic: "Acțiunea a eșuat. Încearcă din nou.",
        nameRequired: "Numele e obligatoriu.",
        nameTooLong: "Numele are cel mult 100 de caractere.",
        FEATURE_DISABLED: "Funcționalitatea «Multi-depozit» este oprită. Reîncarcă pagina.",
        WAREHOUSE_NOT_FOUND: "Depozitul nu mai există. Reîncarcă pagina.",
        WAREHOUSE_NAME_CONFLICT: "Există deja un depozit cu acest nume. Alege alt nume.",
        WAREHOUSE_LIMIT: "Ai atins numărul maxim de depozite.",
        WAREHOUSE_DEFAULT_PROTECTED: "Depozitul implicit nu poate fi dezactivat.",
        WAREHOUSE_HAS_STOCK: "Depozitul are stoc: mută sau scoate stocul înainte să-l dezactivezi.",
        WAREHOUSE_CODE_CONFLICT: "Nu am putut alege un cod liber pentru depozit. Încearcă din nou.",
        VALIDATION_ERROR: "Datele introduse nu sunt valide.",
        AUTH_FORBIDDEN: "Nu ai permisiunea pentru această acțiune.",
        AUDIT_WRITE_FAILED:
          "Acțiunea a fost executată, dar nu a putut fi înregistrată în jurnalul de audit.",
      },
    },
    /** Clienții și grupurile lor (Faza 15): lista de clienți și atribuirea grupului; ecranul «Grupuri de clienți» e mai jos. */
    customers: {
      title: "Clienți",
      description:
        "Conturile clienților magazinului. Grupul fiecăruia stabilește ce preț vede și plătește: prețul public (Client standard), prețul public minus un procent (Client fidel, VIP) sau prețul de partener. Grupul se atribuie manual.",
      readOnly: "Poți vedea clienții, dar nu le poți schimba grupul.",
      searchLabel: "Caută client",
      searchHelp: "După nume sau, dacă ai dreptul la datele personale, după email.",
      groupFilter: "Grup",
      allGroups: "Toate grupurile",
      filter: "Filtrează",
      empty: "Niciun client nu corespunde filtrelor.",
      listLabel: "Lista clienților",
      noGroup: "Fără grup (Client standard)",
      columns: {
        select: "Alege",
        name: "Client",
        email: "Email",
        verified: "Email verificat",
        joined: "Înregistrat",
        group: "Grup",
        move: "Mută în grup",
      },
      verified: { yes: "Da", no: "Nu" },
      selectRow: (name: string) => `Alege clientul ${name}`,
      selectAll: "Alege toți clienții din pagină",
      groupOf: (name: string) => `Grupul clientului ${name}`,
      bulk: {
        title: "Mută clienții aleși într-un grup",
        selected: (n: number) => (n === 1 ? "1 client ales" : `${n} clienți aleși`),
        groupLabel: "Grup de destinație",
        apply: "Mută clienții aleși",
        clear: "Renunță la alegere",
        confirmTitle: "Muți clienții în alt grup?",
        confirmBody: (n: number, group: string) =>
          `${n === 1 ? "1 client" : `${n} clienți`} vor plăti de acum prețurile grupului «${group}». Coșurile lor deschise își recalculează prețurile și cer confirmarea.`,
        confirm: "Da, mută",
        cancel: "Anulează",
        close: "Închide",
      },
      live: {
        moved: (name: string, group: string) => `${name}: grupul e acum «${group}».`,
        movedMany: (n: number, group: string) =>
          `${n === 1 ? "1 client mutat" : `${n} clienți mutați`} în grupul «${group}».`,
      },
      pagination: {
        previous: "Pagina anterioară",
        next: "Pagina următoare",
        page: (n: number) => `Pagina ${n}`,
      },
      errors: {
        generic: "Nu s-a putut face modificarea. Încearcă din nou.",
        CUSTOMER_GROUP_NOT_FOUND: "Grupul ales nu mai există.",
        CUSTOMER_GROUP_INACTIVE: "Grupul ales e dezactivat. Alege un grup activ.",
        CUSTOMER_NOT_FOUND: "Clientul nu mai există.",
        CUSTOMER_ASSIGN_EMPTY: "Alege cel puțin un client.",
        CUSTOMER_ASSIGN_TOO_MANY: "Poți muta cel mult 500 de clienți odată.",
        AUTH_FORBIDDEN: "Nu ai dreptul să schimbi grupul clienților.",
      } as Record<string, string>,
    },
    /** Raportul vânzărilor per grup de clienți și al avantajului acordat (Faza 15). */
    customerSales: {
      title: "Vânzări per grup",
      description:
        "Câte comenzi și ce valoare au avut grupurile de clienți într-o perioadă, și ce avantaj li s-a acordat (diferența dintre prețul public curent și ce au plătit). Comenzile anulate nu se numără. Raportul nu conține prețuri de achiziție.",
      from: "De la",
      to: "Până la (inclusiv)",
      apply: "Arată raportul",
      invalidRange: "Perioada nu e validă: alege date zz/ll/aaaa, cu «de la» înainte de «până la».",
      empty: "Nu există comenzi în perioada aleasă.",
      noGroup: "Fără grup (oaspeți și clienți fără grup)",
      columns: {
        group: "Grup",
        orders: "Comenzi",
        total: "Valoare comenzi",
        advantage: "Avantaj acordat",
      },
      total: "Total",
      noFinancial: "Sumele cer permisiunea pentru rapoarte financiare.",
      note: "Avantajul unui client din «Fidel» sau «VIP» e reducerea primită; al unui partener e diferența față de prețul public la acea comandă.",
    },
    customerGroups: {
      title: "Grupuri de clienți",
      description:
        "Grupurile stabilesc prețul clientului: Client standard plătește prețul public, Client fidel și Client VIP plătesc prețul public minus un procent, iar Partenerii plătesc prețul de achiziție (NIR) plus adaos și TVA, niciodată peste prețul public. Procentele se pot edita oricând; comenzile deja plasate nu se schimbă.",
      readOnly: "Poți vedea grupurile, dar nu le poți modifica.",
      systemNote:
        "«Client standard» e grupul de sistem: plătește prețul public, nu se șterge și nu se dezactivează, dar poate fi redenumit.",
      create: "Grup nou",
      empty: "Nu există niciun grup de clienți.",
      listLabel: "Lista grupurilor de clienți",
      columns: {
        name: "Grup",
        type: "Cum se calculează prețul",
        percent: "Procent",
        members: "Clienți",
        orders: "Comenzi",
        loyalty: "Puncte de loialitate",
        status: "Stare",
        actions: "Acțiuni",
      },
      types: {
        none: "Prețul public",
        discount: "Prețul public minus un procent",
        cost_plus: "Prețul de achiziție + adaos + TVA",
      } as Record<string, string>,
      percent: {
        none: "—",
        discount: (p: string) => `−${p}%`,
        cost_plus: (p: string) => `+${p}% adaos`,
      },
      loyalty: { yes: "Acumulează", no: "Nu acumulează" },
      status: { active: "Activ", inactive: "Dezactivat", system: "De sistem" },
      membersValue: (n: number) => (n === 1 ? "1 client" : `${n} clienți`),
      actions: {
        edit: (name: string) => `Editează grupul ${name}`,
        editLabel: "Editează",
        remove: (name: string) => `Șterge grupul ${name}`,
        removeLabel: "Șterge",
      },
      form: {
        createTitle: "Grup nou de clienți",
        editTitle: (name: string) => `Editează «${name}»`,
        name: "Numele grupului",
        type: "Cum se calculează prețul",
        discount: "Reducerea (%)",
        discountHelp: "Procentul scăzut din prețul public. Exemplu: 5 sau 7,5.",
        markup: "Adaosul (%)",
        markupHelp:
          "Procentul adăugat la prețul de achiziție (fără TVA); apoi se adaugă TVA-ul. Clientul nu plătește niciodată mai mult decât prețul public curent. Exemplu: 12.",
        stacks: "Reducerea se cumulează cu prețul promoțional",
        stacksHelp:
          "Dacă e bifat, reducerea se aplică peste prețul promoțional. Altfel clientul plătește cel mai mic dintre prețul de grup și cel promoțional.",
        loyalty: "Clienții din grup acumulează puncte de loialitate",
        loyaltyHelp: "Partenerii nu acumulează; punctele deja strânse le pot folosi.",
        tone: "Culoarea etichetei",
        tones: {
          neutral: "Gri",
          info: "Albastru",
          success: "Verde",
          warning: "Galben",
          danger: "Roșu",
        } as Record<string, string>,
        active: "Grup activ",
        activeHelp:
          "Un grup dezactivat nu mai poate fi ales pentru clienți. Se poate dezactiva doar dacă nu are clienți.",
        systemLocked: "Grupul de sistem rămâne la prețul public și activ.",
        save: "Salvează",
        saving: "Se salvează…",
        cancel: "Anulează",
        close: "Închide",
      },
      remove: {
        title: (name: string) => `Ștergi grupul «${name}»?`,
        body: "Grupul se șterge definitiv. Se poate șterge doar un grup fără clienți și fără comenzi.",
        confirm: "Șterge grupul",
        cancel: "Anulează",
      },
      live: {
        created: (name: string) => `Grupul «${name}» a fost creat.`,
        updated: (name: string) => `Grupul «${name}» a fost salvat.`,
        removed: (name: string) => `Grupul «${name}» a fost șters.`,
      },
      errors: {
        generic: "Nu s-a putut face modificarea. Încearcă din nou.",
        nameRequired: "Scrie numele grupului.",
        percentRequired: "Scrie procentul.",
        percentInvalid:
          "Procentul nu e valid. Folosește cifre, cu cel mult 2 zecimale (de exemplu 7 sau 12,5).",
        percentTooBig: "Procentul e prea mare.",
        CUSTOMER_GROUP_INVALID: "Datele grupului nu sunt valide.",
        CUSTOMER_GROUP_NOT_FOUND: "Grupul nu mai există.",
        CUSTOMER_GROUP_SYSTEM: "«Client standard» e grupul de sistem și rămâne la prețul public.",
        CUSTOMER_GROUP_HAS_MEMBERS:
          "Grupul are clienți: mută-i întâi în alt grup, apoi îl poți dezactiva.",
        CUSTOMER_GROUP_IN_USE:
          "Grupul are clienți sau comenzi și nu se poate șterge. Dezactivează-l după ce muți clienții.",
        AUTH_FORBIDDEN: "Nu ai dreptul să gestionezi grupurile de clienți.",
      } as Record<string, string>,
    },
    /** Importul prețurilor de achiziție (NIR) din exportul SmartBill «mișcări produse» (Faza 15). */
    nirImport: {
      title: "Import prețuri NIR",
      description:
        "Încarci exportul «mișcări produse» din SmartBill: pentru fiecare cod (SKU) se ia ultima intrare, iar prețul de achiziție (fără TVA) și data ei se actualizează doar dacă data e mai nouă decât cea de acum. Prețul de partener se calculează din el.",
      noCostView:
        "Ai dreptul să imporți, dar nu și să vezi prețurile de achiziție: cere dreptul «Vede prețul de achiziție».",
      steps: {
        file: "1. Alege fișierul",
        preview: "2. Verifică previzualizarea",
        done: "3. Raportul",
      },
      fileLabel: "Fișierul exportat din SmartBill (.xls, .xlsx sau .csv)",
      fileHelp:
        "Antetul se găsește după nume (Gestiune, Produs, Cod, Data, Tip document, Document, U.M., Intrari, Iesiri, Cost unitar, …). Data trebuie să fie text zz/ll/aaaa. Contează doar rândurile cu Intrari mai mare ca zero. Costul unitar e fără TVA.",
      template: "Descarcă șablonul CSV",
      upload: "Verifică fișierul",
      uploading: "Se verifică fișierul…",
      noFile: "Alege un fișier mai întâi.",
      previewTitle: "Previzualizare (nu s-a schimbat nimic în catalog)",
      previewNote:
        "Verifică cifrele. Prețurile se schimbă abia după ce confirmi; poți renunța fără nicio schimbare.",
      confirm: "Confirmă importul",
      confirming: "Se pornește importul…",
      cancel: "Renunță",
      confirmTitle: "Confirmi importul?",
      confirmBody: (n: number) =>
        `Se vor actualiza prețurile de achiziție ale ${n === 1 ? "unui produs" : `${n} produse`}. Datele din fișier mai vechi sau egale cu cele de acum nu schimbă nimic. Importul rulează în fundal; poți urmări progresul aici.`,
      confirmAction: "Da, importă",
      close: "Închide",
      progress: (done: number, total: number) => `S-au procesat ${done} din ${total}.`,
      running: "Importul rulează…",
      completed: "Import terminat.",
      failed: "Importul s-a oprit.",
      queued: "Importul e în coadă.",
      expired: "Previzualizarea a expirat. Încarcă din nou fișierul.",
      reportDownload: "Descarcă raportul CSV",
      newImport: "Import nou",
      counters: {
        fileRows: "Rânduri de date în fișier",
        updated: "Se actualizează",
        updatedDone: "Actualizate",
        unchanged: "Neschimbate (data nu e mai nouă)",
        unknown: "Coduri necunoscute",
        invalid: "Rânduri invalide",
        ignored: "Ignorate (nu sunt intrări)",
        unitDifferent: "Unitate diferită, de verificat manual",
        multiSameDay: "Coduri cu intrări multiple în aceeași zi (informație)",
      },
      lists: {
        updated: "Se actualizează",
        updatedDone: "Actualizate",
        unchanged: "Neschimbate",
        unknown: "Coduri necunoscute",
        invalid: "Rânduri invalide",
        unitDifferent: "Unitate diferită, de verificat manual",
        multiSameDay: "Intrări multiple în aceeași zi (a rămas ultimul rând din fișier)",
        docTypes: "Alte tipuri de document (informație)",
        more: (n: number) => `…și încă ${n}. Lista completă e în raportul CSV.`,
        columns: { row: "Rând", code: "Cod", date: "Data intrării", reason: "Motiv" },
        rowsLabel: (rows: string) => `rândurile ${rows}`,
        docType: (type: string, count: number) => `${type}: ${count} rânduri`,
      },
      recent: {
        title: "Importuri recente",
        empty: "Nu s-a făcut niciun import.",
        columns: {
          when: "Când",
          file: "Fișier",
          status: "Stare",
          result: "Rezultat",
          report: "Raport",
        },
        status: {
          previewed: "Previzualizat",
          queued: "În coadă",
          running: "Rulează",
          completed: "Terminat",
          failed: "Eșuat",
        } as Record<string, string>,
        result: (updated: number, unchanged: number) =>
          `${updated} actualizate, ${unchanged} neschimbate`,
        report: "Raport",
      },
      errors: {
        generic: "Importul nu a putut fi făcut. Încearcă din nou.",
        NIR_FILE_EMPTY: "Fișierul e gol.",
        NIR_FILE_TOO_LARGE: "Fișierul depășește 5 MB.",
        AUTH_FORBIDDEN: "Nu ai dreptul să imporți prețuri de achiziție.",
        AUTH_UNAUTHENTICATED: "Sesiunea a expirat. Autentifică-te din nou.",
        AUTH_RATE_LIMITED: "Prea multe încercări. Așteaptă puțin și încearcă din nou.",
        NIR_IMPORT_EXPIRED: "Previzualizarea a expirat. Încarcă din nou fișierul.",
        NIR_IMPORT_STATE: "Importul a fost deja confirmat sau nu mai poate fi confirmat.",
        NIR_IMPORT_NOT_FOUND: "Importul nu mai există.",
        NIR_IMPORT_QUEUE_UNAVAILABLE:
          "Coada de fundal nu răspunde. Importul nu a început; încarcă din nou fișierul.",
      } as Record<string, string>,
    },
    measureUnits: {
      title: "Unități de măsură",
      description:
        "Ce măsoară prețul și stocul produselor (bucată, metru, kilogram, litru …) și câte zecimale are voie cantitatea. Numele din SmartBill se folosește la importul stocului.",
      readOnly: "Poți vedea unitățile, dar nu le poți modifica.",
      defaultNote:
        "«buc» este unitatea implicită: un produs fără unitate aleasă se vinde la bucată. Nu poate fi dezactivată, nu își schimbă codul și rămâne fără zecimale.",
      create: "Unitate nouă",
      empty: "Nu există nicio unitate de măsură.",
      listLabel: "Lista unităților de măsură",
      columns: {
        name: "Nume",
        code: "Cod",
        symbol: "Simbol",
        decimals: "Zecimale",
        smartbill: "Nume în SmartBill",
        usage: "Folosită de",
        status: "Stare",
        actions: "Acțiuni",
      },
      decimalsValue: (n: number) =>
        n === 0 ? "fără zecimale" : n === 1 ? "1 zecimală" : `${n} zecimale`,
      usage: (products: number, variants: number) =>
        products + variants === 0
          ? "—"
          : [
              products > 0 ? (products === 1 ? "1 produs" : `${products} produse`) : null,
              variants > 0 ? (variants === 1 ? "1 variantă" : `${variants} variante`) : null,
            ]
              .filter(Boolean)
              .join(", "),
      noSmartbill: "—",
      status: { active: "Activă", inactive: "Dezactivată", default: "Implicită" },
      actions: {
        edit: (name: string) => `Editează unitatea ${name}`,
        editLabel: "Editează",
        deactivate: (name: string) => `Dezactivează unitatea ${name}`,
        deactivateLabel: "Dezactivează",
        activate: (name: string) => `Activează unitatea ${name}`,
        activateLabel: "Activează",
      },
      form: {
        createTitle: "Unitate nouă",
        editTitle: (name: string) => `Editează «${name}»`,
        code: "Cod",
        codeHelp:
          "Doar litere mici, cifre și «_», începe cu o literă (ex. palet, ml). Nu se mai schimbă după creare.",
        codeLocked: "Codul nu se mai schimbă după creare.",
        name: "Nume",
        symbol: "Simbol afișat lângă cantitate",
        symbolHelp: "Ex. mp, kg, buc: apare în coș și pe pagina produsului (82,5 mp).",
        decimals: "Zecimale permise la cantitate",
        decimalsHelp:
          "Cantitățile și pasul de vânzare pot avea cel mult atâtea zecimale. Zecimalele nu pot scădea sub ce folosesc deja produsele sau stocul.",
        decimalsLocked: "Unitatea implicită rămâne fără zecimale.",
        decimalsOption: (n: number) => (n === 0 ? "0 — numere întregi" : String(n)),
        smartbillName: "Numele în SmartBill",
        smartbillHelp: "Cum se numește unitatea în SmartBill (opțional, îl adaugi când îl știi).",
        save: "Salvează",
        saving: "Se salvează…",
        cancel: "Anulează",
        saved: "Salvat.",
        close: "Închide",
      },
      live: {
        created: (name: string) => `Unitatea ${name} a fost creată.`,
        updated: (name: string) => `Unitatea ${name} a fost salvată.`,
        activated: (name: string) => `Unitatea ${name} a fost activată.`,
        deactivated: (name: string) => `Unitatea ${name} a fost dezactivată.`,
      },
      errors: {
        generic: "Acțiunea a eșuat. Încearcă din nou.",
        codeRequired: "Codul e obligatoriu.",
        codeInvalid:
          "Codul poate conține doar litere mici, cifre și «_», începe cu o literă și are cel mult 30 de caractere.",
        nameRequired: "Numele e obligatoriu.",
        symbolRequired: "Simbolul e obligatoriu.",
        MEASURE_UNIT_NOT_FOUND: "Unitatea nu mai există. Reîncarcă pagina.",
        MEASURE_UNIT_CODE_CONFLICT: "Codul e deja folosit de altă unitate.",
        MEASURE_UNIT_CODE_IMMUTABLE: "Codul unei unități nu se schimbă după creare.",
        MEASURE_UNIT_DEFAULT_PROTECTED:
          "«buc» este unitatea implicită: nu poate fi dezactivată, nu i se schimbă codul și rămâne fără zecimale.",
        MEASURE_UNIT_DECIMALS_IN_USE:
          "Zecimalele nu pot scădea: produse sau stoc folosesc deja mai multe.",
        VALIDATION_ERROR: "Datele introduse nu sunt valide.",
        AUTH_FORBIDDEN: "Nu ai permisiunea pentru această acțiune.",
        AUDIT_WRITE_FAILED:
          "Acțiunea a fost executată, dar nu a putut fi înregistrată în jurnalul de audit.",
      },
    },
    /** Afișarea prețului pe unitate și pe pas (9b). PROVIZORIE: informativă, până la motorul de prețuri (Faza 8). */
    priceDisplay: {
      heading: "Cum se afișează prețul",
      note: "Afișare informativă: totalul comenzii îl calculează motorul de prețuri, o singură rotunjire pe linie. «≈» înseamnă că suma nu iese exactă în bani.",
      defaultUnit: "buc",
      /** Ce urmează după «/»: simbolul unității, sau pasul întreg cu denumirea lui */
      perUnit: (symbol: string) => symbol,
      perStep: (step: string, symbol: string, label: string | null) =>
        label ? `${label} de ${step} ${symbol}` : `${step} ${symbol}`,
      reference: (amount: string, per: string) => `${amount} / ${per}`,
      unitInfo: (amount: string, symbol: string, approx: boolean) =>
        `(${approx ? "≈ " : ""}${amount}/${symbol})`,
      stepPrice: (
        label: string | null,
        step: string,
        symbol: string,
        amount: string,
        exact: boolean,
      ) => {
        const name = label ? label.charAt(0).toUpperCase() + label.slice(1) : "Pas";
        return `${name} de ${step} ${symbol} ${exact ? "=" : "≈"} ${amount}`;
      },
      forVariant: (sku: string) => `Varianta ${sku}`,
      saleLabel: "Preț redus",
    },
    inventory: {
      stockActivation: {
        title: "Pornește gestionarea stocului din fișier",
        description:
          "Pornești gestionarea stocului pentru variantele din raportul SmartBill «Stoc la zi» și le dai cantitățile din același fișier, într-o singură tranzacție: nicio variantă nu apare «Indisponibilă» între pornire și cantități. Mai întâi se verifică fără nicio modificare, iar aplicarea e toată-sau-deloc. Produsele digitale și variantele oprite explicit pe variantă rămân neatinse.",
        back: "Înapoi la import",
        link: "Pornește gestionarea stocului",
        linkHint:
          "Pornește gestionarea stocului pentru variantele din raport, cu cantitățile din același fișier.",
        upload: {
          heading: "1. Fișierul",
          file: "Raportul SmartBill (.xls sau .xlsx)",
          help: (mb: number) =>
            `Cel mult ${mb} MB. Se citește doar prima foaie, fără formule. Fișierul nu se păstrează pe server.`,
        },
        counters: {
          heading: "Raportul verificării",
          products: "Produse care se pornesc",
          matched: "Variante potrivite (cu cantitatea din fișier)",
          zero: "Variante pornite cu stoc 0",
          alreadyManaged: "Deja gestionate (primesc doar cantitatea)",
          explicitOff: "Oprite explicit pe variantă (neatinse)",
          digital: "Digitale (neatinse)",
          unmatchedEligible: "Fără potrivire în fișier (negestionate)",
          unknown: "Coduri necunoscute",
          errors: "Erori",
          warnings: "Avertismente",
        },
        lists: {
          changes: "Ce se schimbă",
          matched: "Variante care pornesc cu cantitatea din fișier",
          zero: "Variante care pornesc cu stoc 0 (opțiunea bifată)",
          unmatched: "Variante negestionate fără potrivire în fișier",
          untouched: "Din fișier, dar lăsate neatinse",
          errors: "Erori (blochează aplicarea)",
          warnings: "Avertismente",
          unknown: "Coduri din fișier care nu există în catalog (nu se creează produse)",
          product: "Produs",
          level: "Nivel",
          variants: "Variante",
          sku: "SKU",
          row: "Rând",
          reason: "Motiv",
          message: "Mesaj",
          scope: {
            product: "Produs întreg",
            variant: "Doar varianta (suprascriere pe variantă)",
          } as Record<string, string>,
          reasons: {
            explicit_off: "oprită explicit pe variantă",
            digital: "produs digital",
          } as Record<string, string>,
        },
        option: {
          label: (count: number) =>
            `Pornește și cele ${count} ${count === 1 ? "variantă" : "variante"} fără potrivire în fișier, cu stoc 0`,
          hint: "Raportul SmartBill listează doar produsele cu stoc: o variantă lipsă din fișier poate fi, de fapt, la 0 în SmartBill, dar ar rămâne negestionată (afișată disponibilă). Nebifat implicit. Se aplică în aceeași tranzacție; digitalele și variantele oprite explicit rămân neatinse.",
        },
        apply: {
          button: "Pornește gestionarea",
          applying: "Se pornește…",
          dialogTitle: "Pornești gestionarea stocului?",
          dialogDescription:
            "Se schimbă bifele și se aplică cantitățile deodată. Dacă ceva nu merge, nu se schimbă nimic. Calea înapoi: oprești bifa de gestionare pe produs (nu șterge cantitățile).",
          summary: (products: number, variants: number, zero: number) =>
            `${products} ${products === 1 ? "produs" : products % 100 >= 1 && products % 100 <= 19 ? "produse" : "de produse"}, ` +
            `${variants} ${variants === 1 ? "variantă" : variants % 100 >= 1 && variants % 100 <= 19 ? "variante" : "de variante"} cu cantitatea din fișier` +
            (zero > 0
              ? `, ${zero} ${zero === 1 ? "variantă" : zero % 100 >= 1 && zero % 100 <= 19 ? "variante" : "de variante"} fără potrivire, cu stoc 0.`
              : "."),
          at: (when: string) => `Ora raportului: ${when}.`,
          confirm: "Pornește",
          cancel: "Renunță",
          close: "Închide",
        },
        result: {
          heading: "Gestionarea a fost pornită",
          enabled: (n: number) => `${n} ${n === 1 ? "variantă pornită" : "variante pornite"}`,
          products: (n: number) => `în ${n} ${n === 1 ? "produs" : "produse"}`,
          zero: (n: number) =>
            `${n} ${n === 1 ? "variantă pornită" : "variante pornite"} cu stoc 0`,
          again: "Încarcă alt raport",
          toStock: "Vezi stocul",
        },
      },
      stockImport: {
        title: "Import «stoc la zi» din SmartBill",
        description:
          "Încarci raportul «Stoc la zi» exportat din SmartBill (.xls sau .xlsx). Mai întâi se verifică fără nicio modificare; abia după ce vezi raportul îl aplici. Aplicarea e toată-sau-deloc: dacă ceva nu merge, nu se schimbă nimic.",
        open: "Import stoc la zi",
        activationLink: "Pornește gestionarea stocului",
        back: "Înapoi la Stoc",
        readOnly: "Poți vedea istoricul pozelor, dar nu poți încărca un raport.",
        upload: {
          heading: "1. Fișierul",
          file: "Raportul SmartBill (.xls sau .xlsx)",
          help: (mb: number) =>
            `Cel mult ${mb} MB. Se citește doar prima foaie, fără formule. Fișierul nu se păstrează pe server.`,
          check: "Verifică fișierul",
          checking: "Se verifică…",
          noFile: "Alege mai întâi un fișier.",
        },
        time: {
          heading: "2. Ora raportului",
          hint: "Raportul SmartBill are doar data, fără oră. Ora hotărăște ce ajustări manuale înlocuiește raportul și ce comenzi rămân angajate. Implicit este ora de acum.",
          date: "Data raportului (zz.ll.aaaa)",
          time: "Ora raportului (hh:mm)",
          zone: (zone: string) => `Ora magazinului (${zone}).`,
          recheck: "Verifică din nou cu această oră",
          changed: "Ora s-a schimbat: verifică din nou înainte de a aplica.",
          acknowledge: "Am verificat ora și vreau să continui",
          warningsHeading: "Avertismente despre oră",
          lastSnapshot: (when: string) => `Ultima sincronizare aplicată: ${when}.`,
          fileDate: (day: string) => `Data din raport: ${day}.`,
          noFileDate: "Raportul nu conține o dată.",
          errors: {
            dateRequired: "Data este obligatorie.",
            dateInvalid: "Scrie data așa: zz.ll.aaaa, de exemplu 28.10.2026.",
            timeRequired: "Ora este obligatorie.",
            timeInvalid: "Scrie ora așa: hh:mm, de exemplu 14:30.",
          },
        },
        warehouses: {
          heading: "3. Gestiunile citite",
          hint: "Doar gestiunile bifate se citesc; rândurile celorlalte se ignoră. Alegerea se păstrează în setări și o poate schimba oricine poate modifica stocul.",
          inFile: (name: string, rows: number) =>
            `${name} · ${rows} ${rows === 1 ? "rând" : "rânduri"}`,
          chosen: "Aleasă",
          notChosen: "Nealeasă",
          notInFile: "aleasă în setări, dar nu apare în fișier",
          none: "Nu am găsit nicio gestiune în fișier.",
          save: "Salvează gestiunile",
          saving: "Se salvează…",
          saved: "Gestiunile au fost salvate.",
          needed: "Alege cel puțin o gestiune, apoi salvează.",
          selected: (names: string) => `Citită acum: ${names}.`,
        },
        counters: {
          heading: "Raportul verificării",
          rows: "Rânduri în fișier",
          otherWarehouses: "Alte gestiuni (ignorate)",
          services: "Servicii (ignorate)",
          withoutQuantity: "Fără cantitate (ignorate)",
          matched: "Variante potrivite",
          changed: "Se schimbă",
          unchanged: "Neschimbate",
          unknown: "Coduri necunoscute",
          unmanaged: "Negestionate – nu se aplică",
          missing: "Lipsă din fișier",
          errors: "Erori",
          warnings: "Avertismente",
        },
        lists: {
          showing: (shown: number, total: number) =>
            shown < total ? `Se arată primele ${shown} din ${total}.` : `${total} în total.`,
          lines: "Variante care se actualizează",
          errors: "Erori (blochează aplicarea)",
          warnings: "Avertismente",
          unknown: "Coduri din fișier care nu există în catalog (nu se creează produse)",
          unmanaged:
            "Negestionate – nu se aplică (importul nu pornește gestionarea stocului; o pornești din produs)",
          missing: "Variante gestionate care lipsesc din fișier",
          row: "Rând",
          sku: "SKU",
          product: "Produs",
          fileQuantity: "În fișier",
          quantity: "De aplicat",
          current: "Acum",
          difference: "Diferență",
          noStock: "neinventariat",
          message: "Mesaj",
        },
        zero: {
          label: (count: number) =>
            `Pune pe 0 cele ${count} ${count === 1 ? "variantă lipsă" : "variante lipsă"} din fișier`,
          hint: "Fără această bifă, variantele lipsă din fișier rămân neatinse. Cu ea, stocul lor devine 0 prin aceeași poză.",
        },
        apply: {
          button: "Aplică raportul",
          applying: "Se aplică…",
          disabledErrors: "Raportul are erori: corectează fișierul și verifică din nou.",
          dialogTitle: "Aplici raportul de stoc?",
          dialogDescription:
            "Se aplică toate variantele deodată. Dacă ceva nu merge, nu se schimbă nimic.",
          summary: (changed: number, unchanged: number, zeroed: number) =>
            `${changed} ${changed === 1 ? "variantă se schimbă" : "variante se schimbă"}, ${unchanged} neschimbate` +
            (zeroed > 0 ? `, ${zeroed} puse pe 0.` : "."),
          at: (when: string) => `Ora raportului: ${when}.`,
          confirm: "Aplică",
          cancel: "Renunță",
          close: "Închide",
        },
        result: {
          heading: "Raportul a fost aplicat",
          applied: (n: number) =>
            `${n} ${n === 1 ? "variantă actualizată" : "variante actualizate"}.`,
          zeroed: (n: number) => `${n} ${n === 1 ? "variantă pusă pe 0" : "variante puse pe 0"}.`,
          mirrored: (n: number) =>
            `${n} ${n === 1 ? "angajare de comandă oglindită" : "angajări de comenzi oglindite"} de poză.`,
          again: "Încarcă alt raport",
          toStock: "Vezi stocul",
        },
        history: {
          heading: "Istoricul pozelor",
          empty: "Nicio poză aplicată încă.",
          takenAt: "Valabilă la",
          uploadedAt: "Aplicată la",
          file: "Fișier",
          by: "De către",
          result: "Rezultat",
          source: { import: "Import din fișier", api: "API" } as Record<string, string>,
          changed: (
            changed: number | null,
            unchanged: number | null,
            zeroed: number | null,
            enabled: number | null,
          ) =>
            changed === null || unchanged === null
              ? "—"
              : `${changed} schimbate, ${unchanged} neschimbate` +
                (zeroed ? `, ${zeroed} puse pe 0` : "") +
                (enabled ? `, ${enabled} pornite` : ""),
          label: "Istoricul pozelor SmartBill",
        },
        errors: {
          generic: "Importul nu a putut fi făcut. Încearcă din nou.",
          network: "Nu am putut trimite fișierul. Verifică conexiunea și încearcă din nou.",
          STOCK_IMPORT_PLAN_CHANGED:
            "Fișierul, setările sau stocul s-au schimbat de la verificare. Verifică din nou înainte de a aplica.",
          STOCK_IMPORT_NOT_NEWER:
            "Ora raportului nu este mai nouă decât a unei sincronizări deja aplicate. Nu s-a aplicat nimic.",
          STOCK_IMPORT_PLAN_HAS_ERRORS:
            "Raportul are erori. Corectează fișierul și verifică din nou. Nu s-a aplicat nimic.",
          STOCK_IMPORT_WAREHOUSE_REQUIRED: "Alege gestiunea SmartBill din care se citește stocul.",
          STOCK_IMPORT_TIME_NOT_ACKNOWLEDGED:
            "Ora raportului are avertismente: confirmă că ai verificat-o.",
          STOCK_IMPORT_TIME_INVALID: "Data și ora raportului nu sunt valide.",
          STOCK_IMPORT_ZERO_COUNT_MISMATCH:
            "Numărul variantelor lipsă din fișier s-a schimbat de la verificare. Verifică din nou.",
          STOCK_IMPORT_ZERO_NOT_CONFIRMED:
            "Punerea pe 0 a variantelor lipsă cere confirmare explicită.",
          STOCK_IMPORT_WAREHOUSES_INVALID: "Gestiunile alese nu sunt valide.",
          STOCK_ACTIVATION_COUNT_MISMATCH:
            "Numerele din previzualizare s-au schimbat. Verifică din nou înainte de a aplica.",
          STOCK_ACTIVATION_TOO_MANY:
            "Fișierul pornește prea multe variante deodată. Împarte raportul sau lasă variantele fără potrivire nepornite.",
          STOCK_ACTIVATION_NOT_APPLICABLE:
            "Pornirea nu se poate aplica: raportul are erori sau nu are nimic de pornit. Nu s-a aplicat nimic.",
          STOCK_ACTIVATION_NOTHING_TO_ENABLE:
            "Nu e nimic de pornit: variantele din fișier sunt deja gestionate sau neatinse.",
          STOCK_ACTIVATION_FAILED:
            "Pornirea gestionării stocului nu a putut fi făcută. Încearcă din nou.",
          STOCK_REPORT_FILE_TOO_LARGE: "Fișierul depășește mărimea maximă permisă.",
          AUTH_FORBIDDEN: "Nu ai permisiunea să modifici stocul.",
          AUTH_UNAUTHENTICATED: "Sesiunea a expirat. Autentifică-te din nou.",
          AUTH_RATE_LIMITED: "Prea multe încercări. Așteaptă puțin și încearcă din nou.",
          ORIGIN_INVALID: "Cererea nu a putut fi verificată. Reîncarcă pagina.",
        } as Record<string, string>,
      },
      title: "Stoc",
      description:
        "Cantitatea fizică, angajată și rezervată a fiecărei variante, disponibilul în unitate și în pași și restul nevandabil. Cantitatea fizică vine din sincronizarea cu SmartBill și din ajustările de aici.",
      readOnly: "Poți vedea stocul, dar nu îl poți modifica.",
      listLabel: "Stocul variantelor",
      empty: "Nicio variantă nu corespunde filtrelor.",
      noWarehouse: "Nu există niciun depozit configurat.",
      truncated: (max: number) =>
        `Căutarea a găsit mai mult de ${max} de variante; se arată primele. Precizează căutarea.`,
      resultCount: (n: number) =>
        n === 1
          ? "1 variantă"
          : n % 100 >= 1 && n % 100 <= 19
            ? `${n} variante`
            : `${n} de variante`,
      pagination: {
        label: "Paginare",
        page: (page: number, count: number) => `Pagina ${page} din ${count}`,
        previous: "Pagina anterioară",
        next: "Pagina următoare",
        pageNumber: (page: number) => `Pagina ${page}`,
        rowsPerPage: "Rânduri pe pagină",
      },
      /** Bara de stoc segmentată din Panou și din pagina Stoc: variantele gestionate, pe stare. */
      health: {
        label: "Starea stocului",
        inStock: "În stoc",
        /**
         * Restul segmentelor (Sub prag, Doar rest nevandabil, Epuizat) au cuvintele cardurilor din `lowStock.summary`.
         * Legenda de sub bară: baza numărătorii (doar variantele cu stoc gestionat).
         */
        managed: (n: number) => {
          const count = n.toLocaleString("ro-RO");
          if (n === 1) return `${count} variantă gestionată`;
          return n % 100 >= 1 && n % 100 <= 19
            ? `${count} variante gestionate`
            : `${count} de variante gestionate`;
        },
      },
      /** Etichetele eliminabile de sub bara de filtre. */
      activeFilters: {
        label: "Filtre active",
        search: "Căutare",
        kind: "Tip",
        state: "Stare",
        remove: (what: string) => `Elimină filtrul ${what}`,
      },
      filters: {
        label: "Filtre",
        search: "Caută după produs sau SKU",
        searchPlaceholder: "De exemplu: liner, bisulfat, SKU",
        kind: "Tip",
        state: "Stare",
        all: "Toate",
        lowOnly: "Doar stoc mic",
        apply: "Filtrează",
        reset: "Resetează",
        /** Acțiunea din starea goală (altă formulare decât «Resetează» din bară, ca numele legăturilor să rămână unice). */
        clearAll: "Șterge filtrele",
        kinds: { managed: "Gestionat", unmanaged: "Negestionat", digital: "Digital" },
      },
      warehouse: {
        label: "Depozit",
        hint: "Stocul afișat este al depozitului ales.",
      },
      states: {
        in_stock: "În stoc",
        limited: "Stoc limitat",
        on_order: "La comandă",
        unavailable: "Indisponibil",
      },
      stockStatus: { instock: "În stoc", outofstock: "Stoc epuizat", onbackorder: "La comandă" },
      listCell: {
        available: (quantity: string) => `Disponibil ${quantity}`,
        variants: (n: number, quantity: string) => `${n} variante · ${quantity}`,
        differentUnits: (n: number) => `${n} variante, unități diferite`,
        unmanaged: "Negestionat",
        digital: "Digital",
        notInventoried: "Neinventariat",
      },
      kind: {
        managed: "Gestionat",
        notInventoried: "Neinventariat",
        unmanaged: "Negestionat până la inventar",
        digital: "Digital, fără stoc",
      },
      details: {
        limited: (steps: string) => `mai sunt ${steps}`,
        leadTime: (days: string) => `termen ${days}`,
        remainderOnly: "a rămas doar un rest nevandabil",
        stepUnit: (symbol: string, step: string) => `${symbol} · pas ${step}`,
      },
      plural: {
        step: { one: "pas", few: "pași", many: "de pași" },
        day: { one: "zi", few: "zile", many: "de zile" },
        hour: { one: "oră", few: "ore", many: "de ore" },
      },
      columns: {
        product: "Produs",
        unit: "Unitate și pas",
        physical: "Fizică",
        committed: "Angajat",
        reserved: "Rezervat",
        available: "Disponibil",
        remainder: "Rest nevandabil",
        state: "Stare",
        actions: "Acțiuni",
      },
      cell: {
        none: "—",
        /** Data întreagă, pentru `title` (tooltip) și cititoare de ecran */
        asOf: (at: string) => `valabilă la ${at}`,
        /** Rândul scurt din celulă: «la 09.11, 09:43»; cuvântul «valabilă» e doar pentru cititoare de ecran */
        asOfShort: (at: string) => `la ${at}`,
        asOfPrefix: "valabilă",
        noSnapshot: "neimportat din SmartBill",
        noSnapshotShort: "neimportat",
        notInventoried: "neinventariat",
        manageHint: "Pornește gestionarea stocului din editorul produsului.",
        digitalHint: "Fără stoc",
        remainderNone: "—",
      },
      total: {
        label: "Total produs",
        different_units: "Variantele au unități diferite: nu se însumează.",
        no_managed: "Nicio variantă nu are stoc gestionat.",
      },
      /** Vederea «Stoc mic» a paginii Stoc (`?filtru=stoc-mic`): aceeași pagină, același filtru «Doar stoc mic», ordonat după urgență. */
      lowStock: {
        switchLabel: "Vedere",
        all: "Toate variantele",
        low: (n: number) => `Stoc mic (${n})`,
        heading: "Variante la stoc mic",
        hint: "Cele mai urgente sunt primele: epuizate, apoi cele cu doar un rest nevandabil, apoi cele sub prag.",
        summaryLabel: "Variante la stoc mic, pe motiv",
        summary: {
          out_of_stock: "Epuizat",
          remainder_only: "Doar rest nevandabil",
          below_threshold: "Sub prag",
        },
        reasons: {
          out_of_stock: "Epuizat",
          remainder_only: "Doar rest nevandabil",
          below_threshold: "Sub prag",
        },
        threshold: { own: "propriu", global: "setarea globală" },
        columns: {
          product: "Produs",
          available: "Disponibil",
          threshold: "Prag",
          reason: "Motiv",
          actions: "Acțiuni",
        },
        listLabel: "Variantele la stoc mic",
        empty: "Nicio variantă nu e la stoc mic.",
        /** Cardurile de numărători sunt legături: filtrează pe motiv; al doilea clic pe cel activ le arată din nou pe toate. */
        filterHint:
          "Alege un motiv ca să vezi doar acele variante; același clic o dată în plus le arată din nou pe toate.",
      },
      threshold: {
        button: "Prag",
        aria: (name: string) => `Setează pragul de stoc mic: ${name}`,
        title: (name: string) => `Prag stoc mic: ${name}`,
        current: (steps: string, origin: string) => `Acum: ${steps} (${origin}).`,
        label: "Prag de stoc mic (în pași)",
        help: (globalSteps: string) =>
          `Lasă gol ca să folosești setarea globală (acum ${globalSteps}). Varianta apare la «Stoc mic» când disponibilul coboară la acest număr de pași sau sub el; 0 înseamnă doar la epuizare.`,
        save: "Salvează",
        saving: "Se salvează…",
        cancel: "Renunță",
        close: "Închide",
        saved: (name: string, steps: string) => `Pragul pentru ${name} este acum ${steps}.`,
        savedGlobal: (name: string, globalSteps: string) =>
          `${name} folosește acum setarea globală (${globalSteps}).`,
        unchanged: "Pragul era deja acesta; nimic nu s-a schimbat.",
        errors: {
          invalid: "Scrie un număr întreg de pași (de exemplu 2), sau lasă gol.",
          decimal: "Pragul e în pași întregi: nu poate avea zecimale.",
          range: (max: number) => `Pragul poate fi între 0 și ${max} de pași.`,
          STOCK_NOT_MANAGED:
            "Produsul nu are stoc gestionat: pornește gestionarea stocului înainte să setezi pragul.",
          STOCK_VARIANT_NOT_FOUND: "Varianta nu mai există.",
          STOCK_NO_WAREHOUSE: "Depozitul nu există.",
          generic: "Pragul nu a putut fi salvat. Încearcă din nou.",
        },
      },
      actions: {
        adjust: "Ajustează",
        adjustAria: (name: string) => `Ajustează stocul: ${name}`,
        history: "Istoric",
        historyAria: (name: string) => `Istoricul stocului: ${name}`,
      },
      banner: {
        label: "Prospețimea stocului",
        /** Pastila de stare (La zi / Neactualizat / Neimportat): aceleași cuvinte în banner și în cardul din Panou. */
        status: { fresh: "La zi", stale: "Neactualizat", never: "Neimportat", none: "Fără stoc" },
        fresh: (age: string) => `Actualizat ${age}.`,
        stale: (age: string) => `Ultima actualizare: ${age}. Cantitățile pot fi depășite.`,
        never:
          "Stocul nu a fost încă importat din SmartBill. Cantitățile afișate sunt cele introduse manual.",
        none: "Nu există încă stoc gestionat în acest depozit.",
        age: {
          lessThanHour: "acum mai puțin de o oră",
          hours: (hours: string) => `acum ${hours}`,
          days: (days: string) => `acum ${days}`,
        },
      },
      warnings: {
        title: "Atenție",
        effective_before_snapshot: (asOf: string) =>
          `Ora efectivă este dinaintea ultimei actualizări din SmartBill (${asOf}). Dacă evenimentul era deja în SmartBill la acea actualizare, va fi scăzut de două ori până la actualizarea următoare.`,
        effective_before_snapshot_unknown:
          "Ora efectivă este dinaintea ultimei actualizări din SmartBill. Dacă evenimentul era deja în SmartBill la acea actualizare, va fi scăzut de două ori până la actualizarea următoare.",
        below_commitments:
          "Stocul fizic a coborât sub cantitatea angajată și rezervată: disponibilul este acum 0.",
      },
      adjust: {
        title: (name: string) => `Ajustează stocul: ${name}`,
        current: (quantity: string) => `Stoc fizic acum: ${quantity}`,
        reason: "Motiv",
        reasonPlaceholder: "Alege motivul",
        direction: "Sens",
        add: "Adaugă",
        subtract: "Scade",
        amount: "Cantitate",
        amountHelp: (symbol: string, decimals: number) =>
          decimals === 0
            ? `În ${symbol}, număr întreg.`
            : `În ${symbol}, cu cel mult ${decimals} ${decimals === 1 ? "zecimală" : "zecimale"} (cu virgulă).`,
        date: "Data efectivă (zz.ll.aaaa)",
        time: "Ora efectivă (hh:mm)",
        timeHelp: (zone: string) =>
          `Când s-a petrecut cu adevărat evenimentul, în ora magazinului (${zone}). Implicit: acum.`,
        note: "Text (obligatoriu)",
        noteHelp: "Scrie pe scurt ce s-a întâmplat, de exemplu: bon 123 sau recepție factura 45.",
        cancel: "Renunță",
        save: "Salvează ajustarea",
        saving: "Se salvează…",
        close: "Închide",
        saved: (name: string, before: string, after: string) =>
          `Stoc ajustat pentru ${name}: ${before} → ${after}.`,
        errors: {
          reasonRequired: "Alege un motiv.",
          amountRequired: "Cantitatea e obligatorie.",
          amountInvalid:
            "Scrie un număr, de exemplu 3 sau 2,5 (fără semn: sensul se alege separat).",
          amountZero: "Cantitatea trebuie să fie mai mare decât zero.",
          amountDecimals: (symbol: string, decimals: number) =>
            decimals === 0
              ? `Unitatea «${symbol}» nu are zecimale: scrie un număr întreg.`
              : `Unitatea «${symbol}» are cel mult ${decimals} ${decimals === 1 ? "zecimală" : "zecimale"}.`,
          dateRequired: "Data este obligatorie.",
          dateInvalid: "Scrie data așa: zz.ll.aaaa, de exemplu 23.10.2026.",
          timeRequired: "Ora este obligatorie.",
          timeInvalid: "Scrie ora așa: hh:mm, de exemplu 14:30.",
          future: "Ora efectivă nu poate fi în viitor.",
          noteRequired: "Textul este obligatoriu.",
          noteTooLong: (max: number) => `Textul are cel mult ${max} de caractere.`,
          generic: "Ajustarea nu a putut fi salvată. Încearcă din nou.",
          STOCK_ADJUSTMENT_BELOW_ZERO:
            "Stocul nu poate deveni negativ: ajustarea scade mai mult decât există.",
          STOCK_ADJUSTMENT_WRONG_SIGN: "Sensul ajustării nu se potrivește cu motivul ales.",
          STOCK_ADJUSTMENT_PRECISION: "Cantitatea are mai multe zecimale decât permite unitatea.",
          STOCK_ADJUSTMENT_FUTURE: "Ora efectivă nu poate fi în viitor.",
          STOCK_ADJUSTMENT_OVERFLOW:
            "Ajustarea depășește cantitatea maximă care se poate ține în stoc.",
          STOCK_NOT_MANAGED:
            "Produsul nu are stoc gestionat: pornește gestionarea stocului din editorul produsului.",
          STOCK_VARIANT_NOT_FOUND: "Varianta nu mai există.",
          AUTH_FORBIDDEN: "Nu ai permisiunea să modifici stocul.",
          VALIDATION_ERROR: "Datele introduse nu sunt valide.",
          AUDIT_WRITE_FAILED:
            "Ajustarea a fost salvată, dar nu a putut fi înregistrată în jurnalul de audit.",
        },
      },
      transfer: {
        title: (name: string) => `Transferă stoc: ${name}`,
        open: "Transferă",
        openAria: (name: string) => `Transferă stoc: ${name}`,
        source: (name: string) => `Din depozitul «${name}»`,
        available: (quantity: string, steps: string) =>
          `Disponibil în depozitul sursă: ${quantity} (= ${steps})`,
        availableHelp:
          "Se mută doar marfa disponibilă; cea rezervată sau angajată rămâne în depozitul sursă.",
        step: (step: string) =>
          `Pas de vânzare: ${step}. Cantitatea trebuie să fie multiplu al pasului.`,
        destination: "Depozit destinație",
        destinationPlaceholder: "Alege depozitul",
        amount: "Cantitate",
        amountHelp: (symbol: string, decimals: number) =>
          decimals === 0
            ? `În ${symbol}, număr întreg.`
            : `În ${symbol}, cu cel mult ${decimals} ${decimals === 1 ? "zecimală" : "zecimale"} (cu virgulă).`,
        note: "Text (opțional)",
        noteHelp: "De exemplu: marfă pentru raftul din magazin.",
        cancel: "Renunță",
        submit: "Transferă",
        submitting: "Se transferă…",
        close: "Închide",
        saved: (quantity: string, from: string, to: string) =>
          `Am mutat ${quantity} din «${from}» în «${to}».`,
        warningsTitle: "De știut",
        errors: {
          destinationRequired: "Alege depozitul destinație.",
          amountRequired: "Cantitatea e obligatorie.",
          amountInvalid: "Scrie un număr, de exemplu 3 sau 2,5.",
          amountZero: "Cantitatea trebuie să fie mai mare decât zero.",
          amountDecimals: (symbol: string, decimals: number) =>
            decimals === 0
              ? `Unitatea «${symbol}» nu are zecimale: scrie un număr întreg.`
              : `Unitatea «${symbol}» are cel mult ${decimals} ${decimals === 1 ? "zecimală" : "zecimale"}.`,
          noteTooLong: (max: number) => `Textul are cel mult ${max} de caractere.`,
          generic: "Transferul nu a putut fi făcut. Încearcă din nou.",
          FEATURE_DISABLED: "Funcționalitatea «Multi-depozit» este oprită. Reîncarcă pagina.",
          STOCK_TRANSFER_SAME_WAREHOUSE:
            "Depozitul sursă și cel destinație trebuie să fie diferite.",
          STOCK_TRANSFER_WAREHOUSE_INACTIVE:
            "Unul dintre depozite a fost dezactivat. Reîncarcă pagina și alege alt depozit.",
          STOCK_TRANSFER_QUANTITY_INVALID: "Cantitatea trebuie să fie mai mare decât zero.",
          STOCK_TRANSFER_AMBIGUOUS_QUANTITY:
            "Scrie cantitatea cu virgulă pentru zecimale (de exemplu 1,5) și fără separator de mii.",
          STOCK_TRANSFER_PRECISION: "Cantitatea are mai multe zecimale decât permite unitatea.",
          STOCK_TRANSFER_INSUFFICIENT:
            "Stoc disponibil insuficient în depozitul sursă. Mută cel mult cât arată «Disponibil»: marfa rezervată sau angajată nu se mută.",
          STOCK_TRANSFER_OVERFLOW:
            "Transferul depășește cantitatea maximă care se poate ține în stoc în depozitul destinație.",
          QUANTITY_NOT_MULTIPLE_OF_STEP:
            "Cantitatea trebuie să fie un multiplu al pasului de vânzare.",
          STOCK_NOT_MANAGED: "Produsul nu are stoc gestionat: nu există nimic de transferat.",
          STOCK_VARIANT_NOT_FOUND: "Varianta nu mai există.",
          STOCK_NO_WAREHOUSE: "Unul dintre depozite nu mai există. Reîncarcă pagina.",
          AUTH_FORBIDDEN: "Nu ai permisiunea să transferi stoc.",
          VALIDATION_ERROR: "Datele introduse nu sunt valide.",
          AUDIT_WRITE_FAILED:
            "Transferul a fost făcut, dar nu a putut fi înregistrat în jurnalul de audit.",
        },
      },
      history: {
        title: (name: string) => `Istoric stoc: ${name}`,
        back: "Înapoi la stoc",
        warehouse: (name: string) => `Depozit: ${name}`,
        breadcrumb: "Istoric",
        listLabel: "Istoricul mișcărilor",
        immutable: "Istoricul nu se poate modifica sau șterge.",
        empty: "Nu există nicio mișcare pentru această variantă.",
        notFound: "Varianta nu a fost găsită.",
        summary: {
          sku: "SKU",
          unit: "Unitate",
          physical: "Fizică",
          committed: "Angajat",
          reserved: "Rezervat",
          available: "Disponibil",
        },
        columns: {
          effectiveAt: "Ora efectivă",
          kind: "Tip",
          reason: "Motiv",
          note: "Text",
          deltaPhysical: "Variație fizic",
          deltaCommitted: "Variație angajat",
          physicalAfter: "Fizic după",
          committedAfter: "Angajat după",
          actor: "Autor",
          reference: "Referință",
        },
        kinds: {
          adjustment: "Ajustare",
          snapshot: "Sincronizare SmartBill",
          commit: "Angajare",
          release: "Eliberare",
          mirror: "Oglindire",
          transfer_in: "Transfer intrare",
          transfer_out: "Transfer ieșire",
        },
        system: "sistem",
        recordedAt: (at: string) => `înregistrat la ${at}`,
      },
    },
    products: {
      title: "Produse",
      description: "Lista produselor magazinului: caută, filtrează și modifică direct din listă.",
      readOnly: "Poți vedea produsele, dar nu le poți modifica.",
      contentOnly:
        "Poți edita titlul produselor. Prețul, starea, stocul și restul câmpurilor cer permisiunea de gestionare a produselor.",
      search: {
        label: "Caută produse",
        placeholder: "Titlu, SKU, EAN sau cod producător",
        submit: "Caută",
        reset: "Resetează filtrele",
      },
      activeFilters: {
        label: "Filtre active",
        search: "Căutare",
        remove: (what: string) => `Elimină filtrul ${what}`,
      },
      /** Indicatorul «produse fără preț NIR» (Faza 15; doar cu `products.cost.view`). */
      nirMissing: {
        note: (n: number) =>
          `${n === 1 ? "1 produs nu are" : `${n} produse nu au`} preț NIR pe toate variantele: partenerii îl cumpără la prețul public.`,
        action: "Arată-le",
      },
      filters: {
        category: "Categorie",
        brand: "Brand",
        status: "Stare",
        shipping: "Clasă de livrare",
        stock: "Stoc",
        missingNir: "Fără preț NIR",
        sort: "Sortare",
        perPage: "Pe pagină",
        all: "Toate",
        clearAll: "Șterge filtrele",
        toggle: (n: number) => `Filtre (${n})`,
      },
      statuses: { draft: "Ciornă", active: "Activ", archived: "Arhivat" },
      shipping: { standard: "Standard", oversized: "Supradimensionat", pallet: "Paletizat" },
      stock: { instock: "În stoc", outofstock: "Stoc epuizat", onbackorder: "La comandă" },
      sorts: {
        updated_desc: "Cele mai recente",
        title_asc: "Titlu A–Z",
        title_desc: "Titlu Z–A",
        status_asc: "După stare",
      },
      total: produse,
      empty: "Nu există încă niciun produs.",
      emptyFiltered: "Niciun produs nu corespunde căutării sau filtrelor.",
      table: {
        label: "Lista produselor",
        select: (name: string) => `Selectează ${name}`,
        selectPage: "Selectează toate produsele din pagină",
        image: "Imagine",
        product: "Produs",
        sku: "SKU",
        price: "Preț",
        status: "Stare",
        stock: "Stoc",
        shipping: "Livrare",
        brand: "Brand",
        updated: "Modificat",
        actions: "Acțiuni",
        variants: (n: number) => variante(n),
        noImage: "Fără imagine",
        noVariants: "Fără variante",
        managedStock: "Stoc gestionat",
      },
      pagination: {
        label: "Paginare",
        previous: "Pagina anterioară",
        next: "Pagina următoare",
        pageOf: (page: number, count: number) => `Pagina ${page} din ${count}`,
        pageNumber: (page: number) => `Pagina ${page}`,
        rowsPerPage: "Rânduri pe pagină",
      },
      inline: {
        edit: (what: string, name: string) => `Editează ${what} pentru ${name}`,
        title: "titlul",
        status: "starea",
        stock: "stocul",
        price: "prețul",
        save: "Salvează",
        cancel: "Anulează",
        saved: (name: string) => `${name}: salvat.`,
        priceLabel: "Preț (lei, cu TVA)",
        priceInvalid: "Introdu o sumă validă, cu cel mult 2 zecimale (ex. 199,50).",
        singleVariantOnly: "Prețul se editează pe variante",
      },
      bulk: {
        region: "Acțiuni în masă",
        selected: (n: number) => `${produse(n)} ${n === 1 ? "selectat" : "selectate"}`,
        clear: "Deselectează tot",
        limit: (max: number) => `Cel mult ${max} produse per acțiune.`,
        overLimit: (max: number) => `Ai selectat prea multe produse (maximum ${max}).`,
        action: "Acțiune",
        choose: "— Alege acțiunea —",
        actions: {
          status: "Schimbă starea",
          shippingClass: "Schimbă clasa de livrare",
          stockStatus: "Schimbă starea stocului",
          brand: "Schimbă brandul",
          addCategory: "Adaugă într-o categorie",
          priceAdjust: "Ajustează prețul cu un procent",
        },
        value: "Valoare",
        noBrand: "— Fără brand —",
        percent: "Procent (de ex. 10 pentru +10%, -5 pentru -5%)",
        percentInvalid: "Introdu un procent între -90 și 300.",
        apply: "Aplică…",
        confirmTitle: (n: number) => `Aplici modificarea la ${produse(n)}?`,
        confirmDescription:
          "Modificarea se aplică tuturor produselor selectate sau niciunuia. Acțiunea se înregistrează în jurnalul de audit.",
        summary: {
          status: (v: string) => `Starea devine: ${v}`,
          shippingClass: (v: string) => `Clasa de livrare devine: ${v}`,
          stockStatus: (v: string) => `Starea stocului devine: ${v}`,
          brand: (v: string) => `Brandul devine: ${v}`,
          addCategory: (v: string) => `Se adaugă în categoria: ${v}`,
          priceAdjust: (pct: string) =>
            `Prețurile (și promoțiile) se ajustează cu ${pct}%. Prețul de achiziție nu se modifică.`,
        },
        confirm: "Confirm și aplic",
        applying: "Se aplică…",
        cancel: "Anulează",
        close: "Închide",
        done: (n: number) => `${n === 1 ? "Modificat" : "Modificate"}: ${produse(n)}.`,
      },
      views: {
        label: "Vedere",
        active: "Produse",
        deleted: "Coș de gunoi",
        deletedNote:
          "Produsele din coșul de gunoi nu apar în magazin și nu se pot edita. Le poți restaura, sau le poți șterge definitiv (ireversibil).",
        deletedAt: (date: string) => `Șters la ${date}`,
        emptyDeleted: "Coșul de gunoi e gol.",
        emptyDeletedFiltered: "Niciun produs din coșul de gunoi nu corespunde căutării.",
      },
      lifecycle: {
        group: "Ciclul de viață",
        duplicate: "Duplică",
        duplicateFor: (name: string) => `Duplică produsul ${name}`,
        duplicating: "Se duplică…",
        duplicated: (title: string) => `Copia „${title}” a fost creată ca ciornă.`,
        duplicatedNotes: (documents: number) =>
          documents > 0
            ? `Documentele (${documents}) NU s-au copiat: sunt specifice modelului. Nici prețul de achiziție, stocul, EAN-ul, clasa energetică și linkul EPREL nu se copiază.`
            : "Prețul de achiziție, stocul, EAN-ul, clasa energetică și linkul EPREL nu se copiază.",
        actions: {
          archive: "Arhivează",
          unarchive: "Dezarhivează",
          delete: "Mută în coșul de gunoi",
          restore: "Restaurează",
          purge: "Șterge definitiv…",
        },
        confirm: {
          title: (action: string, n: number) =>
            `${action}: ${n} ${n === 1 ? "produs" : "produse"}?`,
          archive:
            "Produsele arhivate dispar din magazin și de pe canalele de vânzare, dar rămân în admin (filtru „Arhivat”). Le poți dezarhiva oricând; revin ca ciornă.",
          unarchive: "Produsele revin ca ciornă (nu apar în magazin până nu le activezi explicit).",
          delete:
            "Produsele ies din magazin și din lista de produse și merg în coșul de gunoi. Adresa și codurile (SKU) rămân rezervate. Le poți restaura oricând; revin cu starea pe care o aveau.",
          restore:
            "Produsele revin în lista de produse, cu starea pe care o aveau înainte de ștergere (un produs activ reapare în magazin).",
          allOrNothing:
            "Acțiunea se aplică tuturor produselor selectate sau niciunuia și se înregistrează în jurnalul de audit.",
          cancel: "Anulează",
          apply: "Confirm",
          applying: "Se aplică…",
          close: "Închide",
        },
        done: {
          archive: (n: number) => `${n === 1 ? "Arhivat" : "Arhivate"}: ${produse(n)}.`,
          unarchive: (n: number) => `${n === 1 ? "Dezarhivat" : "Dezarhivate"}: ${produse(n)}.`,
          delete: (n: number) => `Mutate în coșul de gunoi: ${produse(n)}.`,
          restore: (n: number) => `${n === 1 ? "Restaurat" : "Restaurate"}: ${produse(n)}.`,
          purge: (name: string) => `Produsul „${name}” a fost șters definitiv.`,
        },
        purge: {
          title: (name: string) => `Ștergi definitiv „${name}”?`,
          description:
            "Ștergerea definitivă nu se poate anula. Produsul trebuie să fie în coșul de gunoi.",
          loading: "Se calculează ce se șterge…",
          willDelete: "Se șterg odată cu produsul:",
          line: {
            variants: (n: number) => variante(n),
            media: (n: number) => `${n} legături cu imagini (fișierele din bibliotecă rămân)`,
            documents: (n: number) => `${n} documente (fișierele se șterg din stocare)`,
            attributes: (n: number) => `${n} valori de atribute`,
            categories: (n: number) => `${n} asocieri cu categorii`,
            relations: (n: number) => `${n} relații cu alte produse`,
            relatedBy: (n: number) => `${n} relații ale altor produse către acesta`,
            collections: (n: number) => `${n} apartenențe la colecții`,
            channelListings: (n: number) => `${n} oferte de canal (neactive)`,
          },
          diagrams: "Fișe explodate la care e asociat (asocierea dispare, fișa rămâne):",
          hotspots:
            "Hotspot-uri care rămân în fișă, dar FĂRĂ produs (se văd ca „fără produs” în editorul fișei):",
          hotspotLine: (diagram: string, number: number) => `${diagram}, hotspot ${number}`,
          blocked: (n: number) =>
            `Nu poți șterge definitiv: produsul are ${n} oferte active sau în așteptare pe canale de vânzare. Retrage-le întâi.`,
          confirmLabel: (slug: string) => `Scrie adresa produsului (${slug}) pentru confirmare`,
          confirmHelp:
            "Ștergerea definitivă cere adresa exactă a produsului, ca să nu se facă din greșeală.",
          submit: "Șterge definitiv",
          submitting: "Se șterge…",
          cancel: "Anulează",
          close: "Închide",
        },
      },
      editor: {
        newButton: "Produs nou",
        copyNote:
          "Acesta e o copie: codurile (SKU) marcate „-COPIE” sunt generate automat. Completează-le în tabul Prețuri sau Variante, apoi completează EAN-ul, documentele, clasa energetică și linkul EPREL, specifice acestui model.",
        deletedNote: "Produsul e în coșul de gunoi.",
        open: "Deschide",
        breadcrumbEdit: "Editare produs",
        createTitle: "Produs nou",
        createDescription:
          "Completează datele de bază. Imaginile, descrierea și SEO le adaugi imediat după creare.",
        editTitle: (name: string) => `Produs: ${name}`,
        back: "Înapoi la lista de produse",
        editLink: (name: string) => `Deschide produsul ${name}`,
        created: "Produsul a fost creat. Completează restul datelor în taburile de mai jos.",
        notices: {
          contentOnly:
            "Poți edita doar conținutul produsului (titlu, descriere, imagini, SEO). Prețul, stocul, livrarea, starea, brandul și categoriile sunt doar pentru citire.",
          readOnly: "Poți vedea produsul, dar nu îl poți modifica.",
        },
        tabsLabel: "Secțiunile produsului",
        tabs: {
          general: "General",
          pricing: "Prețuri",
          sale: "Unitate și pas",
          stock: "Stoc",
          categories: "Categorii",
          media: "Media",
          seo: "SEO",
          variants: "Variante",
          attributes: "Atribute",
          related: "Asociate",
          documents: "Documente",
          digital: "Conținut digital",
          conformity: "Conformitate",
          spareParts: "Piese de schimb",
        },
        unsavedMark: "modificări nesalvate",
        unsavedConfirm: "Ai modificări nesalvate. Dacă ieși acum, le pierzi. Ieși din pagină?",
        unsavedTitle: "Modificări nesalvate",
        unsavedStay: "Rămân pe pagină",
        unsavedLeave: "Ies fără să salvez",
        unsavedClose: "Închide",
        common: {
          save: "Salvează",
          saving: "Se salvează…",
          saved: "Modificările au fost salvate.",
          unchanged: "Nu ai modificat nimic.",
          readOnlyTab: "Acest tab e doar pentru citire cu permisiunile tale.",
          formError: "Nu am putut salva. Verifică câmpurile marcate.",
          required: "obligatoriu",
          generic: "Salvarea a eșuat. Încearcă din nou.",
          none: "— Niciuna —",
        },
        sale: {
          heading: "Unitate și pas de vânzare",
          intro:
            "Alege în ce se vinde produsul. Cantitatea comandată este mereu un multiplu exact al pasului de vânzare.",
          unit: "Unitate de măsură",
          unitHelp:
            "Fără alegere, produsul se vinde la bucată. Unitățile se gestionează în «Unități de măsură».",
          unitDefault: (name: string, symbol: string) => `${name} (${symbol}) — implicită`,
          unitOption: (name: string, symbol: string) => `${name} (${symbol})`,
          unitInactive: "dezactivată",
          priceBasis: "Prețul introdus la variante este",
          basisUnit: (symbol: string) => `pe unitate (lei / ${symbol})`,
          basisStep: "pe pas (prețul unui ambalaj întreg)",
          basisHelp:
            "Ex.: linerul la 87,35 lei/mp e «pe unitate»; sacul de 25 kg la 120 lei e «pe pas».",
          step: "Pas de vânzare",
          stepHelp: (symbol: string, decimals: number) =>
            `În ${symbol}, cu cel mult ${decimals} ${decimals === 1 ? "zecimală" : "zecimale"} (ex. 2,03). Gol = o unitate.`,
          minSteps: "Cantitate minimă (în pași)",
          minHelp: "Gol = un pas.",
          stepLabel: "Denumirea pasului",
          stepLabelHelp:
            "Cum se numește un pas întreg: sac, rolă, cutie. Apare în preț (ex. «120,00 lei / sac de 25 kg»). Gol = fără denumire.",
          showStepPrice:
            "Arată și prețul unui pas pe pagina produsului (ex. «Rola de 41,25 mp ≈ …»)",
          preview: "Se poate comanda",
          previewList: (values: string[], symbol: string) => `${values.join(" · ")} … ${symbol}`,
          previewMin: (quantity: string, symbol: string) => `Minimum: ${quantity} ${symbol}`,
          errors: {
            stepInvalid: "Introdu un număr valid, cu virgulă (ex. 2,03).",
            stepDecimals: (n: number) =>
              n === 0
                ? "Unitatea aleasă nu admite zecimale: introdu un număr întreg."
                : `Pasul poate avea cel mult ${n} ${n === 1 ? "zecimală" : "zecimale"} la această unitate.`,
            stepPositive: "Pasul trebuie să fie mai mare decât zero.",
            stepTooBig: "Pasul este prea mare (cel mult 214.748 de unități).",
            minInvalid: "Introdu un număr întreg de pași, cel puțin 1.",
            labelTooLong: "Denumirea poate avea cel mult 30 de caractere.",
            ratioInvalid: "Introdu raportul ca număr pozitiv, cu cel mult 4 zecimale (ex. 41,25).",
            ratioMissing: "Introdu raportul: câte unități ale magazinului are o unitate SmartBill.",
          },
        },
        general: {
          sections: {
            basics: "Date de bază",
            description: "Descrierea produsului",
            classification: "Clasificare și livrare",
          },
          title: "Titlu",
          titleRequired: "Titlul e obligatoriu.",
          subtitle: "Subtitlu",
          slug: "Adresă (slug)",
          slugHelp:
            "Partea din link: litere mici, cifre și cratime. Dacă o schimbi, linkul vechi al produsului nu mai funcționează.",
          slugCheck: "Verifică adresa",
          slugChecking: "Se verifică…",
          slugInvalid: "Adresa poate conține doar litere mici, cifre și cratime.",
          description: "Descriere",
          descriptionHelp:
            "Formatează descrierea ca într-un editor de text (titluri, liste, tabele, linkuri, imagini). Orice cod periculos se elimină automat la salvare.",
          editor: {
            toolbarLabel: "Formatarea descrierii",
            contentLabel: "Descriere",
            loading: "Se încarcă editorul…",
            format: {
              label: "Format text",
              paragraph: "Paragraf",
              h2: "Titlu 2",
              h3: "Titlu 3",
              h4: "Titlu 4",
            },
            bold: "Aldin",
            italic: "Cursiv",
            underline: "Subliniat",
            strike: "Tăiat",
            superscript: "Exponent",
            subscript: "Indice",
            bulletList: "Listă cu buline",
            orderedList: "Listă numerotată",
            blockquote: "Citat",
            rule: "Linie despărțitoare",
            link: "Link",
            unlink: "Elimină linkul",
            table: "Tabel",
            image: "Imagine din bibliotecă",
            undo: "Anulează",
            redo: "Refă",
            clear: "Șterge formatarea",
            imageAlt: "Text alternativ al imaginii",
            imageFailed: "Imaginea nu a putut fi încărcată în editor. Încearcă din nou.",
            tableTools: {
              label: "Unelte tabel",
              addRow: "Adaugă rând dedesubt",
              addColumn: "Adaugă coloană la dreapta",
              deleteRow: "Șterge rândul",
              deleteColumn: "Șterge coloana",
              toggleHeader: "Rând de antet",
              deleteTable: "Șterge tabelul",
            },
            linkDialog: {
              title: "Adaugă link",
              url: "Adresa linkului",
              help: "https://…, mailto:, tel: sau o cale care începe cu /",
              apply: "Aplică",
              cancel: "Anulează",
              close: "Închide",
              invalid:
                "Adresa nu e acceptată. Folosește http(s), mailto:, tel: sau o cale care începe cu /.",
            },
            tableDialog: {
              title: "Inserează un tabel",
              rows: "Rânduri",
              columns: "Coloane",
              header: "Primul rând e antet",
              insert: "Inserează",
              cancel: "Anulează",
              close: "Închide",
              invalid: "Alege un număr între 1 și 20.",
            },
            imagePickerTitle: "Alege imaginea pentru descriere",
          },
          preview: {
            title: "Previzualizare",
            help: "Așa se vede descrierea salvată pe pagina produsului din magazin. Se actualizează după „Salvează”.",
          },
          status: "Stare",
          statusHelp: "Doar produsele „Activ” apar în magazin.",
          brand: "Brand",
          noBrand: "— Fără brand —",
          shipping: "Clasă de livrare",
          requiresInstallation: "Necesită montaj",
          excludeFromGroupDiscount: "Exclus de la discountul pe grupuri de clienți",
        },
        pricing: {
          heading: "Preț și promoție",
          vatRate: (rate: string) => `TVA: ${rate}% (din setările magazinului).`,
          sku: "SKU (cod intern)",
          skuRequired: "SKU-ul e obligatoriu.",
          price: "Preț (lei, cu TVA)",
          priceHelp: "Prețul pe care îl vede clientul. TVA-ul se extrage din el pentru factură.",
          priceInvalid: "Introdu o sumă validă, cu cel mult 2 zecimale (ex. 199,50).",
          vatPreview: (net: string, rate: string) => `Fără TVA (${rate}%): ${net}`,
          salePrice: "Preț redus (lei, cu TVA)",
          salePriceHelp: "Gol = fără promoție.",
          saleAbovePrice: "Prețul redus nu poate depăși prețul întreg.",
          saleStarts: "Promoția începe",
          saleEnds: "Promoția se termină",
          saleWindowHelp: (zone: string) => `Ora magazinului (${zone}). Gol = fără limită.`,
          windowOrder: "Promoția se termină înainte să înceapă.",
          windowInvalid: "Data sau ora nu e validă.",
          ean: "EAN (cod de bare)",
          eanInvalid: "EAN-ul are 8–14 cifre.",
          warranty: "Garanție (luni)",
          warrantyHelp: (months: string) =>
            `Gol = la activare se aplică garanția implicită a magazinului (${months} luni).`,
          warrantyInvalid: "Introdu un număr întreg de luni, între 0 și 240.",
          multiVariant: (n: number) =>
            `Produsul are ${n} variante: prețurile se editează pe fiecare variantă, în tabul Variante. Aici le vezi doar pentru citire.`,
          variantsTable: "Variantele produsului",
          variantSku: "SKU",
          variantPrice: "Preț",
          variantSale: "Preț redus",
        },
        purchase: {
          heading: "Preț de achiziție (NIR, fără TVA)",
          description:
            "Vizibil doar pentru cine are permisiunea. Nu apare în magazin, în feed-uri sau în exporturi publice. Ultimul preț de intrare devine prețul de achiziție al variantei.",
          amount: "Preț de achiziție (lei, fără TVA)",
          date: "Data intrării (NIR)",
          save: "Salvează prețul de achiziție",
          readOnly: "Ai voie să vezi prețul de achiziție, dar nu să îl modifici.",
          variant: (sku: string) => `Varianta ${sku}`,
          history: "Istoric intrări",
          historyEmpty: "Nicio intrare înregistrată.",
          historyDate: "Data",
          historyAmount: "Preț (lei, fără TVA)",
          historySource: "Sursa",
          sources: { manual: "Manual", import: "Import" },
          saved: "Prețul de achiziție a fost salvat.",
          savedHistoryOnly:
            "Intrarea a fost înregistrată în istoric, dar are o dată mai veche decât ultima: prețul curent nu s-a schimbat.",
          invalid: "Introdu o sumă validă (cel mult 2 zecimale) și o dată corectă.",
          forbidden: "Nu ai permisiunea să modifici prețul de achiziție.",
          failed: "Prețul de achiziție nu a putut fi salvat.",
        },
        stock: {
          heading: "Stoc",
          manageStock: "Gestionează stocul acestui produs",
          manageHelp: (on: boolean) =>
            `Implicit în magazin: ${on ? "activat" : "dezactivat"}. Cu gestiunea oprită nu se țin cantități, doar disponibilitatea de mai jos.`,
          unmanagedNote:
            "Negestionat până la inventar: nu există cantități, doar starea aleasă mai jos. Pornește gestiunea ca să ții stocul pe cantități.",
          stockStatus: "Disponibilitate",
          stockStatusHelp: "Starea afișată clienților cât timp gestiunea e oprită.",
          statusManagedNote:
            "Cu gestiunea activă, disponibilitatea o dă stocul real (cantitățile sunt mai jos, pe variante).",
          allowBackorder: "Vinde «La comandă» când stocul se epuizează",
          allowBackorderHelp:
            "Implicit oprit: fără stoc, produsul e «Indisponibil». Pornit, devine «La comandă», cu termenul de mai jos, fără rezervare și fără limită de cantitate.",
          leadTime: "Termen de livrare «La comandă» (zile)",
          leadTimeHelp:
            "Gol = se folosește termenul brandului, apoi setarea magazinului. 0 = livrare imediată.",
          leadTimeNow: (
            days: string,
            origin: "product" | "brand" | "global",
            brand: string | null,
          ) =>
            origin === "product"
              ? `Se aplică: ${days} (setat pe produs).`
              : origin === "brand"
                ? `Se aplică: ${days} (implicit din brandul ${brand ?? ""}).`
                : `Se aplică: ${days} (setarea magazinului).`,
          errors: {
            leadTimeInvalid: "Introdu un număr întreg de zile, între 0 și 365.",
            leadTimeTooLong: "Termenul poate avea cel mult 365 de zile.",
          },
          digital: "Produs digital: nu are stoc. Se livrează mereu și nu primește rezervări.",
          variants: {
            heading: "Gestiunea pe variante",
            help: "Fiecare variantă poate coborî gestiunea: «Moștenește» urmează produsul. Disponibilitatea se aplică variantelor negestionate.",
            variant: "Variantă",
            manage: "Gestiune",
            status: "Disponibilitate",
            inherit: (managed: boolean) => `Moștenește (${managed ? "gestionat" : "negestionat"})`,
            managed: "Gestionat",
            unmanaged: "Negestionat",
            inheritStatus: (label: string) => `Moștenește (${label})`,
            aria: (name: string, field: string) => `${field}: ${name}`,
            save: "Salvează variantele",
            saved: "Variantele au fost salvate.",
            partial: (done: number, total: number) =>
              `Au fost salvate ${done} din ${total} variante; verifică rândurile rămase.`,
          },
          quantities: {
            heading: "Cantități pe variante",
            noAccess:
              "Poți vedea starea fiecărei variante, dar nu și cantitățile (cer permisiunea de citire a stocului).",
            openInStock: "Deschide în Stoc",
            warehouse: (name: string) => `Depozit: ${name}`,
            noWarehouse: "Nu există niciun depozit configurat.",
            stateLabel: "Stare",
          },
        },
        categories: {
          heading: "Categorii",
          help: "Bifează categoriile produsului și alege-o pe cea principală (se folosește în calea de navigare).",
          primary: "Principală",
          primaryFor: (name: string) => `Categoria principală: ${name}`,
          none: "Nu există încă nicio categorie. Creează una din Categorii.",
          selected: (n: number) =>
            n === 1
              ? "1 categorie aleasă"
              : `${countOf(n, "categorie", "categorii", "de categorii")} alese`,
        },
        media: {
          heading: "Imagini",
          help: "Prima imagine e cea principală. Textul alternativ se editează în biblioteca media.",
          add: "Adaugă din bibliotecă",
          pickerTitle: "Alege imaginile produsului",
          empty: "Produsul nu are încă imagini.",
          main: "Principală",
          noPreview: "Fără previzualizare",
          moveUp: (name: string) => `Mută mai sus: ${name}`,
          moveDown: (name: string) => `Mută mai jos: ${name}`,
          remove: (name: string) => `Scoate din produs: ${name}`,
          position: (index: number, total: number) => `Poziția ${index} din ${total}`,
          updated: "Imaginile au fost actualizate.",
          moved: (name: string, index: number, total: number) =>
            `${name}: poziția ${index} din ${total}`,
          removed: (name: string) => `${name} a fost scoasă din listă. Salvează ca să se aplice.`,
          limit: (max: number) => `Cel mult ${max} imagini per produs.`,
        },
        seo: {
          heading: "Căutare și SEO",
          seoTitle: "Titlu SEO",
          seoTitleHelp: "Gol = se folosește titlul produsului.",
          seoDescription: "Descriere SEO",
          seoDescriptionHelp: "Gol = se folosește începutul descrierii.",
          counter: (n: number, recommended: number) =>
            `${n} din ${recommended} caractere recomandate`,
          preview: "Previzualizare în rezultatele căutării",
        },
        spareParts: {
          heading: "Piese de schimb",
          help: "Fișele explodate asociate acestui produs. O fișă poate fi asociată mai multor produse (de ex. o familie de pompe). Hotspot-urile și imaginea se editează în pagina Fișe explodate.",
          attached: "Fișe asociate acestui produs",
          none: "Nicio fișă asociată încă.",
          open: (title: string) => `Deschide fișa ${title}`,
          meta: (hotspots: number, products: number) =>
            `${hotspoturi(hotspots)} · ${produse(products)}`,
          attach: "Asociază o fișă existentă",
          choice: "Fișa de asociat",
          choose: "— Alege o fișă —",
          attachButton: "Asociază",
          detach: (title: string) => `Scoate fișa ${title} de la acest produs`,
          attachedDone: "Fișa a fost asociată.",
          detachedDone: "Fișa a fost scoasă de la acest produs.",
          noneAvailable: "Nu există alte fișe de asociat.",
          manage: "Gestionează fișele explodate",
          create: "Creează o fișă nouă",
        },
        documents: {
          heading: "Documente",
          help: "Fișe tehnice, manuale, declarații de conformitate, etichete energetice. Se păstrează privat și se descarcă prin linkuri cu expirare scurtă; nu intră în biblioteca media.",
          accepted: (mb: number) =>
            `PDF, PNG, JPEG sau WebP, cel mult ${mb} MB. Tipul se verifică din conținut, nu din extensie. PDF-urile cu JavaScript sau fișiere atașate sunt refuzate.`,
          upload: "Încarcă document",
          file: "Fișier",
          type: "Tip de document",
          title: "Titlu (gol = numele fișierului)",
          language: "Limbă",
          showInTab: "Afișează în tabul „Descărcări” al produsului",
          submit: "Încarcă",
          uploading: "Se încarcă…",
          chooseFile: "Alege un fișier.",
          tooLarge: (mb: number) => `Fișierul depășește ${mb} MB.`,
          uploaded: "Documentul a fost încărcat.",
          replaced: "Fișierul documentului a fost înlocuit.",
          updated: "Documentul a fost actualizat.",
          deleted: "Documentul a fost șters.",
          empty: "Produsul nu are încă documente.",
          listLabel: "Documentele produsului",
          types: {
            energy_label: "Etichetă energetică",
            product_sheet: "Fișă de produs",
            manual: "Manual",
            ce_declaration: "Declarație CE",
            datasheet: "Fișă tehnică",
            warranty: "Garanție",
            other: "Altele",
          },
          languages: { ro: "Română", en: "Engleză" },
          download: (title: string) => `Descarcă documentul ${title}`,
          downloadText: "Descarcă",
          edit: (title: string) => `Editează documentul ${title}`,
          save: "Salvează",
          cancel: "Anulează",
          replace: (title: string) => `Înlocuiește fișierul pentru ${title}`,
          replaceText: "Înlocuiește fișierul",
          remove: (title: string) => `Șterge documentul ${title}`,
          removeTitle: (title: string) => `Ștergi documentul «${title}»?`,
          removeDescription:
            "Se șterg și rândul, și fișierul din stocare. Acțiunea nu se poate anula și se înregistrează în audit.",
          removeConfirm: "Șterge documentul",
          removing: "Se șterge…",
          moveUp: (title: string) => `Mută mai sus: ${title}`,
          moveDown: (title: string) => `Mută mai jos: ${title}`,
          hiddenInTab: "ascuns în tab",
          close: "Închide",
          codes: {
            DOCUMENT_EMPTY: "Fișierul e gol.",
            DOCUMENT_TOO_LARGE: "Fișierul depășește mărimea maximă permisă.",
            DOCUMENT_TYPE_UNSUPPORTED:
              "Tipul fișierului nu este acceptat. Poți încărca PDF, PNG, JPEG sau WebP (tipul se verifică din conținut, nu din extensie).",
            DOCUMENT_ACTIVE_CONTENT:
              "PDF-ul conține elemente active (JavaScript, fișiere atașate sau acțiuni de lansare) și nu poate fi încărcat. Deschide-l într-un cititor PDF, alege „Tipărește” → „Salvează ca PDF”, apoi încarcă fișierul nou.",
            DOCUMENT_CORRUPT: "Fișierul nu poate fi citit. Încearcă un alt fișier.",
            DOCUMENT_LIMIT: "Un produs poate avea cel mult 50 de documente.",
            DOCUMENT_NOT_FOUND: "Documentul nu mai există. Reîncarcă pagina.",
            DOCUMENT_STORAGE_UNAVAILABLE:
              "Stocarea fișierelor nu este disponibilă momentan. Încearcă din nou peste puțin timp.",
            ORIGIN_INVALID: "Cererea a fost refuzată (origine invalidă). Reîncarcă pagina.",
            AUTH_UNAUTHENTICATED: "Sesiunea a expirat. Autentifică-te din nou.",
            AUTH_FORBIDDEN: "Nu ai permisiunea să încarci documente.",
            AUTH_RATE_LIMITED: "Prea multe încărcări. Încearcă din nou peste câteva minute.",
            CATALOG_PRODUCT_NOT_FOUND: "Produsul nu mai există.",
            CATALOG_PRODUCT_DELETED: "Produsul e șters.",
            DOCUMENT_UPLOAD_FAILED: "Documentul nu a putut fi încărcat. Încearcă din nou.",
          },
        },
        conformity: {
          heading: "Conformitate",
          help: "Date cerute de reglementări (GPSR, etichetare energetică). Apar clienților pe pagina produsului.",
          energyHeading: "Etichetă energetică",
          energyClass: "Clasă energetică",
          energyNone: "— Fără clasă energetică —",
          energyHelp:
            "Scara A+++ … G. Pompele de căldură și dezumidificatoarele au nevoie de etichetă energetică afișată înainte de finalizarea comenzii.",
          eprelUrl: "Link EPREL",
          eprelHelp:
            "Adresa înregistrării din baza europeană EPREL (doar https://). Magazinul doar o afișează; serverul nu o accesează niciodată.",
          eprelInvalid: "Link-ul EPREL trebuie să înceapă cu https:// și să nu conțină spații.",
          gpsrHeading: "Siguranța produsului (GPSR)",
          gpsrManufacturerName: "Producător: nume",
          gpsrManufacturerContact: "Producător: adresă și contact",
          gpsrResponsibleName: "Persoană responsabilă din UE: nume",
          gpsrResponsibleContact: "Persoană responsabilă din UE: adresă și contact",
          gpsrResponsibleHelp: "Obligatorie dacă producătorul este din afara Uniunii Europene.",
          safetyWarnings: "Avertismente de siguranță și instrucțiuni",
          tooLong: (max: number) => `Cel mult ${max} de caractere.`,
        },
        attributes: {
          heading: "Atribute",
          help: "Specificațiile tehnice ale produsului. Lasă gol ce nu se aplică. Atributele se definesc în pagina Atribute.",
          manage: "Gestionează atributele",
          empty: "Nu există încă niciun atribut definit.",
          notSet: "— Nespecificat —",
          yes: "Da",
          no: "Nu",
          unit: (unit: string) => `Unitate: ${unit}`,
          number: "Număr, cu virgulă sau punct (ex. 12,5)",
          numberInvalid: "Introdu un număr valid, cu cel mult 4 zecimale (ex. 12,5).",
          textTooLong: "Textul are cel mult 500 de caractere.",
          filterable: "filtrabil",
          types: { text: "Text", number: "Număr", select: "Listă", bool: "Da / Nu" },
        },
        relations: {
          heading: "Produse asociate",
          help: "Relațiile merg de la acest produs (principal) către cel asociat și NU sunt simetrice: „A accesoriu B” nu înseamnă „B accesoriu A”. Le vezi și pe produsul asociat, ca relații primite.",
          outgoing: "Din acest produs către altele",
          incoming: "Din alte produse către acesta",
          noneOutgoing: "Acest produs nu are încă produse asociate.",
          noneIncoming: "Niciun alt produs nu face trimitere la acesta.",
          types: {
            similar: "Similare",
            accessory: "Accesorii",
            upsell: "Variantă superioară (upsell)",
            crosssell: "Complementare (cross-sell)",
            spare_part: "Piese de schimb",
            compatible_with: "Compatibil cu",
          },
          typeHelp: {
            similar: "Alternative asemănătoare, afișate ca „ți-ar mai putea plăcea”.",
            accessory: "Asociatul este un accesoriu al acestui produs.",
            upsell: "Asociatul este o variantă superioară, propusă în locul acestuia.",
            crosssell: "Asociatul completează acest produs și e propus la coș.",
            spare_part: "Asociatul este o piesă de schimb a acestui produs.",
            compatible_with: "Acest produs se montează sau funcționează cu asociatul.",
          },
          incomingLabel: (type: string) => `Este ${type} pentru:`,
          add: "Adaugă o relație",
          type: "Tip de relație",
          search: "Caută produsul asociat (titlu sau SKU)",
          searchButton: "Caută",
          searching: "Se caută…",
          noResults: "Niciun produs găsit.",
          addButton: (title: string) => `Adaugă: ${title}`,
          added: "Relația a fost adăugată.",
          addAction: "Adaugă",
          remove: (title: string) => `Șterge relația cu ${title}`,
          removed: "Relația a fost ștearsă.",
          moveUp: (title: string) => `Mută mai sus: ${title}`,
          moveDown: (title: string) => `Mută mai jos: ${title}`,
          deleted: "produs șters",
          open: (title: string) => `Deschide produsul ${title}`,
          draft: "ciornă",
          archived: "arhivat",
        },
        variants: {
          heading: "Variante",
          help: "Variantele ies din opțiuni (de ex. Culoare: Alb, Albastru). Generatorul adaugă doar combinațiile care lipsesc; nu șterge și nu modifică nimic existent.",
          tableLabel: "Variantele produsului",
          columns: {
            variant: "Variantă",
            sku: "SKU",
            ean: "EAN",
            price: "Preț (lei, cu TVA)",
            sale: "Preț redus",
            warranty: "Garanție (luni)",
            step: "Pas de vânzare",
            actions: "Acțiuni",
          },
          stepInherited: "de la produs",
          stepField: "Pas de vânzare",
          stepFieldHelp: (inherited: string) =>
            `Gol = moștenește de la produs (${inherited}). Se scrie cu virgulă.`,
          minField: "Minim (pași)",
          minFieldHelp: "Gol = moștenește de la produs.",
          smartbill: {
            heading: "Stocul în SmartBill",
            mode: "Cum ține SmartBill stocul",
            modes: {
              none: "Nesetat (aceeași unitate)",
              same_unit: "În aceeași unitate",
              steps: "1 bucată SmartBill = 1 pas",
              ratio: "Cu raport",
            },
            unitName: "Numele unității în SmartBill",
            ratio: (symbol: string) => `O unitate SmartBill = … ${symbol}`,
            ratioHelp:
              "Câte unități ale magazinului are o unitate SmartBill (ex. rola de 41,25 mp). Orice comandă trebuie să se convertească exact.",
          },
          noOptions: "Fără opțiuni",
          defaultVariant: "implicită",
          edit: (sku: string) => `Editează varianta ${sku}`,
          save: "Salvează varianta",
          cancel: "Anulează",
          saved: (sku: string) => `Varianta ${sku} a fost salvată.`,
          more: "Dimensiuni și cod producător",
          weight: "Greutate (grame)",
          weightInvalid: "Introdu un număr întreg de grame (minim 1) sau lasă gol.",
          mpn: "Cod producător",
          delete: (sku: string) => `Șterge varianta ${sku}`,
          deleteTitle: (sku: string) => `Ștergi varianta «${sku}»?`,
          deleteDescription:
            "Se șterg și legăturile ei de opțiuni, imaginile atribuite ei și istoricul ei de prețuri (inclusiv prețurile de achiziție, dacă există). Acțiunea nu se poate anula și se înregistrează în audit.",
          deleteConfirm: "Șterge varianta",
          deleting: "Se șterge…",
          deleted: (sku: string) => `Varianta ${sku} a fost ștearsă.`,
          generator: "Generator de variante",
          option: (n: number) => `Opțiunea ${n}`,
          optionName: "Numele opțiunii",
          optionValues: "Valori (separate prin virgulă)",
          optionNameExample: "ex. Culoare",
          optionValuesExample: "ex. Alb, Albastru",
          addOption: "Adaugă o opțiune",
          removeOption: (n: number) => `Scoate opțiunea ${n}`,
          basePrice: "Preț pentru variantele noi (lei, cu TVA)",
          baseSku: "Cod de bază pentru SKU (opțional)",
          baseSkuHelp: "Gol = se folosește SKU-ul variantei implicite.",
          preview: "Previzualizează",
          previewing: "Se calculează…",
          apply: "Creează variantele noi",
          applying: "Se creează…",
          planTitle: "Planul generatorului",
          planCreate: (n: number) =>
            n === 1
              ? "1 variantă nouă"
              : `${countOf(n, "variantă", "variante", "de variante")} noi`,
          planExisting: (n: number) =>
            n === 1 ? "1 combinație există deja" : `${n} combinații există deja`,
          planNothing: "Nu e nimic de creat: toate combinațiile există deja.",
          planOrphans: (n: number) =>
            n === 1
              ? "1 variantă existentă nu mai corespunde opțiunilor. NU se șterge: o ștergi explicit din tabel dacă vrei."
              : `${n} variante existente nu mai corespund opțiunilor. NU se șterg: le ștergi explicit din tabel dacă vrei.`,
          planWithoutOptions: (n: number) =>
            n === 1
              ? "1 variantă fără opțiuni rămâne neatinsă."
              : `${n} variante fără opțiuni rămân neatinse.`,
          created: (n: number) => `Am creat ${variante(n)}.`,
          priceInvalid: "Introdu un preț valid, cu cel mult 2 zecimale.",
          needOptions: "Completează cel puțin o opțiune, cu nume și valori.",
        },
        create: {
          type: "Tip de produs",
          typeHelp:
            "Produsul digital (curs, fișier) nu are stoc și nu se livrează: clientul îl primește în cont, după plată.",
          typePhysical: "Produs fizic",
          typeDigital: "Produs digital",
          title: "Titlu",
          sku: "SKU (cod intern)",
          price: "Preț (lei, cu TVA)",
          brand: "Brand",
          category: "Categorie",
          shipping: "Clasă de livrare",
          submit: "Creează produsul",
          submitting: "Se creează…",
          cancel: "Renunț",
          noPermission: "Nu ai permisiunea să creezi produse.",
        },
      },
      errors: {
        generic: "Acțiunea a eșuat. Încearcă din nou.",
        AUTH_FORBIDDEN: "Nu ai permisiunea pentru această acțiune.",
        CATALOG_PRODUCT_NOT_FOUND: "Produsul nu mai există. Reîncarcă lista.",
        CATALOG_PRODUCT_DELETED: "Produsul e șters.",
        CATALOG_NOT_SINGLE_VARIANT: "Produsul are mai multe variante: editează prețul pe variante.",
        CATALOG_SLUG_CONFLICT: "Adresa e deja folosită.",
        CATALOG_SALE_PRICE_INVALID: "Prețul redus nu poate depăși prețul întreg.",
        CATALOG_BULK_COUNT_MISMATCH:
          "Selecția nu corespunde confirmării. Reîncarcă lista și reia acțiunea.",
        CATALOG_BULK_INVALID:
          "Unele produse selectate nu mai există sau sunt șterse. Reîncarcă lista.",
        CATALOG_BULK_PRICE_OUT_OF_RANGE:
          "Ajustarea ar duce unele variante la preț 0 sau peste plafonul de sume (sau o variantă are deja prețul 0). Nu s-a modificat nimic; scoate produsele respective din selecție.",
        CATALOG_BULK_CONFLICT:
          "Prețul unei variante a fost modificat de altcineva cât pregăteai ajustarea. Nu s-a modificat nimic; reîncarcă lista și reia.",
        CATALOG_SKU_CONFLICT: "Codul SKU e deja folosit de altă variantă.",
        CATALOG_LIFECYCLE_INVALID:
          "Unele produse selectate nu pot primi această acțiune (starea lor s-a schimbat sau nu mai există). Reîncarcă lista; nu s-a modificat nimic.",
        CATALOG_PRODUCT_NOT_DELETED:
          "Produsul nu e în coșul de gunoi. Mută-l mai întâi acolo, apoi îl poți șterge definitiv.",
        CATALOG_PURGE_CONFIRM_MISMATCH:
          "Adresa tastată nu coincide cu a produsului. Nu s-a șters nimic.",
        CATALOG_PRODUCT_REFERENCED:
          "Produsul e folosit în alte înregistrări (oferte pe canale sau comenzi) și nu poate fi șters definitiv. Rămâne în coșul de gunoi.",
        DOCUMENT_NOT_FOUND: "Documentul nu mai există. Reîncarcă pagina.",
        DOCUMENT_LIMIT: "Un produs poate avea cel mult 50 de documente.",
        CATALOG_VARIANT_LAST:
          "Nu poți șterge ultima variantă: un produs are nevoie de cel puțin una.",
        CATALOG_VARIANT_LIMIT:
          "Combinațiile ar produce prea multe variante. Reduce valorile sau opțiunile.",
        CATALOG_OPTIONS_LIMIT: "Un produs poate avea cel mult 3 opțiuni.",
        CATALOG_OPTION_VALUES_LIMIT: "O opțiune are prea multe valori.",
        CATALOG_OPTIONS_EMPTY: "Adaugă cel puțin o opțiune.",
        CATALOG_OPTION_NAME_EMPTY: "O opțiune nu are nume.",
        CATALOG_OPTION_DUPLICATE: "O opțiune apare de două ori.",
        CATALOG_OPTION_VALUES_EMPTY: "O opțiune nu are nicio valoare.",
        CATALOG_RELATION_SELF: "Un produs nu poate fi asociat cu el însuși.",
        CATALOG_RELATION_DUPLICATE: "Relația de acest tip între cele două produse există deja.",
        CATALOG_RELATION_LIMIT: "Un produs poate avea cel mult 50 de relații de același tip.",
        CATALOG_RELATION_NOT_FOUND: "Relația nu mai există. Reîncarcă pagina.",
        CATALOG_RELATION_MISMATCH: "Lista de relații s-a schimbat între timp. Reîncarcă pagina.",
        ATTRIBUTE_NOT_FOUND: "Atributul nu mai există. Reîncarcă pagina.",
        ATTRIBUTE_VALUE_INVALID: "O valoare de atribut nu este validă.",
        ATTRIBUTE_VALUE_DUPLICATE: "Același atribut apare de două ori.",
        CATALOG_SKU_CONFLICT_ROW: "Codul SKU e deja folosit de altă variantă.",
        CATALOG_SALE_WINDOW_INVALID: "Promoția se termină înainte să înceapă.",
        CATALOG_MEDIA_INVALID:
          "Unele fișiere alese nu mai sunt disponibile. Reîncarcă pagina și încearcă din nou.",
        CATALOG_VARIANT_NOT_FOUND: "Varianta nu mai există. Reîncarcă pagina.",
        CATALOG_PRICE_INVALID: "Prețul nu e valid.",
        VALIDATION_ERROR: "Unele câmpuri nu sunt valide. Verifică-le și încearcă din nou.",
        CATEGORY_NOT_FOUND: "Categoria aleasă nu mai există.",
        BRAND_NOT_FOUND: "Brandul ales nu mai există.",
        AUDIT_WRITE_FAILED:
          "Acțiunea a fost executată, dar nu a putut fi înregistrată în jurnalul de audit.",
      },
    },
    productExport: {
      openButton: "Exportă…",
      title: "Exportă produsele",
      description:
        "Fișierul are aceleași coloane ca importul, deci se poate reimporta fără mapare. Prețul de achiziție nu se exportă niciodată. Descrierile sunt HTML. O celulă Excel ține cel mult 32.767 de caractere: într-un XLSX, o descriere mai lungă rămâne goală (reimportul o lasă neschimbată), iar în CSV rămâne întreagă (Excel o arată tăiată la deschidere, dar fișierul e intact).",
      scopeLegend: "Ce exporți",
      scope: {
        selection: (n: number) => `Produsele selectate (${n})`,
        selectionNone: "Produsele selectate (nu ai selectat niciunul în listă)",
        filters: (n: number) => `Toate produsele care respectă filtrele curente (${n})`,
        all: "Tot catalogul",
      },
      includeTrash: "Include și produsele din coșul de gunoi",
      includeTrashHelp:
        "Implicit coșul de gunoi nu intră în export. La reimport, produsele din coș apar ca «ignorate».",
      formatLegend: "Format",
      format: {
        csv: "CSV (pentru Excel)",
        csvHelp:
          "Se deschide cu dublu-click în Excel, cu coloanele separate. Codurile cu zerouri la început (SKU, EAN) cer XLSX.",
        xlsx: "XLSX (recomandat)",
        xlsxHelp:
          "Păstrează zerourile din coduri, prețurile ca numere în lei și are o foaie «Despre export».",
      },
      cancel: "Anulează",
      submit: "Exportă",
      working: "Se generează fișierul…",
      done: (name: string) => `Exportul a fost descărcat: ${name}`,
      close: "Închide",
      errors: {
        generic: "Exportul nu a putut fi generat. Încearcă din nou.",
        network: "Conexiunea a fost întreruptă. Încearcă din nou.",
        AUTH_RATE_LIMITED: "Prea multe exporturi la rând. Încearcă din nou peste câteva minute.",
        AUTH_FORBIDDEN: "Nu ai permisiunea să exporți produsele.",
        AUTH_UNAUTHENTICATED: "Sesiunea a expirat. Autentifică-te din nou.",
        ORIGIN_INVALID: "Cererea nu a venit din aplicație. Reîncarcă pagina.",
        EXPORT_INVALID: "Cererea de export nu este validă. Reîncarcă pagina.",
      },
    },
    productImport: {
      history: {
        title: "Istoric importuri",
        openLink: "Istoric importuri",
        back: "← Înapoi la import",
        description:
          "Importurile care au ajuns la aplicare, cele mai noi întâi. Un import doar verificat sau anulat nu apare aici: nu a schimbat nimic.",
        tabsLabel: "Istoricul",
        tabs: { imports: "Importuri", exports: "Exporturi" },
        retention: (days: number) =>
          `Raportul detaliat pe rânduri se păstrează ${days} de zile; după aceea rămân doar contoarele. Fișierul original nu se păstrează.`,
        empty: "Niciun import aplicat încă.",
        columns: {
          date: "Data",
          user: "Utilizator",
          file: "Fișier",
          profile: "Profil",
          state: "Stare",
          rows: "Rânduri",
          result: "Rezultat",
          actions: "Acțiuni",
        },
        profiles: { generic: "Generic", woocommerce: "WooCommerce" } as Record<string, string>,
        states: {
          running: "În curs",
          completed: "Aplicat",
          failed: "Eșuat",
          interrupted: "Întrerupt",
        } as Record<string, string>,
        unknownUser: "(cont șters)",
        progress: (done: number, total: number) => `${done} din ${total}`,
        interrupted: (done: number, total: number) =>
          `S-au aplicat cel puțin ${done} din ${total} rânduri înainte de întrerupere. Reverifică importul: rândurile deja aplicate apar ca «neschimbate».`,
        failed: (message: string) => `Motiv: ${message}`,
        counts: {
          new: "noi",
          updated: "actualizate",
          unchanged: "neschimbate",
          skipped: "ignorate",
          errors: "cu erori",
        } as Record<string, string>,
        created: (categories: number, brands: number, attributes: number) =>
          `Create: ${countOf(categories, "categorie", "categorii", "de categorii")}, ${countOf(brands, "brand", "branduri", "de branduri")}, ${countOf(attributes, "atribut", "atribute", "de atribute")}`,
        purged: "detaliu șters",
        details: "Detalii",
        pagination: {
          label: "Paginare istoric",
          previous: "Anterioara",
          next: "Următoarea",
          pageOf: (page: number, count: number) => `Pagina ${page} din ${count}`,
        },
        detail: {
          breadcrumb: "Detalii import",
          title: (file: string) => `Import: ${file}`,
          back: "← Înapoi la istoric",
          summary: {
            date: "Pornit",
            finished: "Terminat",
            user: "Utilizator",
            profile: "Profil",
            format: "Format",
            rows: "Rânduri în fișier",
          },
          purged: (days: number) =>
            `Raportul detaliat a fost șters după ${days} de zile; au rămas doar contoarele de mai sus.`,
          noFinalReport:
            "Importul nu are un raport final (nu s-a terminat). Contoarele și rândurile apar doar la importurile aplicate până la capăt.",
          until: (date: string) => `Raportul detaliat se păstrează până la ${date}.`,
          filterLabel: "Arată",
          filters: {
            all: "Toate",
            error: "Cu erori",
            skipped: "Ignorate",
            new: "Noi",
            updated: "Actualizate",
          } as Record<string, string>,
          shown: (shown: number, total: number) =>
            shown === total
              ? total === 1
                ? "1 rând"
                : `${total} rânduri`
              : `Primele ${shown} din ${total} rânduri`,
          noRows: "Niciun rând pentru acest filtru.",
          download: "Descarcă raportul (CSV)",
        },
        exports: {
          title: "Exporturi de produse",
          description:
            "Ultimele exporturi, din jurnalul de audit. Conțin doar numere (rânduri, produse), niciodată valori din catalog.",
          empty: "Niciun export încă.",
          shown: (n: number) =>
            n === 1
              ? "Se afișează cel mai nou export."
              : `Se afișează cele mai noi ${countOf(n, "export", "exporturi", "de exporturi")}.`,
          loadMore: "Încarcă mai multe",
          forbidden: "Istoricul exporturilor cere permisiunea de export de produse.",
          columns: {
            date: "Data",
            user: "Utilizator",
            scope: "Domeniu",
            format: "Format",
            rows: "Rânduri",
            state: "Stare",
          },
          scopes: {
            selection: "Produsele selectate",
            filters: "Filtrele curente",
            all: "Tot catalogul",
          } as Record<string, string>,
          states: {
            downloaded: "Descărcat",
            interrupted: "Întrerupt",
            refused: "Refuzat",
          } as Record<string, string>,
          trash: "cu coșul de gunoi",
          filtered: "cu filtre",
          rowsAndProducts: (rows: number, products: number) =>
            `${randuri(rows)}, ${produse(products)}`,
          longDescriptions: (count: number) =>
            `${countOf(count, "descriere", "descrieri", "de descrieri")} peste limita unei celule Excel (32.767 de caractere)`,
        },
      },
      title: "Import de produse",
      description:
        "Importă sau actualizează produse dintr-un fișier CSV sau XLSX: încarci fișierul, mapezi coloanele, verifici (fără nicio modificare), apoi aplici.",
      back: "Înapoi la lista de produse",
      openButton: "Import produse",
      steps: {
        upload: "1. Fișier",
        mapping: "2. Mapare",
        check: "3. Verificare",
        apply: "4. Aplicare",
      },
      upload: {
        heading: "Alege fișierul",
        file: "Fișier CSV sau XLSX",
        help: (maxMb: number) =>
          `Primul rând trebuie să fie antetul. Cel mult ${maxMb} MB. Pentru XLSX se citește doar prima foaie.`,
        submit: "Încarcă și analizează",
        uploading: "Se încarcă…",
        template: "Șablon de import",
        templateHelp:
          "Descarcă șablonul (antet, două rânduri de exemplu și instrucțiunile fiecărui câmp), completează-l și încarcă-l.",
        templateCsv: "Șablon CSV",
        templateXlsx: "Șablon XLSX (recomandat)",
        excelHelp:
          "Dacă deschizi CSV-ul în Excel și coloanele apar lipite, folosește Date → Din text/CSV și alege delimitatorul „;”. Sau folosește șablonul XLSX.",
        rules: [
          "Un rând = un produs, identificat prin SKU: SKU existent se actualizează, SKU nou creează un produs nou (ciornă, o singură variantă).",
          "Se modifică doar coloanele pe care le mapezi. O celulă goală lasă valoarea neschimbată; „-” (o liniuță singură) șterge valoarea, unde se poate.",
          "Produsele arhivate sau din coșul de gunoi nu se actualizează: apar în raport ca „ignorate”.",
          "Imaginile nu se importă. Prețul de achiziție nu se importă niciodată.",
        ],
        noFile: "Alege mai întâi un fișier.",
        failed: "Fișierul nu a putut fi încărcat.",
      },
      profile: {
        legend: "Formatul fișierului",
        generic: "Generic (șablonul aplicației)",
        genericHelp:
          "Un rând = un produs, iar coloanele se mapează la pasul următor. Merge cu șablonul de mai jos sau cu un export al aplicației.",
        woocommerce: "WooCommerce (export de produse)",
        woocommerceHelp:
          "Exportul standard de produse din WooCommerce (CSV). Coloanele se recunosc singure. Categoriile, brandurile și atributele lipsă se creează, dar numai după ce le vezi listate la verificare și confirmi. Produsele noi intră ca ciornă. Imaginile din coloana «Imagini» se pot aduce din adrese (doar de pe domenii permise, în fundal, după ce produsele sunt create). Stocul nu se importă.",
        notWoo:
          "Fișierul nu pare un export WooCommerce de produse (lipsesc coloanele ID, Tip, Nume sau Preț). Alege formatul «Generic» sau exportă din nou din WooCommerce.",
      },
      woo: {
        heading: "Profil WooCommerce",
        intro:
          "Coloanele s-au recunoscut automat. Alege opțiunile de mai jos; la pasul următor vezi ce se creează și ce se schimbă, fără nicio modificare în catalog.",
        rowTypes: (types: string) => `Rânduri după tip: ${types}`,
        typeLabels: {
          simple: "simple",
          variable: "variabile",
          variation: "variații",
          grouped: "grupate (ignorate)",
          external: "externe (ignorate)",
        } as Record<string, string>,
        mode: {
          heading: "Ce se importă",
          full: "Importul obișnuit (produse noi și actualizarea celor existente)",
          descriptionsOnly: "Doar descrierile produselor existente",
          descriptionsOnlyHelp:
            "Se schimbă numai descrierea produselor care există deja în magazin (găsite după ID-ul din magazinul vechi, apoi după SKU). Nu se creează produse, categorii, branduri sau atribute și nu se schimbă prețuri, titluri sau imagini. O celulă goală nu șterge o descriere. La pasul următor vezi exact ce se schimbă, fără nicio modificare în catalog.",
          overwrite: "Suprascrie și descrierile editate manual sau fără istoric",
          overwriteHelp:
            "Implicit, se păstrează o descriere pe care ai editat-o în administrare după import și una pentru care nu există niciun istoric (cine a scris-o nu se știe). Bifează doar dacă vrei să le înlocuiești cu cea din fișier. Produsele fără descriere se completează oricum.",
        },
        status: {
          label: "Păstrează starea din fișier (publicat → activ)",
          help: "Dezactivat (recomandat): toate produsele NOI intră ca ciornă, oricare ar fi starea din WooCommerce. Activat: produsele publicate devin active (și primesc garanția implicită). Produsele existente nu își schimbă starea decât dacă bifezi.",
        },
        units: {
          heading: "Unități",
          weight: "Greutatea din fișier e în",
          dimensions: "Dimensiunile din fișier sunt în",
          fromHeader: (unit: string) => `Din antetul fișierului: ${unit}.`,
          weightOptions: { kg: "kilograme (kg)", g: "grame (g)" },
          dimensionOptions: { cm: "centimetri (cm)", mm: "milimetri (mm)", m: "metri (m)" },
        },
        shipping: {
          heading: "Clase de livrare",
          help: "Corespondența dintre clasele din WooCommerce și cele ale aplicației. O clasă fără corespondent primește «standard» la produsele noi, cu avertisment.",
          column: "Clasa din WooCommerce",
          target: "Clasa din aplicație",
          none: "— Fără corespondent (standard, cu avertisment) —",
          classes: {
            standard: "Standard",
            oversized: "Supradimensionat",
            pallet: "Paletizat",
          } as Record<string, string>,
          products: (n: number) => randuri(n),
        },
        attributes: {
          heading: "Atribute",
          help: "Atributele care NU sunt opțiuni de variație. Un atribut nou se creează ca text și apare listat la verificare; îl poți lega de un atribut existent sau îl poți ignora.",
          column: "Atributul din fișier",
          target: "În aplicație",
          create: "Creează atribut nou (text)",
          ignore: "Ignoră atributul",
          existing: (name: string) => `Atribut existent: ${name}`,
          products: (n: number) => randuri(n),
        },
        images: {
          heading: "Imagini",
          found: (total: number, onAllowed: number, onOther: number, invalid: number) =>
            `${total === 1 ? "Fișierul conține o adresă de imagine" : `Fișierul conține ${countOf(total, "adresă", "adrese", "de adrese")} de imagini`}: ${onAllowed} pe domenii permise, ${onOther} pe alte domenii (se vor respinge), ${invalid} care nu respectă regulile (https, portul 443, fără IP, utilizator sau fragment; se vor respinge).`,
          hostsHeading: "Domenii din fișier",
          hostLine: (host: string, count: number, allowed: boolean) =>
            `${host}: ${imagini(count)} — ${allowed ? "domeniu permis" : "domeniu NEPERMIS (imaginile de aici se vor respinge)"}`,
          noRight:
            "Contul tău nu poate încărca fișiere în biblioteca media (drept lipsă), deci imaginile nu se vor importa. Produsele se importă normal.",
          descriptionHeading: "Imagini din descrieri",
          descriptionCheckbox: "Aduce și imaginile din descrieri, în fundal",
          descriptionHelp:
            "Imaginile de pe domenii permise intră în biblioteca media și apar în descriere, în același loc; la verificare NU se face nicio cerere în rețea. Până se aduc, în descriere stă un marcaj tehnic (nu se vede cumpărătorilor); o imagine care nu se poate aduce își păstrează marcajul până la reluare (butonul «Reia imaginile» din istoricul importului). Fără bifă, imaginile externe din descrieri se elimină.",
          descriptionNoHosts:
            "Lista de domenii permise e goală, deci nicio imagine din descrieri nu se va aduce.",
          noHosts:
            "Lista de domenii permise este goală, deci nicio imagine nu se va descărca. Lista este o setare de securitate: o poate completa doar un Administrator sau Proprietar, din setări (nu din acest formular).",
          checkbox: "Aduce imaginile din adrese, în fundal, după ce produsele sunt create",
          help: "La verificare NU se face nicio cerere în rețea. Descărcarea pornește după aplicare, nu blochează produsele și are progres vizibil. Imaginile deja aduse nu se descarcă din nou; imaginile existente ale produsului nu se șterg (cele noi se adaugă la sfârșit; prima devine principală doar dacă produsul n-are imagini).",
        },
        columns: {
          heading: "Coloane ignorate",
          help: "Aceste coloane din fișier nu se importă în acest pas.",
          blocked:
            "Coloane de cost sau furnizor (BLOCATE: nu se citesc, nu apar în raport sau jurnal): ",
        },
        report: {
          heading: "Ce se creează odată cu produsele",
          categories: (n: number) =>
            `${countOf(n, "categorie", "categorii", "de categorii")} de creat`,
          brands: (n: number) => `${countOf(n, "brand", "branduri", "de branduri")} de creat`,
          attributes: (n: number) => `${countOf(n, "atribut", "atribute", "de atribute")} de creat`,
          none: "Nimic de creat: categoriile, brandurile și atributele există deja.",
          confirmNote: "Crearea lor se face la aplicare, înaintea produselor, doar dacă confirmi.",
          statsHeading: "Alte constatări",
          stats: {
            descriptionsSanitized: "Descrieri curățate (cu elemente eliminate)",
            descriptionTables: "Tabele păstrate în descrieri",
            descriptionLinks: "Linkuri păstrate în descrieri",
            descriptionImages: "Imagini externe eliminate din descrieri",
            descriptionShortcodes: "Shortcode-uri WordPress scoase",
            unknownShippingClasses: "Rânduri cu clasă de livrare necunoscută",
            variations: "Variații",
            unresolvedRelations: "Relații nerezolvate (omise)",
            skuFallbacks: "Produse fără SKU (primesc WC-<ID>)",
            legacyNotSaved: "ID-uri din magazinul vechi nesalvate",
            productsNotFound: "Rânduri al căror produs nu există în magazin (ignorate)",
            descriptionsKeptEdited: "Descrieri editate manual, păstrate",
            descriptionsKeptNoHistory: "Descrieri fără istoric, protejate",
            descriptionsOverLimit: "Descrieri peste limită (rând ignorat)",
          } as Record<string, string>,
          descriptions: {
            heading: "Descrieri",
            updated: "Actualizate",
            keptEdited: "Ignorate (editate manual)",
            keptNoHistory: "Ignorate (fără istoric, protejate)",
            notFound: "Produs inexistent (ignorate)",
            overLimit: "Peste limită (ignorate)",
          },
          rowTypes: "Tipuri de rânduri în fișier",
          images: {
            heading: "Imagini din fișier",
            off: "Importul de imagini nu e activ pentru acest fișier.",
            summary: (total: number, accepted: number, rejected: number) =>
              `${total} adrese: ${accepted} acceptate, ${rejected} respinse.`,
            stats: {
              alreadyInLibrary: "Deja în bibliotecă (se atașează fără descărcare)",
              alreadyAttached: "Deja atașate produsului (nimic de făcut)",
              ignoredOnVariations: "Ignorate (rânduri de variație)",
            } as Record<string, string>,
            hostsHeading: "Domenii acceptate",
            reasonsHeading: "Respinse, după motiv",
            reasons: {
              too_long: "Adresă prea lungă",
              invalid: "Adresă invalidă",
              scheme: "Nu e https",
              credentials: "Cu utilizator sau parolă",
              port: "Alt port decât 443",
              fragment: "Cu fragment (#)",
              ip_literal: "IP în loc de domeniu",
              no_hosts_configured: "Lista de domenii permise e goală",
              host_not_allowed: "Domeniu nepermis",
              too_many_for_product: "Prea multe imagini pe produs",
              too_many_for_import: "Prea multe imagini în import",
            } as Record<string, string>,
            description: {
              heading: "Imagini din descrieri",
              summary: (total: number, accepted: number, rejected: number) =>
                `${total} adrese: ${accepted} acceptate, ${rejected} respinse.`,
              alreadyInLibrary: (n: number) =>
                n === 1 ? "1 e deja în bibliotecă" : `${n} sunt deja în bibliotecă`,
              issuesHeading: "Imagini din descrieri respinse (fără adresa completă)",
              off: "Imaginile din descrieri nu se aduc pentru acest fișier.",
            },
            issuesHeading: "Imagini respinse (fără adresa completă)",
            row: "Rând",
            sku: "SKU",
            host: "Domeniu",
            reason: "Motiv",
            truncated: "Lista e tăiată; restul respingerilor apar în sumarul de mai sus.",
          },
        },
        imagesApply: (n: number) =>
          n === 0
            ? ""
            : ` ${n === 1 ? "O imagine va fi adusă" : `${imagini(n)} vor fi aduse`} în fundal, după produse.`,
        apply: (categories: number, brands: number, attributes: number) =>
          categories + brands + attributes === 0
            ? ""
            : `Se vor crea ${countOf(categories, "categorie", "categorii", "de categorii")}, ${countOf(brands, "brand", "branduri", "de branduri")} și ${countOf(attributes, "atribut", "atribute", "de atribute")} înaintea produselor.`,
      },
      mapping: {
        heading: "Mapează coloanele",
        detected: (name: string, format: string) => `Fișier: ${name} (${format})`,
        rows: (n: number) => `${randuri(n)} de date`,
        delimiter: "Delimitator",
        delimiters: { ",": "Virgulă ( , )", ";": "Punct și virgulă ( ; )", "\t": "Tab" },
        delimiterHelp: "Dacă previzualizarea arată coloanele lipite, schimbă delimitatorul.",
        delimiterSource: {
          "sep-line": "Indicat de fișier (linia «sep=»).",
          chosen: "Ales de tine.",
          detected: "Detectat din primul rând al fișierului.",
        },
        encoding: (name: string) => `Codificare: ${name}`,
        column: "Coloană din fișier",
        sample: "Primele valori",
        target: "Importă în câmpul",
        ignore: "— Ignoră coloana —",
        blockedCost:
          "Pare să conțină prețul de achiziție sau date de furnizor. Nu se importă niciodată.",
        blockedImages: "Imaginile nu se importă în acest import.",
        blockedReadonly:
          "Coloană informativă din export (doar pentru citire): se ignoră la import.",
        required: "SKU este obligatoriu: fără el nu se știe ce produs se actualizează.",
        submit: "Verifică (fără modificări)",
        checking: "Se verifică…",
        back: "Alt fișier",
        cancel: "Renunț la import",
        preview: "Previzualizare",
      },
      check: {
        heading: "Rezultatul verificării",
        notApplied:
          "Nu s-a modificat nimic în catalog. Citește raportul, apoi aplică dacă totul e în regulă.",
        counts: {
          new: "Produse noi",
          updated: "Actualizate",
          unchanged: "Neschimbate",
          skipped: "Ignorate",
          errors: "Cu erori",
        },
        fileWarnings: "Avertismente despre fișier",
        entries: "Rânduri cu ceva de spus",
        entriesNone: "Nicio eroare sau avertisment.",
        row: "Rând",
        sku: "SKU",
        result: "Rezultat",
        reason: "Motiv sau modificări",
        outcomes: {
          new: "Nou",
          updated: "Actualizat",
          unchanged: "Neschimbat",
          skipped: "Ignorat",
          error: "Eroare",
        },
        willChange: (fields: string) => `Se schimbă: ${fields}`,
        truncated: (n: number) =>
          `Raportul afișat e tăiat la ${n} de rânduri; erorile apar primele.`,
        download: "Descarcă raportul (CSV)",
        errorsApplyNote:
          "Rândurile cu erori nu se aplică; restul da. Poți corecta fișierul și îl poți încărca din nou.",
        apply: "Aplică importul…",
        recheck: "Schimbă maparea",
        nothing: "Nu există nimic de aplicat: niciun rând nou sau modificat.",
        modeSync: "Se aplică pe loc.",
        modeBackground: "Fișierul e mare: se aplică în fundal, cu progres.",
      },
      apply: {
        title: "Aplici importul?",
        description:
          "Se aplică exact ce a arătat verificarea. Dacă între timp s-a schimbat catalogul sau fișierul, importul nu pornește și trebuie să reiei verificarea.",
        summary: (created: number, updated: number) =>
          `${countOf(created, "produs nou", "produse noi", "de produse noi")} și ${countOf(updated, "produs actualizat", "produse actualizate", "de produse actualizate")}.`,
        confirm: "Confirm și aplic",
        applying: "Se aplică…",
        cancel: "Anulează",
        close: "Închide",
        progress: (done: number, total: number) => `Se procesează: ${done} din ${total} rânduri`,
        progressLabel: "Progresul importului",
        queued: "Importul așteaptă să înceapă în fundal…",
        doneHeading: "Import terminat",
        failedHeading: "Importul a eșuat",
        another: "Import nou",
        toProducts: "Către lista de produse",
      },
      images: {
        heading: "Imaginile din fișier",
        none: "Fișierul nu a avut imagini de adus.",
        progress: (done: number, total: number) => `${done} din ${total} imagini procesate`,
        progressLabel: "Progresul descărcării imaginilor",
        counts: {
          downloaded: "Descărcate",
          existing: "Deja existente",
          failed: "Eșuate",
          pending: "În așteptare",
        },
        states: {
          running: "Se descarcă în fundal. Produsele sunt deja create.",
          interrupted: "Descărcarea pare oprită (nimic nu a mai avansat). Apasă «Reia imaginile».",
          done: "Descărcarea s-a terminat.",
        },
        retry: "Reia imaginile",
        retrying: "Se reia…",
        retried: "Descărcarea a fost reluată.",
        failuresHeading: "Imagini eșuate",
        failuresNone: "Nicio imagine eșuată.",
        row: "Rând",
        sku: "SKU",
        host: "Domeniu",
        reason: "Motiv",
        hint: "Imaginile eșuate se reîncearcă la reluare. Cele rămase în așteptare se descarcă tot la reluare.",
        column: "Imagini",
        summary: (downloaded: number, existing: number, failed: number, pending: number) =>
          `${downloaded} descărcate · ${existing} existente · ${failed} eșuate${pending > 0 ? ` · ${pending} în așteptare` : ""}`,
      },
      errors: {
        generic: "Acțiunea a eșuat. Încearcă din nou.",
        AUTH_FORBIDDEN: "Nu ai permisiunea să imporți produse.",
        IMPORT_IMAGES_OWNER: "Doar utilizatorul care a pornit importul poate relua imaginile.",
        VALIDATION_ERROR: "Cerere invalidă. Reîncarcă pagina și reia.",
        IMPORT_NOT_FOUND: "Importul nu există sau a expirat. Încarcă fișierul din nou.",
        IMPORT_STATE_INVALID: "Importul nu mai e în starea potrivită pentru această acțiune.",
        IMPORT_STALE:
          "Verificarea nu mai corespunde (catalogul sau fișierul s-au schimbat). Reia verificarea, apoi aplică.",
        IMPORT_NOTHING_TO_APPLY: "Nu există nimic de aplicat: niciun rând nou sau modificat.",
        IMPORT_FILE_CHANGED: "Fișierul stocat s-a schimbat. Încarcă-l din nou.",
        IMPORT_QUEUE_UNAVAILABLE:
          "Coada de joburi nu e disponibilă momentan. Încearcă din nou peste puțin timp.",
        IMPORT_MAPPING_COST: "Prețul de achiziție nu se importă. Lasă coloana respectivă nemapată.",
        IMPORT_MAPPING_INVALID: "Maparea nu este validă.",
        IMPORT_FILE_EMPTY: "Fișierul este gol sau nu are rânduri de date.",
        IMPORT_FILE_CORRUPT: "Fișierul nu poate fi citit; pare deteriorat.",
        IMPORT_FILE_UNSUPPORTED: "Formatul fișierului nu este acceptat (doar CSV și XLSX).",
        IMPORT_FILE_MACROS: "Fișierele cu macro-uri (.xlsm) nu sunt acceptate. Salvează ca .xlsx.",
        IMPORT_FILE_TOO_LARGE: "Fișierul depășește limita de mărime.",
        IMPORT_FILE_TOO_MANY_ROWS: "Fișierul are prea multe rânduri.",
        IMPORT_FILE_TOO_MANY_COLUMNS: "Fișierul are prea multe coloane.",
        IMPORT_FILE_CELL_TOO_LONG: "O celulă din fișier este prea lungă.",
        ORIGIN_INVALID: "Cererea a fost refuzată (origine invalidă). Reîncarcă pagina.",
        AUTH_UNAUTHENTICATED: "Sesiunea a expirat. Autentifică-te din nou.",
        AUTH_RATE_LIMITED:
          "Prea multe încărcări într-un timp scurt. Așteaptă puțin și încearcă din nou.",
        IMPORT_UPLOAD_FAILED: "Fișierul nu a putut fi încărcat. Încearcă din nou.",
      },
    },
    diagrams: {
      title: "Fișe explodate",
      editTitle: "Fișă explodată",
      description:
        "Imaginea unui ansamblu cu piesele numerotate (hotspot-uri), legate de produsele din catalog. O fișă se asociază mai multor produse.",
      readOnly: "Poți vedea fișele, dar nu le poți modifica.",
      new: "Fișă nouă",
      empty: "Nu există încă nicio fișă explodată.",
      listLabel: "Fișele explodate",
      table: {
        image: "Imagine",
        title: "Titlu",
        hotspots: "Hotspot-uri",
        products: "Produse",
        actions: "Acțiuni",
      },
      open: (title: string) => `Deschide fișa ${title}`,
      noImage: "Fără imagine",
      counts: {
        hotspots: (n: number) => countOf(n, "hotspot", "hotspot-uri", "de hotspot-uri"),
        products: (n: number) => produse(n),
      },
      create: {
        title: "Fișă explodată nouă",
        titleField: "Titlu",
        titleHelp: "De ex. „Pompă seria XYZ — vedere explodată”.",
        image: "Imagine din bibliotecă",
        imageHelp:
          "Doar imagini gata de folosit. Poziția hotspot-urilor se exprimă în procente din imagine.",
        pick: "Alege imaginea",
        change: "Schimbă imaginea",
        pickerTitle: "Alege imaginea fișei",
        none: "Nicio imagine aleasă.",
        chosen: "Imagine aleasă din bibliotecă.",
        titleRequired: "Titlul e obligatoriu.",
        imageRequired: "Alege o imagine din bibliotecă.",
        submit: "Creează fișa",
        submitting: "Se creează…",
        cancel: "Anulează",
        close: "Închide",
      },
      editor: {
        back: "Înapoi la fișele explodate",
        titleField: "Titlu",
        saveTitle: "Salvează titlul",
        titleSaved: "Titlul a fost salvat.",
        image: "Imagine",
        imageAlt: (name: string) => `Fișa explodată: ${name}`,
        noImage: "Imaginea nu e disponibilă.",
        changeImage: "Schimbă imaginea",
        imageChanged: "Imaginea a fost schimbată.",
        canvasHelp:
          "Alege un hotspot (butoanele numerotate sau rândul din tabel), apoi apasă pe imagine ca să-i pui poziția, sau mută-l cu săgețile (1%, Shift: 0,1%, Ctrl: 10%). Ai și câmpuri numerice în tabel.",
        marker: (n: number, name: string, x: string, y: string) =>
          `Hotspot ${n}${name ? `: ${name}` : ""}, poziția ${x}% orizontal, ${y}% vertical`,
        markerNoPosition: (n: number, name: string) =>
          `Hotspot ${n}${name ? `: ${name}` : ""}, fără poziție pe imagine`,
        announceMoved: (n: number, x: string, y: string) =>
          `Hotspot ${n}: ${x}% orizontal, ${y}% vertical`,
        selected: (n: number) => `Hotspot ${n} ales`,
        hotspots: "Hotspot-uri",
        hotspotsHelp:
          "Numărul e cel tipărit pe desen și trebuie să fie unic în fișă. Un hotspot are un produs (piesa) și/sau o etichetă.",
        addHotspot: "Adaugă hotspot",
        noHotspots: "Fișa nu are încă hotspot-uri.",
        tableLabel: "Hotspot-urile fișei",
        columns: {
          number: "Nr.",
          product: "Produs (piesa)",
          label: "Etichetă",
          x: "Orizontal (%)",
          y: "Vertical (%)",
          actions: "Acțiuni",
        },
        select: (n: number) => `Alege hotspot-ul ${n}`,
        number: (n: number) => `Numărul hotspot-ului ${n}`,
        labelOf: (n: number) => `Eticheta hotspot-ului ${n}`,
        xOf: (n: number) => `Poziția orizontală a hotspot-ului ${n} (%)`,
        yOf: (n: number) => `Poziția verticală a hotspot-ului ${n} (%)`,
        positionHelp: "Procente cu cel mult 2 zecimale (ex. 12,5). Gol = fără poziție pe imagine.",
        save: (n: number) => `Salvează hotspot-ul ${n}`,
        saved: (n: number) => `Hotspot-ul ${n} a fost salvat.`,
        remove: (n: number) => `Șterge hotspot-ul ${n}`,
        removed: (n: number) => `Hotspot-ul ${n} a fost șters.`,
        noProduct: "fără produs",
        productDeleted: "produs șters",
        productMissingWarning:
          "Produsul acestui hotspot a fost șters. Alege alt produs sau păstrează doar eticheta.",
        productSearch: "Caută produsul (titlu sau SKU)",
        productSearchButton: "Caută",
        productResult: (title: string) => `Alege produsul ${title}`,
        productClear: "Scoate produsul",
        noResults: "Niciun produs găsit.",
        positionInvalid: "Introdu un procent între 0 și 100, cu cel mult 2 zecimale.",
        positionPair: "Completează ambele coordonate sau niciuna.",
        numberInvalid: "Numărul trebuie să fie un întreg între 1 și 9999.",
        needProductOrLabel: "Alege un produs sau scrie o etichetă.",
        productsHeading: "Produse asociate fișei",
        productsHelp: "Produsele la care apare tabul „Piese de schimb” cu această fișă.",
        noProducts: "Fișa nu e asociată niciunui produs.",
        attachSearch: "Caută produsul de asociat (titlu sau SKU)",
        attach: (title: string) => `Asociază produsul ${title}`,
        detach: (title: string) => `Scoate produsul ${title} din fișă`,
        attached: "Produsul a fost asociat.",
        detached: "Produsul a fost scos din fișă.",
        delete: "Șterge fișa",
        deleteTitle: (title: string) => `Ștergi fișa «${title}»?`,
        deleteDescription: (hotspots: number) =>
          hotspots === 0
            ? "Fișa nu are hotspot-uri. Se șterge împreună cu asocierile ei; produsele și imaginea rămân."
            : `Se șterg fișa, cele ${hotspoturi(hotspots)} ale ei și asocierile cu produse. Produsele și imaginea rămân. Acțiunea nu se poate anula.`,
        deleteConfirm: "Șterge fișa definitiv",
        deleting: "Se șterge…",
        cancel: "Anulează",
        close: "Închide",
      },
      errors: {
        generic: "Acțiunea a eșuat. Încearcă din nou.",
        AUTH_FORBIDDEN: "Nu ai permisiunea pentru această acțiune.",
        VALIDATION_ERROR: "Unele câmpuri nu sunt valide.",
        FEATURE_DISABLED: "Funcționalitatea „Fișe explodate” este oprită.",
        DIAGRAM_NOT_FOUND: "Fișa nu mai există. Reîncarcă pagina.",
        DIAGRAM_MEDIA_INVALID: "Imaginea aleasă nu mai e disponibilă. Alege alta din bibliotecă.",
        DIAGRAM_DELETE_MISMATCH:
          "Fișa s-a schimbat între timp (număr de hotspot-uri diferit). Reîncarcă pagina și confirmă din nou.",
        DIAGRAM_HOTSPOT_NOT_FOUND: "Hotspot-ul nu mai există. Reîncarcă pagina.",
        DIAGRAM_HOTSPOT_INVALID: "Hotspot-ul are nevoie de un produs sau de o etichetă.",
        DIAGRAM_HOTSPOT_NUMBER_TAKEN: "Numărul e deja folosit de alt hotspot al fișei.",
        DIAGRAM_HOTSPOT_LIMIT: "O fișă poate avea cel mult 200 de hotspot-uri.",
        CATALOG_PRODUCT_NOT_FOUND: "Produsul nu mai există.",
        CATALOG_PRODUCT_DELETED: "Produsul e șters și nu poate fi folosit.",
        AUDIT_WRITE_FAILED:
          "Acțiunea a fost executată, dar nu a putut fi înregistrată în jurnalul de audit.",
      },
    },
    attributes: {
      title: "Atribute",
      description:
        "Specificațiile tehnice ale produselor (diametru, debit, material). Definești atributul o dată, apoi îl completezi pe fiecare produs.",
      readOnly: "Poți vedea atributele, dar nu le poți modifica.",
      new: "Atribut nou",
      empty: "Nu ai definit încă niciun atribut.",
      types: { text: "Text", number: "Număr", select: "Listă", bool: "Da / Nu" },
      yes: "Da",
      no: "Nu",
      table: {
        label: "Atributele magazinului",
        name: "Nume",
        code: "Cod",
        type: "Tip",
        unit: "Unitate",
        filterable: "Filtrabil",
        usage: "Utilizare",
        options: "Opțiuni",
        actions: "Acțiuni",
      },
      usage: (n: number) => (n === 0 ? "nefolosit" : produse(n)),
      optionsCount: (n: number) => countOf(n, "opțiune", "opțiuni", "de opțiuni"),
      edit: (name: string) => `Editează atributul ${name}`,
      editLabel: "Editează",
      deleteLabel: "Șterge",
      form: {
        createTitle: "Atribut nou",
        editTitle: (name: string) => `Atribut: ${name}`,
        name: "Nume",
        code: "Cod",
        codeHelp:
          "Cod stabil: litere mici, cifre și _ (ex. diametru_interior). Nu se mai schimbă după creare; filtrele și importurile se leagă de el.",
        type: "Tip",
        typeLocked: (n: number) =>
          `Tipul nu se mai poate schimba: atributul are valori la ${produse(n)}.`,
        typeFree: "Tipul se poate schimba doar cât atributul nu are valori pe produse.",
        unit: "Unitate de măsură",
        unitHelp: "Doar la atributele numerice (ex. mm, m³/h, kW).",
        filterable: "Filtrabil în magazin",
        filterableHelp: "Poate fi folosit la filtrele din listele de produse (nu la text liber).",
        sortOrder: "Ordine de afișare",
        options: "Opțiunile listei",
        optionsHelp: "Valorile pe care le poți alege pe produs. Ordinea de aici se păstrează.",
        optionNew: "Opțiune nouă",
        optionAdd: "Adaugă opțiunea",
        optionRename: (value: string) => `Redenumește opțiunea ${value}`,
        optionSave: "Salvează numele",
        optionDelete: (value: string) => `Șterge opțiunea ${value}`,
        optionMoveUp: (value: string) => `Mută mai sus: ${value}`,
        optionMoveDown: (value: string) => `Mută mai jos: ${value}`,
        optionUsedBy: (n: number) => produse(n),
        optionsAfterCreate: "Opțiunile se pot adăuga imediat după creare.",
        optionsInitial: "Opțiuni inițiale (câte una pe rând)",
        save: "Salvează",
        saving: "Se salvează…",
        create: "Creează atributul",
        creating: "Se creează…",
        cancel: "Anulează",
        close: "Închide",
        saved: "Atributul a fost salvat.",
        created: "Atributul a fost creat.",
        nameRequired: "Numele e obligatoriu.",
        codeRequired: "Codul e obligatoriu.",
        codeInvalid: "Codul începe cu o literă mică și conține doar litere mici, cifre și _.",
        optionRequired: "Scrie valoarea opțiunii.",
      },
      delete: {
        button: (name: string) => `Șterge atributul ${name}`,
        title: (name: string) => `Ștergi atributul «${name}»?`,
        description:
          "Atributul nefolosit se șterge împreună cu opțiunile lui. Dacă e completat pe produse, ștergerea e refuzată. Acțiunea se înregistrează în audit.",
        confirm: "Șterge definitiv",
        deleting: "Se șterge…",
        done: "Atributul a fost șters.",
      },
      errors: {
        generic: "Acțiunea a eșuat. Încearcă din nou.",
        AUTH_FORBIDDEN: "Nu ai permisiunea pentru această acțiune.",
        VALIDATION_ERROR: "Unele câmpuri nu sunt valide.",
        ATTRIBUTE_NOT_FOUND: "Atributul nu mai există. Reîncarcă pagina.",
        ATTRIBUTE_CODE_CONFLICT: "Codul e deja folosit de alt atribut.",
        ATTRIBUTE_TYPE_LOCKED: "Tipul nu se mai poate schimba: atributul are valori pe produse.",
        ATTRIBUTE_IN_USE: "Atributul e folosit pe produse și nu poate fi șters.",
        ATTRIBUTE_UNIT_INVALID: "Unitatea de măsură se poate pune doar la atributele numerice.",
        ATTRIBUTE_FILTERABLE_INVALID: "Un atribut text liber nu poate fi filtrabil.",
        ATTRIBUTE_OPTIONS_INVALID: "Opțiunile se pot defini doar la atributele de tip listă.",
        ATTRIBUTE_OPTIONS_LIMIT: "Prea multe opțiuni.",
        ATTRIBUTE_OPTION_NOT_FOUND: "Opțiunea nu mai există. Reîncarcă pagina.",
        ATTRIBUTE_OPTION_DUPLICATE: "Opțiunea există deja la acest atribut.",
        ATTRIBUTE_OPTION_IN_USE: "Opțiunea e aleasă pe produse și nu poate fi ștearsă.",
        ATTRIBUTE_OPTIONS_MISMATCH: "Lista de opțiuni s-a schimbat. Reîncarcă pagina.",
        AUDIT_WRITE_FAILED:
          "Acțiunea a fost executată, dar nu a putut fi înregistrată în jurnalul de audit.",
      },
    },
    comingSoon: {
      title: "Secțiune în construire",
      description: "Această secțiune va fi disponibilă într-o etapă următoare.",
    },
  },
  /**
   * Vitrina (Faza 6): etichetele header-ului și footer-ului și textele de DEMONSTRAȚIE ale galeriei de design (doar în dezvoltare).
   * Componentele din `@ecom/ui` nu au text: primesc etichetele de aici.
   */
  storefront: {
    skipToContent: "Sari la conținut",
    /** Numele regiunii bara de anunț (cititoare de ecran). */
    announcementLabel: "Anunț",
    /** Butonul unui banner de campanie cu legătură. */
    bannerAction: "Vezi oferta",
    contact: {
      title: "Contact",
      description: (storeName: string) => `Cum iei legătura cu ${storeName}.`,
      phoneLabel: "Telefon",
      emailLabel: "Email",
      addressLabel: "Adresă",
      hoursLabel: "Program",
      openMaps: "Deschide în Google Maps",
      formLabel: "Formular de contact",
      name: "Nume",
      email: "Email",
      phone: "Telefon (opțional)",
      subject: "Subiect (opțional)",
      message: "Mesaj",
      /** Textul de informare de lângă bifă (provizoriu). La orice schimbare se schimbă și versiunea. */
      consent: (operator: string, days: number) =>
        `Sunt de acord ca ${operator} să folosească datele de mai sus doar ca să îmi răspundă la mesaj. Mesajul se păstrează cel mult ${pluralRo(days, "zi", "zile", "de zile")}, apoi se șterge definitiv.`,
      consentVersion: "2026-12-02",
      privacyLink: "Citește Politica de confidențialitate",
      send: "Trimite mesajul",
      sending: "Se trimite…",
      sent: "Mesajul a fost trimis. Mulțumim!",
      limited: "Ai trimis mai multe mesaje într-un timp scurt. Încearcă din nou mai târziu.",
      failed: "Mesajul nu a putut fi trimis. Încearcă din nou.",
      errors: {
        name: "Scrie numele.",
        email: "Scrie o adresă de email validă.",
        message: "Scrie mesajul.",
        consent: "Bifează acordul ca să putem primi mesajul.",
      },
    },
    faq: {
      title: "Întrebări frecvente",
      description: (storeName: string) =>
        `Răspunsuri la întrebările frecvente despre ${storeName}.`,
      other: "Alte întrebări",
      empty: "Încă nu sunt întrebări.",
    },
    blog: {
      title: "Blog",
      description: (storeName: string) => `Articole de la ${storeName}.`,
      page: (n: number) => `Pagina ${n}`,
      categories: "Categoriile blogului",
      all: "Toate articolele",
      allPosts: "Toate articolele",
      by: (author: string) => `de ${author}`,
      empty: "Încă nu sunt articole.",
      emptyCategory: "Nu sunt articole în această categorie.",
    },
    cart: {
      title: "Coșul tău",
      drawerLabel: "Coșul tău",
      close: "Închide coșul",
      /** Eticheta butonului din header: numărul de produse din coș. */
      openLabel: (count: number) =>
        count === 0
          ? "Coșul tău, gol"
          : `Coșul tău, ${countOf(count, "produs", "produse", "de produse")}`,
      loading: "Se încarcă coșul…",
      loadFailed: "Nu am putut încărca coșul. Încearcă din nou.",
      retry: "Încearcă din nou",
      empty: "Coșul tău este gol",
      emptyLede: "Adaugă produse din magazin și le găsești aici.",
      suggestionsTitle: "Te-ar putea interesa",
      continueShopping: "Continuă cumpărăturile",
      viewCart: "Vezi coșul",
      checkout: "Finalizează comanda",
      checkoutBlocked: "Rezolvă mai întâi problemele de mai sus ca să poți finaliza comanda",
      shippingNote: "Transportul se calculează la finalizarea comenzii",
      linesLabel: "Produsele din coș",
      summaryTitle: "Sumar",
      /** Prețul de grup (Faza 15): linie informativă, reducerea sau avantajul sunt DEJA incluse în prețurile de mai sus. */
      groupDiscount: (name: string, percent: string, amount: string) =>
        `Reducere ${name.toLocaleLowerCase("ro-RO")} (−${percent}%), inclusă în preț: −${amount}`,
      groupPartner: (amount: string) => `Avantaj partener, inclus în preț: −${amount}`,
      products: "Produse",
      vatIncluded: (vat: string) => `din care TVA: ${vat}`,
      shipping: "Transport",
      shippingLater: "La finalizarea comenzii",
      total: "Total (TVA inclus)",
      itemCount: (count: number) => countOf(count, "produs", "produse", "de produse"),
      remove: (title: string) => `Scoate din coș: ${title}`,
      removeShort: "Scoate din coș",
      removed: (title: string) => `${title} a fost scos din coș.`,
      quantityOf: (title: string) => `Cantitate pentru ${title}`,
      decrease: "Micșorează cantitatea",
      increase: "Mărește cantitatea",
      stepNote: (step: string, unit: string, label: string | null) =>
        label
          ? `Se vinde în multipli de ${step} ${unit} (${label})`
          : `Se vinde în multipli de ${step} ${unit}`,
      minNote: (quantity: string, unit: string) => `Comandă minimă: ${quantity} ${unit}`,
      lineTotal: "Total linie",
      excluded: "Nu intră în total",
      issueUnavailable: "Produsul nu mai este disponibil și nu intră în total. Scoate-l din coș.",
      issueExceeds: (available: string) => `Sunt disponibile doar ${available}.`,
      issueAdjust: (available: string) => `Ajustează la ${available}`,
      issueInvalid: "Cantitatea nu mai este potrivită pentru acest produs. Alege altă cantitate.",
      /** Produs digital în coș cu cantitate peste 1 (Faza 14c, decizia 1): clientul decide. */
      issueDigitalQuantity:
        "Un produs digital se cumpără o singură dată. Păstrează o singură bucată.",
      issueDigitalKeepOne: "Păstrează 1 bucată",
      digitalOnce: "Produs digital: se cumpără o singură dată.",
      giftFor: (email: string) => `Voucher pentru ${email}`,
      issuePriceChanged: (from: string, to: string) =>
        `Prețul s-a schimbat: de la ${from} la ${to}.`,
      issueAcknowledge: "Am înțeles",
      issueTooExpensive: "Valoarea liniei depășește maximul permis. Scade cantitatea.",
      leadTime: (days: number) =>
        `Livrare toată odată, în aproximativ ${countOf(days, "zi", "zile", "de zile")}`,
      freeShippingRemaining: (amount: string) => `Mai ai ${amount} până la transport gratuit`,
      freeShippingReached: "Ai transport gratuit",
      freeShippingLabel: "Progres spre transport gratuit",
      /** Mesajele de după o acțiune (anunțate cu aria-live). */
      added: (title: string) => `${title} a fost adăugat în coș.`,
      updated: "Coșul a fost actualizat.",
      errors: {
        not_sellable: "Produsul nu mai poate fi comandat.",
        invalid_quantity: "Cantitatea nu este potrivită pentru acest produs.",
        unavailable: "Produsul este indisponibil.",
        exceeds_available: "Cantitatea cerută depășește stocul disponibil.",
        exceeds_limit: "Cantitatea cerută depășește limita pe linie.",
        digital_single:
          "Un produs digital se cumpără o singură dată: cantitatea poate fi cel mult 1.",
        VOUCHER_RECIPIENT_REQUIRED:
          "Scrie un email valid al destinatarului; mesajul are cel mult 500 de caractere, fără semnele «<» și «>».",
        VOUCHER_UNAVAILABLE: "Voucherele cadou nu pot fi cumpărate acum.",
        too_many_lines: "Coșul a atins numărul maxim de produse.",
        line_too_expensive: "Valoarea liniei depășește maximul permis.",
        not_in_cart: "Produsul nu mai este în coș.",
        rate_limited:
          "Prea multe modificări într-un timp scurt. Încearcă din nou peste puțin timp.",
        invalid_input: "Cererea nu este validă.",
        failed: "Nu am putut actualiza coșul. Încearcă din nou.",
      },
    },
    /** Cuponul de reducere (Faza 17a): câmpul din coș și din recapitularea comenzii. */
    coupon: {
      title: "Ai un cupon?",
      codeLabel: "Codul cuponului",
      apply: "Aplică",
      applying: "Se verifică…",
      remove: "Scoate cuponul",
      empty: "Scrie codul.",
      applied: (code: string) => `Cuponul ${code} este aplicat.`,
      inactive: (code: string, why: string) => `Cuponul ${code} nu se aplică acum. ${why}`,
      removed: "Cuponul a fost scos.",
      discountLine: (code: string) => `Reducere cupon ${code}`,
      freeShippingLater: "Transportul gratuit se aplică la finalizare, la livrările eligibile.",
      shippingCovered: (amount: string) => `Cuponul acoperă ${amount} din transport.`,
      shippingNotCovered: "Cuponul nu acoperă transportul ales.",
      shippingCoveredBy: (code: string, amount: string) =>
        `Cuponul ${code} a acoperit ${amount} din transport.`,
      reasons: {
        unavailable: "Codul nu poate fi folosit.",
        group_not_allowed: "Codul nu este valabil pentru tipul tău de cont.",
        min_subtotal: (amount: string) => `Codul se aplică de la produse de ${amount}.`,
        no_eligible_lines: "Codul nu se aplică produselor din coș.",
        first_order_only: "Codul este doar pentru prima comandă.",
        digital_cart: "Codul de transport gratuit nu se aplică produselor digitale.",
      },
      rateLimited: "Prea multe încercări. Încearcă din nou mai târziu.",
      failed: "Nu am putut verifica codul. Încearcă din nou.",
    },
    /**
     * Finalizarea comenzii (Faza 9): pagina `/checkout`, doar pentru oaspete, cu ramburs sau transfer bancar. Textele juridice
     * (acordul, butonul final) sunt PROVIZORII până la răspunsul avocatului (`docs/INTREBARI-AVOCAT.md` 7.1–7.3).
     */
    checkout: {
      title: "Finalizează comanda",
      secure: "Plată în siguranță",
      backToCart: "Înapoi la coș",
      emptyTitle: "Coșul tău este gol",
      emptyLede: "Adaugă produse în coș ca să poți finaliza o comandă.",
      blocked: "Coșul are produse care cer o decizie. Revino în coș și verifică-le.",
      loading: "Se încarcă…",
      stepLabel: (n: number, name: string) => `Pasul ${n}: ${name}`,
      done: "Completat",
      edit: "Modifică",
      continue: "Continuă",
      steps: {
        contact: "Contact",
        delivery: "Adresa de livrare",
        shipping: "Metoda de livrare",
        billing: "Facturare",
        payment: "Plata",
        review: "Sumar și acorduri",
      },
      fields: {
        email: "Adresa de email",
        phone: "Telefon",
        fullName: "Nume și prenume",
        county: "Județ",
        countyPlaceholder: "Alege județul",
        locality: "Localitate",
        localityPlaceholder: "Alege localitatea",
        localityFirst: "Alege mai întâi județul",
        street: "Strada, numărul, blocul, apartamentul",
        postalCode: "Cod poștal",
        postalHelp: "6 cifre",
        company: "Denumirea firmei",
        vatId: "CUI",
        vatHelp: "Cu sau fără prefixul RO",
        tradeRegisterNo: "Nr. de înregistrare la Registrul Comerțului (opțional)",
        note: "Observații pentru comandă (opțional)",
        installNote: "Observații pentru instalare",
      },
      contactLede: "Pe acest email și la acest telefon te anunțăm despre comandă.",
      guestNote: "Comanzi fără cont. Poți urmări comanda cu numărul ei și emailul de mai sus.",
      shippingLede: "Alege cum vrei să primești comanda.",
      shippingNeedAddress: "Completează mai întâi adresa de livrare.",
      shippingLoading: "Calculăm livrarea…",
      shippingFallback:
        "Tarifele curierului nu au putut fi cerute acum; am folosit tarifele magazinului pentru zona ta.",
      shippingIncomplete:
        "Pentru unele produse lipsesc greutatea sau dimensiunile: costul de transport poate fi ajustat de magazin.",
      free: "Gratuit",
      days: (n: number) =>
        n === 0
          ? "Disponibil imediat"
          : `Livrare în aproximativ ${countOf(n, "zi", "zile", "de zile")}`,
      pickup: "Ridicare personală",
      pickupLede: "De la sediul magazinului, fără cost de transport.",
      pickupAddress: (address: string) => `Adresa de ridicare: ${address}`,
      pickupFrom: (address: string) => `Ridicare personală de la: ${address}`,
      pickupHours: (hours: string) => `Program de ridicare: ${hours}`,
      // cu ridicare personală, adresa cerută la pasul 2 nu e o adresă de livrare: e adresa clientului, pentru contact și facturare
      stepsPickup: { delivery: "Adresa ta (contact și facturare)" },
      billingSamePickup: "Aceleași date ca la adresa ta",
      demoBadge: "DEMO",
      demoNote: "Tarif demonstrativ, nu un tarif real de curierat.",
      leadTime: (days: number) =>
        `Livrare toată odată, în aproximativ ${countOf(days, "zi", "zile", "de zile")} (cel mai lung termen din comandă).`,
      groundNotice:
        "Livrarea se face la adresă, la nivelul solului. Descărcarea și manipularea produselor sunt în sarcina clientului.",
      billingSame: "Aceleași date ca la livrare",
      billingOther: "Altă adresă de facturare",
      companyToggle: "Facturează pe firmă (persoană juridică)",
      cuiCheck: "Verifică CUI",
      cuiChecking: "Se verifică…",
      cuiFormat: "CUI-ul nu are un format valid (2–10 cifre, cu sau fără RO).",
      cuiCheckDigit: "CUI-ul nu este valid (cifra de control nu se potrivește).",
      cuiVerified: (name: string) => `Firmă găsită în registrul ANAF: ${name}.`,
      cuiUnverified:
        "Nu am putut verifica CUI-ul în registrul ANAF acum. Poți continua: comanda se plasează, iar CUI-ul rămâne marcat «neverificat».",
      cuiNotFound: "CUI-ul nu apare în registrul ANAF. Verifică-l; poți continua dacă ești sigur.",
      useCompanyName: "Folosește denumirea din registru",
      paymentLede: "Alege cum plătești.",
      paymentCod: "Ramburs (plata la livrare)",
      paymentCodHelp: (fee: string) =>
        `Plătești curierului la primirea coletului. Taxă de ramburs: ${fee}.`,
      paymentCodFree: "Plătești curierului la primirea coletului.",
      // ridicare personală: nu există curier, plata se face în magazin (decizia 2026-11-19)
      paymentCodHelpPickup: (fee: string) =>
        `Plătești în magazin la ridicare. Taxă de ramburs: ${fee}.`,
      paymentCodFreePickup: "Plătești în magazin la ridicare.",
      // transport paletizat (decizia 2026-11-22): rambursul rămâne, dar transportatorul nu acceptă numerar
      paymentCodHelpPallet: (fee: string) =>
        `Plata la livrare doar cu cardul; curierul nu acceptă numerar. Taxă de ramburs: ${fee}.`,
      paymentCodFreePallet: "Plata la livrare doar cu cardul; curierul nu acceptă numerar.",
      offerPallet: "Transport paletizat (marfă grea sau voluminoasă)",
      palletNotice:
        "Livrarea se face la adresă, la nivelul solului; descărcarea și manipularea sunt în sarcina clientului.",
      palletCount: (count: number) =>
        `Estimare: ${countOf(count, "palet", "paleți", "de paleți")}.`,
      paymentCard: "Card online",
      paymentCardHelp:
        "Plătești acum, pe pagina securizată a procesatorului de plăți. Nu păstrăm datele cardului. Dacă plata nu reușește, comanda rămâne în așteptare și o poți reîncerca.",
      paymentTransfer: "Transfer bancar",
      paymentTransferHelp:
        "Plătești în avans, prin transfer. Rezervăm produsele până la termenul de plată; după el comanda se anulează automat.",
      unavailable: "Indisponibil",
      codReasons: {
        has_on_order_line:
          "Rambursul nu e disponibil pentru comenzile cu produse «La comandă»: plata se face în avans, prin transfer bancar.",
        over_limit_individual: (limit: string) =>
          `Rambursul nu e disponibil pentru comenzi peste ${limit}. Alege transferul bancar.`,
        over_limit_company: (limit: string) =>
          `Pentru firme, rambursul nu e disponibil peste ${limit}. Alege transferul bancar.`,
      },
      bankTitle: "Datele pentru transfer",
      bankHolder: "Beneficiar",
      bankName: "Banca",
      bankIban: "IBAN",
      bankReference: "La detalii, scrie numărul comenzii (îl primești după plasare).",
      bankMissing:
        "Datele bancare ale magazinului nu sunt completate: transferul nu poate fi folosit acum.",
      bankDeadline: (when: string) => `Produsele sunt rezervate până la ${when}.`,
      reviewLede: "Verifică comanda înainte să o plasezi.",
      summary: "Sumarul comenzii",
      products: "Produse",
      shipping: "Transport",
      codFee: "Taxă de ramburs",
      total: "Total de plată",
      vatIncluded: (vat: string) => `din care TVA: ${vat}`,
      installLabel: "Doresc o ofertă pentru instalare",
      installHelp: "Nu schimbă totalul comenzii; te contactăm cu o ofertă separată.",
      consentLinks: { terms: "Termeni și condiții", privacy: "Politica de confidențialitate" },
      consentRequired: "Bifează acordul ca să poți plasa comanda.",
      placeOrder: "Plasează comanda",
      placing: "Se plasează comanda…",
      draftNotice: "Textele juridice sunt în curs de redactare.",
      /** Voucherul cadou (Faza 15c). */
      voucher: {
        title: "Ai un voucher cadou?",
        help: "Voucherul e o plată, nu o reducere: se scade din suma de plătit. Nu se transformă în bani și nu se folosește împreună cu punctele.",
        codeLabel: "Codul voucherului",
        apply: "Aplică voucherul",
        applying: "Se verifică…",
        remove: "Renunță la voucher",
        empty: "Scrie codul voucherului.",
        applied: (balance: string, remaining: string) =>
          `Voucher aplicat. Sold: ${balance}; după comandă rămân ${remaining}.`,
        line: (lastFour: string) => `Voucher …${lastFour}`,
        payable: "De plătit",
        blockedByPoints:
          "Pe aceeași comandă folosești fie puncte, fie voucher: renunță la puncte ca să folosești un voucher.",
        dropPoints: "Renunță la puncte și folosește un voucher",
        dropVoucher: "Renunță la voucher și folosește punctele",
        paymentLabel: "Voucher cadou",
        paymentHelp: "Voucherul acoperă toată comanda: nu mai ai nimic de plătit.",
        consentTitle: "Cumpărarea unui voucher cadou",
        consentRequired: "Bifează acordul pentru voucher ca să poți plasa comanda.",
        accessNote: "Voucherul cadou se trimite pe email destinatarului, după confirmarea plății.",
      },
      /** Punctele de loialitate (Faza 15b). */
      loyalty: {
        title: "Puncte de loialitate",
        blockedByVoucher:
          "Pe aceeași comandă folosești fie puncte, fie voucher: renunță la voucher ca să folosești punctele.",
        balance: (points: string, value: string) => `Ai ${points} (${value}). Folosește-le?`,
        max: (points: string, value: string) =>
          `La comanda aceasta poți folosi cel mult ${points} (${value}). Transportul se plătește mereu în bani.`,
        min: (points: string) => `Poți folosi cel puțin ${points} odată.`,
        slider: "Câte puncte folosești",
        useMax: "Folosește maximum",
        useNone: "Nu folosi puncte",
        applied: (points: string, value: string) => `Folosești ${points}: −${value}`,
        none: "Nu folosești puncte la comanda aceasta.",
        discount: "Reducere din puncte",
        pdpMember: (points: string) => `Primești ${points} la această achiziție.`,
        pdpGuest: (points: string) => `Creează cont și primești ${points} la această achiziție.`,
        cartHint: (points: string, value: string) =>
          `Ai ${points} (${value}). Le poți folosi la finalizarea comenzii.`,
        earnMember: (points: string) => `Vei primi ${points}`,
        earnGuest: (points: string) => `Creează cont și primești ${points}`,
      },
      errors: {
        invalid: "Verifică câmpurile marcate.",
        email: "Scrie o adresă de email validă.",
        phone: "Scrie un număr de telefon românesc valid (de exemplu 0722 123 456).",
        required: "Completează acest câmp.",
        postal: "Codul poștal are exact 6 cifre.",
        county: "Alege județul.",
        locality: "Alege localitatea.",
        offer: "Alege metoda de livrare.",
        method: "Alege metoda de plată.",
        company: "Scrie denumirea firmei.",
        rateLimited: "Prea multe cereri într-un timp scurt. Încearcă din nou peste puțin timp.",
        failed: "Nu am putut plasa comanda. Încearcă din nou; coșul tău a rămas neschimbat.",
        CHECKOUT_CONSENT_CHANGED:
          "Termenii și condițiile sau Politica de confidențialitate s-au actualizat. Reîncarcă pagina, citește textele și bifează din nou acordul. Coșul tău a rămas neschimbat.",
        ORDER_TOTAL_CHANGED:
          "Totalul comenzii s-a schimbat față de cel afișat. L-am actualizat; verifică-l și plasează din nou. Dacă aveai un cupon, l-am scos din coș.",
        COUPON_RATE_LIMITED:
          "Prea multe încercări cu un cupon. Scoate cuponul ca să plasezi comanda fără el sau încearcă din nou mai târziu.",
        ORDER_CART_CHANGED:
          "Coșul s-a schimbat în timp ce plasai comanda. Verifică-l și încearcă din nou.",
        VOUCHER_INVALID: "Cod invalid sau expirat",
        VOUCHER_BALANCE_CHANGED:
          "Soldul voucherului s-a schimbat între timp. Am actualizat suma; verifică-o și plasează din nou.",
        VOUCHER_WITH_POINTS:
          "Pe aceeași comandă folosești fie puncte, fie voucher: renunță la una dintre variante ca să o folosești pe cealaltă.",
        VOUCHER_NOT_APPLICABLE:
          "Un voucher cadou nu poate plăti alt voucher cadou: adaugă și alte produse ca să îl folosești.",
        VOUCHER_UNAVAILABLE: "Voucherele cadou nu pot fi folosite acum.",
        VOUCHER_RECIPIENT_REQUIRED: "Scrie emailul destinatarului voucherului.",
        VOUCHER_RATE_LIMITED: "Prea multe coduri greșite. Încearcă din nou mai târziu.",
        ORDER_VOUCHER_CONSENT_REQUIRED: "Bifează acordul pentru voucher ca să poți plasa comanda.",
        ORDER_CART_NOT_READY: "Coșul are produse care cer o decizie. Revino în coș și verifică-le.",
        ORDER_OFFER_UNAVAILABLE: "Metoda de livrare aleasă nu mai este disponibilă. Alege alta.",
        ORDER_PAYMENT_METHOD_UNAVAILABLE:
          "Metoda de plată aleasă nu mai este disponibilă pentru această comandă.",
        ORDER_PAYMENT_METHOD_UNKNOWN: "Metoda de plată aleasă nu este disponibilă.",
        ORDER_BANK_DETAILS_MISSING: "Transferul bancar nu este disponibil acum. Alege altă metodă.",
        ORDER_CARD_UNAVAILABLE: "Plata cu cardul nu este disponibilă acum. Alege altă metodă.",
        ORDER_COUNTRY_NOT_ALLOWED: "Livrăm doar în România.",
        ORDER_CUI_INVALID: "CUI-ul nu este valid.",
        ORDER_DIGITAL_NOT_SUPPORTED: "Produsele digitale nu se pot include într-o ofertă de plată.",
        ORDER_LOGIN_REQUIRED:
          "Pentru produsele digitale ai nevoie de un cont. Autentifică-te; coșul se păstrează.",
        ORDER_EMAIL_NOT_VERIFIED:
          "Confirmă adresa de email a contului ca să poți comanda produse digitale.",
        ORDER_DIGITAL_CONSENT_REQUIRED:
          "Bifează solicitarea de livrare imediată a conținutului digital ca să poți plasa comanda.",
        ORDER_DIGITAL_QUANTITY:
          "Un produs digital se cumpără o singură dată. Revino în coș și păstrează o bucată.",
        ORDER_GUEST_CHECKOUT_DISABLED: "Comenzile fără cont nu sunt activate în acest magazin.",
        ORDER_POINTS_UNAVAILABLE:
          "Punctele nu se pot folosi acum. Am actualizat totalul; verifică-l și plasează din nou.",
        ORDER_POINTS_INVALID:
          "Numărul de puncte ales nu mai este valabil. Alege din nou câte folosești.",
        LOYALTY_INSUFFICIENT_POINTS:
          "Nu mai ai destule puncte. Am actualizat soldul; alege din nou câte folosești.",
        ORDER_QUANTITY_INVALID: "Cantitatea unui produs nu este valabilă. Revino în coș.",
        STOCK_INSUFFICIENT:
          "Unul dintre produse nu mai este disponibil în cantitatea cerută. Revino în coș.",
        VALIDATION_ERROR: "Verifică datele introduse.",
      },
    },
    /** Oferta de plată (Faza 11): pagina de la linkul primit de la magazin. */
    offer: {
      pageTitle: "Ofertă de plată",
      title: (number: string) => `Oferta ${number}`,
      lede: "Ți-am pregătit această ofertă. Verifică produsele, livrarea și totalul, apoi plătește cu cardul.",
      validUntil: (when: string) => `Valabilă până la ${when}`,
      productsHeading: "Produse",
      quantity: "Cantitate",
      unitPrice: "Preț unitar",
      lineTotal: "Total",
      onOrder: (days: number) => `La comandă, aproximativ ${days} zile`,
      limited: "Stoc limitat",
      totalsHeading: "Totaluri",
      products: "Produse",
      shipping: "Livrare",
      shippingFree: "Gratuit",
      vat: "din care TVA",
      total: "Total de plată (TVA inclus)",
      deliveryHeading: "Livrare",
      deliveryCourier: (name: string, line: string) => `${name}, ${line}`,
      deliveryPickup: "Ridicare personală de la sediul magazinului",
      consentError: "Bifează acordul ca să poți plăti.",
      pay: "Plătește cu cardul",
      paying: "Se pornește plata…",
      paymentNote:
        "Plata se face pe pagina securizată a procesatorului de plăți. Comanda se creează abia când plătești.",
      draftNotice: "Textele juridice sunt în curs de redactare.",
      converted: {
        /** Oferta a devenit comandă, plata a rămas neterminată și se mai poate continua. */
        continueTitle: "Comanda ta a fost creată",
        continueBody:
          "Plata cu cardul nu s-a finalizat încă. Poți continua de unde ai rămas, fără să plasezi o comandă nouă.",
        continue: "Continuă plata",
        continuing: "Se pornește plata…",
        errors: {
          unavailable:
            "Plata nu mai poate fi continuată din acest link. Contactează magazinul și te ajutăm.",
          rateLimited: "Prea multe încercări. Așteaptă un minut și încearcă din nou.",
          failed: "Nu am putut continua plata. Încearcă din nou.",
        },
        /** Oferta a devenit comandă, iar comanda e plătită, anulată sau fereastra plății a trecut. */
        title: "Oferta a fost deja folosită",
        body: "Pentru această ofertă există deja o comandă. Dacă ai întrebări despre ea, contactează magazinul.",
      },
      unavailable: {
        title: "Oferta nu mai este disponibilă",
        body: "Linkul nu mai este valabil. Contactează magazinul și îți pregătim o ofertă nouă.",
        home: "Înapoi în magazin",
      },
      errors: {
        consent: "Bifează acordul ca să poți plăti.",
        consentChanged:
          "Termenii și condițiile sau Politica de confidențialitate s-au actualizat. Reîncarcă pagina, citește textele și bifează din nou acordul.",
        unavailable:
          "Oferta nu mai este disponibilă. Contactează magazinul și îți pregătim una nouă.",
        cardUnavailable:
          "Plata cu cardul nu este disponibilă acum. Încearcă mai târziu sau contactează magazinul.",
        rateLimited: "Prea multe încercări. Așteaptă un minut și încearcă din nou.",
        failed: "Nu am putut porni plata. Încearcă din nou.",
      },
    },
    /** Confirmarea comenzii și urmărirea ei (fără cont). */
    /** Plata cu cardul pe vitrină (Faza 10): pagina de retur și de așteptare, reîncercarea și pagina DEMO. */
    cardPayment: {
      title: "Plata cu cardul",
      orderLine: (number: string) => `Comanda ${number}`,
      states: {
        checking: {
          title: "Verificăm plata",
          body: "Procesatorul de plăți ne confirmă plata. Rămâi pe pagină: durează de obicei câteva secunde.",
          slow: "Încă nu am primit confirmarea. Poți aștepta în continuare sau poți reîncerca plata.",
        },
        paid: {
          title: "Plata a fost confirmată",
          body: (number: string) => `Comanda ${number} este confirmată.`,
        },
        failed: {
          title: "Plata nu a reușit",
          body: "Plata a fost refuzată sau anulată. Comanda ta rămâne în așteptare, dar produsele nu mai sunt rezervate până o reîncerci.",
        },
        cancelled: {
          title: "Comanda a fost anulată",
          body: "Termenul de plată a expirat și comanda a fost anulată. Poți plasa o comandă nouă.",
        },
        stockLost: {
          title: "Comanda a fost anulată",
          body: "Plata a ajuns după expirarea rezervării, iar produsele nu mai sunt în stoc. Comanda a fost anulată, iar suma plătită va fi returnată.",
        },
        voucherLost: {
          title: "Comanda a fost anulată",
          body: "Plata cu cardul a ajuns după ce voucherul folosit nu mai avea soldul necesar. Comanda a fost anulată, iar suma plătită cu cardul va fi returnată.",
        },
        attention: {
          title: "Verificăm plata",
          body: "Suma sau moneda raportată de procesator nu corespunde comenzii. O verificăm noi și te contactăm; nu ai nimic de făcut acum.",
        },
      },
      retry: {
        button: "Reîncearcă plata",
        starting: "Se pornește plata…",
        until: (when: string) => `Poți reîncerca până la ${when}.`,
        failed: "Nu am putut porni plata. Încearcă din nou.",
        unavailable: "Plata cu cardul nu este disponibilă acum. Încearcă mai târziu.",
        noStock:
          "Produsele din comandă nu mai sunt în stoc în cantitatea comandată, deci plata nu poate fi reluată. Nu s-a încasat nimic.",
        expired: "Termenul de reîncercare a expirat.",
        voucher:
          "Voucherul folosit la această comandă nu mai are soldul necesar, deci plata nu poate fi reluată. Nu s-a încasat nimic. Poți plasa o comandă nouă.",
      },
      link: {
        title: "Plătește comanda",
        body: (number: string, amount: string) =>
          `Comanda ${number}, în valoare de ${amount}. Plata se face pe pagina securizată a procesatorului de plăți.`,
        pay: "Plătește cu cardul",
        invalidTitle: "Linkul de plată nu mai este valabil",
        invalidBody:
          "Comanda a fost deja plătită sau anulată, ori termenul de reîncercare a expirat. Poți verifica starea comenzii în urmărire.",
      },
      track: "Vezi comanda în urmărire",
      home: "Înapoi în magazin",
      noAccess: "Nu putem arăta starea acestei plăți de pe acest dispozitiv.",
      noAccessBody:
        "Pentru siguranță, starea plății se vede doar de pe dispozitivul cu care ai plasat comanda. Poți folosi urmărirea comenzii, cu numărul ei și emailul.",
      demo: {
        title: "Plată DEMO",
        note: "Pagină de test: simulează procesatorul de plăți. Nu există într-un magazin real.",
        order: (number: string, amount: string) => `Comanda ${number}, ${amount}`,
        pay: "Plătește",
        payWrong: "Plătește altă sumă",
        fail: "Refuză plata",
        cancel: "Anulează plata",
        triple: "Plătește, cu notificarea trimisă de 3 ori",
        sent: "Notificarea a fost trimisă. Te ducem înapoi la comandă.",
        notFound: "Plata nu există.",
      },
    },
    order: {
      confirmationTitle: "Comanda a fost plasată",
      confirmationLede: (number: string) => `Numărul comenzii tale este ${number}.`,
      keepNumber: "Păstrează numărul comenzii și emailul: cu ele poți urmări comanda.",
      noAccess: "Nu mai avem această comandă deschisă în browserul tău.",
      noAccessLede: "Pentru a o vedea, folosește urmărirea comenzii, cu numărul ei și emailul.",
      trackLink: "Urmărește comanda",
      whatNext: "Ce urmează",
      nextCod: "Comanda este confirmată. Plătești curierului la primirea coletului.",
      nextCodPickup: "Comanda este confirmată. Plătești în magazin la ridicare.",
      nextCodPallet:
        "Comanda este confirmată. Plata la livrare doar cu cardul; curierul nu acceptă numerar.",
      nextCardPaid: "Plata cu cardul a fost confirmată, iar comanda este confirmată.",
      stockLostNotice:
        "Plata a ajuns după expirarea rezervării, iar produsele nu mai sunt în stoc. Comanda a fost anulată, iar suma plătită va fi returnată.",
      /** Voucherul cadou pe pagina comenzii (Faza 15c). */
      voucherRemaining: "Sold rămas pe voucher după această comandă",
      nextVoucherPaid:
        "Comanda e plătită integral cu voucherul și confirmată: nu mai ai nimic de plătit.",
      transferAmount: "Suma de plătit prin transfer",
      voucherLostNotice:
        "Plata cu cardul a ajuns după ce voucherul folosit nu mai avea soldul necesar. Comanda a fost anulată, iar suma plătită cu cardul va fi returnată.",
      nextTransfer: (deadline: string) =>
        `Plătește prin transfer bancar până la ${deadline}. Rezervăm produsele până atunci; după termen comanda se anulează automat.`,
      // comandă 100% digitală cu transfer bancar (Faza 14c): nu există stoc rezervat, accesul vine după confirmarea plății
      nextTransferDigital: (deadline: string) =>
        `Plătește prin transfer bancar până la ${deadline}; după termen comanda se anulează automat. Accesul la produsele digitale se activează după ce confirmăm plata.`,
      nextEmail:
        "Emailul de confirmare nu se trimite încă; păstrează această pagină sau numărul comenzii.",
      deliveryDigital: "Acces digital în cont (fără livrare)",
      digitalAccess: {
        title: "Produse digitale",
        where: "Le găsești în contul tău, la «Produsele mele digitale».",
        open: "Deschide «Produsele mele digitale»",
        activeNow: "Accesul este activ.",
        afterPayment: "Accesul se activează imediat ce plata e confirmată.",
        afterDelivery:
          "Plata se face la livrare: accesul se activează după livrarea confirmată a produselor fizice, nu la plata către curier.",
        consentHeading: "Solicitarea ta de livrare imediată",
      },
      delivery: "Livrare",
      deliveryTo: "Livrare în",
      pickupLabel: "Ridicare",
      pickupFrom: "Ridicare personală de la:",
      pickupHours: "Program de ridicare:",
      pickupNoAddress: "Ridicare personală",
      estimate: (days: number) => `Estimare: aproximativ ${countOf(days, "zi", "zile", "de zile")}`,
      leadTime: (days: number) =>
        `Comanda se livrează toată odată, în aproximativ ${countOf(days, "zi", "zile", "de zile")}.`,
      installRequested: "Ai cerut o ofertă pentru instalare; te contactăm.",
      payment: "Plată",
      paymentMethods: {
        cod: "Ramburs (la livrare)",
        bank_transfer: "Transfer bancar",
        card: "Card online",
        voucher: "Voucher cadou",
      } as Record<string, string>,
      // ridicare personală: același ramburs, plătit în magazin
      paymentMethodsPickup: {
        cod: "Ramburs (în magazin, la ridicare)",
      } as Record<string, string>,
      // transport paletizat: același ramburs, doar cu cardul la livrare
      paymentMethodsPallet: {
        cod: "Ramburs (la livrare, doar cu cardul; curierul nu acceptă numerar)",
      } as Record<string, string>,
      status: "Stare",
      statuses: {
        pending: "În așteptare",
        confirmed: "Confirmată",
        processing: "În procesare",
        completed: "Finalizată",
        cancelled: "Anulată",
        returned: "Returnată",
        draft: "Ciornă",
      } as Record<string, string>,
      paymentStatuses: {
        pending: "Neplătită",
        authorized: "Autorizată",
        paid: "Plătită",
        partially_refunded: "Rambursată parțial",
        refunded: "Rambursată",
        failed: "Eșuată",
        cancelled: "Anulată",
        chargeback: "Contestată",
      } as Record<string, string>,
      fulfillmentStatuses: {
        unfulfilled: "Se pregătește",
        partially_fulfilled: "Parțial pregătită",
        fulfilled: "Pregătită",
        in_transit: "În curs de livrare",
        delivered: "Livrată",
        returned: "Returnată",
        cancelled: "Anulată",
      } as Record<string, string>,
      lines: "Produse",
      total: "Total",
      placedOn: (date: string) => `Plasată pe ${date}`,
      /** Punctele de loialitate ale comenzii (Faza 15b). */
      pointsUsed: (points: string) => `Ai folosit ${points} la această comandă.`,
      pointsToEarn: (points: string) =>
        `Primești ${points} după livrare, când se încheie termenul de retur.`,
      trackTitle: "Urmărește comanda",
      trackLede: "Introdu numărul comenzii și emailul folosit la plasare.",
      trackNumber: "Numărul comenzii",
      trackEmail: "Adresa de email",
      trackSubmit: "Caută comanda",
      trackSearching: "Se caută…",
      trackNotFound:
        "Nu am găsit o comandă cu aceste date. Verifică numărul și emailul și încearcă din nou.",
      trackRateLimited: "Prea multe încercări. Așteaptă un minut și încearcă din nou.",
      trackInvalid: "Completează numărul comenzii și un email valid.",
    },
    /** Paginile legale PROVIZORII: nu au text juridic; cele reale vin în Faza 16. */
    legalDraft: {
      badge: "În curs de redactare",
      lede: "Această pagină nu conține încă textul final. Documentele juridice ale magazinului sunt în curs de redactare și vor fi publicate aici.",
      terms: "Termeni și condiții",
      privacy: "Politica de confidențialitate",
      back: "Înapoi la finalizarea comenzii",
      backHome: "Înapoi la pagina de start",
    },
    legalPage: {
      version: (version: number, date: string) => `Versiunea ${version}, în vigoare din ${date}`,
      print: "Imprimă",
    },
    header: {
      mainNav: "Navigare principală",
      openMenu: "Deschide meniul",
      closeMenu: "Închide meniul",
      menuTitle: "Meniu",
      products: "Produse",
      allProducts: "Toate produsele",
      seeAllIn: (name: string) => `Tot din ${name}`,
      searchLabel: "Caută în magazin",
      searchPlaceholder: "Caută produse, mărci sau coduri",
      searchSoon: "Căutarea va fi disponibilă în curând.",
      suggestions: "Sugestii de căutare",
      suggestCategory: "Categorie",
      suggestBrand: "Marcă",
      account: "Contul meu",
      wishlist: "Favorite",
      wishlistSoon: "Favoritele vor fi disponibile în curând.",
      cart: "Coșul tău",
      /** Doar în previzualizări și galerie, unde coșul e structură fără funcționalitate. */
      cartSoon: "Coșul nu e activ în această previzualizare.",
      call: (phone: string) => `Sună la ${phone}`,
    },
    footer: {
      label: "Subsol",
      shop: "Magazin",
      info: "Informații",
      contact: "Contact",
      legal: "Informații legale",
      allProducts: "Toate produsele",
      links: {
        delivery: "Livrare și plată",
        warranty: "Garanții",
        faq: "Întrebări frecvente",
        about: "Despre noi",
        contact: "Contact",
        terms: cmsMenuLabelsRo.terms,
        privacy: cmsMenuLabelsRo.privacy,
        cookies: "Politica de cookie-uri",
        returns: "Retur și drept de retragere",
      },
      anpc: "ANPC",
      sal: "Soluționarea alternativă a litigiilor (SAL)",
      odr: "Soluționarea online a litigiilor (SOL)",
      vatId: (value: string) => `CUI: ${value}`,
      tradeRegister: (value: string) => `Reg. com.: ${value}`,
      copyright: (year: number, name: string) => `© ${year} ${name}`,
    },
    /** Stările de pagină întreagă ale vitrinei: 404, eroare, mentenanță, încărcare. */
    states: {
      notFound: {
        title: "Pagina nu a fost găsită",
        description: "Adresa nu există sau pagina a fost mutată. Poți începe de la prima pagină.",
        home: "Înapoi la prima pagină",
        categories: "Sau alege o categorie",
      },
      error: {
        title: "Ceva nu a mers bine",
        description:
          "Pagina nu a putut fi încărcată. Încearcă din nou; dacă problema continuă, revino puțin mai târziu.",
        retry: "Reîncearcă",
        home: "Prima pagină",
        reference: (digest: string) => `Cod de referință: ${digest}`,
      },
      maintenance: {
        title: "Revenim în curând",
        description:
          "Magazinul este în mentenanță. Revino peste puțin timp; mulțumim pentru răbdare.",
      },
      loading: "Se încarcă pagina…",
    },
    /** Consimțământul pentru cookie-uri: implicit refuzat; butoanele «Refuz» și «Acceptă tot» sunt egale ca importanță. */
    consent: {
      region: "Cookie-uri",
      title: "Folosim cookie-uri",
      body: "Cookie-urile necesare fac site-ul să funcționeze și sunt mereu active. Pentru statistici și marketing avem nevoie de acordul tău; până atunci rămân oprite.",
      policy: "Politica de cookie-uri",
      reject: "Refuz",
      accept: "Acceptă tot",
      preferences: "Preferințe",
      dialogTitle: "Preferințele pentru cookie-uri",
      dialogBody: "Alege ce categorii permiți. Poți schimba oricând alegerea din subsolul paginii.",
      close: "Închide fereastra",
      save: "Salvează alegerea",
      necessary: {
        title: "Necesare",
        description:
          "Sesiune, coș, securitate. Fără ele site-ul nu funcționează; sunt mereu active.",
      },
      analytics: {
        title: "Statistici",
        description: "Ne arată cum este folosit magazinul, ca să îl îmbunătățim.",
      },
      marketing: {
        title: "Marketing",
        description: "Reclame și mesaje potrivite intereselor tale, pe alte site-uri.",
      },
      footerLink: "Setările cookie-urilor",
    },
    /** Pagina principală: numele și fraza magazinului vin din setări; aici doar textele generice ale secțiunilor. */
    /** Listele de produse (categorie, magazin), cardul de produs și pagina de produs. */
    catalog: {
      breadcrumbs: { label: "Firimituri", home: "Acasă", shop: "Produse" },
      shop: {
        title: "Toate produsele",
        metaDescription: (store: string) => `Toate produsele din magazinul ${store}.`,
      },
      total: (n: number) => produse(n),
      subcategories: "Subcategorii",
      filters: {
        title: "Filtre",
        openSheet: (count: number) => (count > 0 ? `Filtrează (${count})` : "Filtrează"),
        apply: "Aplică filtrele",
        clear: "Șterge toate filtrele",
        brand: "Marcă",
        min: "De la",
        max: "Până la",
        rangeLabel: (name: string, unit: string | null) => (unit ? `${name} (${unit})` : name),
        sliderMin: (name: string) => `${name}, valoarea minimă`,
        sliderMax: (name: string) => `${name}, valoarea maximă`,
        active: "Filtre active",
        remove: (label: string) => `Elimină filtrul ${label}`,
        rangeChip: (name: string, text: string) => `${name}: ${text}`,
        optionChip: (name: string, value: string) => `${name}: ${value}`,
        noResults: {
          title: "Niciun produs nu se potrivește filtrelor",
          description: "Elimină unele filtre ca să vezi mai multe produse.",
        },
      },
      search: {
        title: (query: string) => `Rezultate pentru „${query}”`,
        heading: "Căutare",
        tooShort: "Scrie cel puțin două caractere ca să căutăm în magazin.",
        empty: (query: string) => `Nu am găsit produse pentru „${query}”.`,
        emptyHelp: "Verifică scrierea sau încearcă un cuvânt mai scurt, ori alege o categorie.",
        metaTitle: "Căutare",
      },
      brandPage: {
        title: (name: string) => name,
        metaDescription: (name: string, store: string) =>
          `Produsele mărcii ${name} din magazinul ${store}.`,
        crumb: "Mărci",
      },
      collectionPage: { crumb: "Colecții" },
      sort: {
        label: "Sortează după",
        recommended: "Recomandate",
        new: "Cele mai noi",
        price_asc: "Preț crescător",
        price_desc: "Preț descrescător",
        name_asc: "Nume, de la A la Z",
      },
      pagination: {
        label: "Paginare",
        previous: "Pagina anterioară",
        next: "Pagina următoare",
        page: (n: number) => `Pagina ${n}`,
        current: (page: number, total: number) => `Pagina ${page} din ${total}`,
      },
      empty: {
        title: "Nu am găsit produse aici",
        description: "Încearcă o altă categorie sau vezi toate produsele.",
        action: "Vezi toate produsele",
      },
      card: {
        from: (price: string) => `de la ${price}`,
        noPrice: "Fără preț",
        /** Butonul de sub preț (`cardPurchaseAction`); numele accesibil începe cu textul vizibil și poartă numele produsului. */
        add: "Adaugă în coș",
        addLabel: (title: string) => `Adaugă în coș: ${title}`,
        choose: "Alege opțiunile",
        chooseLabel: (title: string) => `Alege opțiunile: ${title}`,
      },
      /** Prețul de grup (Faza 15): «Preț standard» tăiat și eticheta grupului, identic pe card și pe pagina produsului. */
      groupPrice: {
        standard: (price: string) => `Preț standard ${price}`,
        badgeDiscount: (name: string, percent: string) =>
          `Preț ${name.toLocaleLowerCase("ro-RO")} −${percent}%`,
        badgePartner: "Preț partener",
      },
      availability: {
        in_stock: "În stoc",
        limited: "Stoc limitat",
        limitedCount: (n: number) => `Mai sunt ${n}`,
        /** Produsele digitale nu au stoc (Faza 14c, decizia 3): «Disponibil» sau «Indisponibil», niciodată stările de stoc. */
        digitalAvailable: "Disponibil",
        on_order: "La comandă",
        onOrderDays: (days: number) =>
          days === 0
            ? "livrare imediată după confirmare"
            : `livrare în aproximativ ${countOf(days, "zi", "zile", "de zile")}`,
        unavailable: "Indisponibil",
      },
      product: {
        sku: "Cod produs",
        partNumber: "Cod producător",
        warrantyLabel: "Garanție",
        brand: "Brand",
        options: "Alege varianta",
        price: "Preț",
        priceVat: "TVA inclus",
        priceFrom: (price: string) => `de la ${price}`,
        warranty: (months: number) => countOf(months, "lună", "luni", "de luni"),
        gallery: {
          label: "Galeria produsului",
          thumbnails: "Alege imaginea",
          show: (n: number, total: number) => `Imaginea ${n} din ${total}`,
        },
        noImage: "Fără imagine",
        orderTitle: "Cum comanzi",
        orderLine: "Comenzile online vor fi disponibile în curând. Până atunci, ne poți contacta:",
        orderPhone: (phone: string) => `Telefon: ${phone}`,
        orderEmail: (email: string) => `Email: ${email}`,
        notifyTitle: "Anunță-mă când revine",
        notifyLede: "Îți trimitem un email o singură dată, când produsul revine în stoc.",
        notifyEmail: "Adresa ta de email",
        /** Formulare PROVIZORIE (decizie utilizator, 2026-11-16); formularea finală: docs/INTREBARI-AVOCAT.md. */
        notifyConsent: "Sunt de acord să primesc un singur email când produsul revine în stoc.",
        notifyConsentRequired: "Bifează acordul ca să poți trimite cererea.",
        notifyPrivacy:
          "Adresa ta de email este folosită doar pentru această notificare și se șterge după trimitere.",
        notifySubmit: "Anunță-mă",
        notifyPrivacyLink: "Politica de confidențialitate",
        notifySending: "Se trimite…",
        notifyRegistered: "Gata. Te anunțăm pe email când produsul revine în stoc.",
        notifyAvailable: "Produsul se poate comanda deja.",
        notifyInvalid: "Introdu o adresă de email validă.",
        notifyFailed: "Nu am putut înregistra cererea. Încearcă din nou puțin mai târziu.",
        notifyVariantLabel: "Pentru varianta",
        tabs: {
          label: "Detalii despre produs",
          description: "Descriere",
          specs: "Specificații",
          downloads: "Descărcări",
          parts: "Piese de schimb",
          safety: "Siguranță și producător",
        },
        specsEmpty: "Pentru acest produs nu sunt specificații.",
        specsCaption: "Specificații tehnice",
        specBool: { true: "Da", false: "Nu" },
        gpsr: {
          manufacturer: "Producător",
          responsible: "Persoana responsabilă din UE",
          warnings: "Avertismente de siguranță",
        },
        energy: {
          label: (energyClass: string) => `Clasa energetică ${energyClass}`,
          eprel: "Fișa produsului în baza de date europeană EPREL",
        },
        stickyOrder: "Cum comanzi",
        stickyNotify: "Anunță-mă",
        stickyAdd: "Adaugă în coș",
        addToCart: "Adaugă în coș",
        adding: "Se adaugă…",
        viewCart: "Vezi coșul",
        quantity: "Cantitate",
        quantityHint: (step: string, unit: string, label: string | null) =>
          label ? `${label} de ${step} ${unit}` : `multipli de ${step} ${unit}`,
        quantityTotal: (total: string, unit: string) => `În total: ${total} ${unit}`,
        /** Produs digital (Faza 14c, decizia 1): fără selector de cantitate. */
        digitalOnce: "Produs digital: se cumpără o singură dată (o bucată).",
        /** Voucherul cadou (Faza 15c): destinatarul și mesajul. */
        gift: {
          title: "Cui îi trimiți voucherul",
          recipient: "Emailul destinatarului",
          recipientHelp:
            "Voucherul ajunge pe această adresă după confirmarea plății. Poate fi și adresa ta.",
          message: "Mesaj (opțional)",
          messageHelp: (max: number) =>
            `Apare în emailul destinatarului. Cel mult ${max} de caractere.`,
          recipientInvalid: "Scrie un email valid al destinatarului.",
          messageInvalid: (max: number) =>
            `Mesajul are cel mult ${max} de caractere, fără semnele «<» și «>».`,
          note: "Un voucher din fiecare valoare pe comandă. Se cumpără cu cont și nu se transformă în bani.",
        },
        perUnit: (unit: string) => `/ ${unit}`,
        perStep: (label: string | null, step: string, unit: string) =>
          label ? `/ ${label} de ${step} ${unit}` : `/ ${step} ${unit}`,
        contactTitle: "Ai nevoie de ajutor la comandă?",
        contactLine: "Ne poți contacta direct:",
        downloads: {
          empty: "Pentru acest produs nu sunt documente de descărcat.",
          download: "Descarcă",
          language: (code: string) =>
            (
              ({
                en: "în engleză",
                ro: "în română",
                de: "în germană",
                fr: "în franceză",
              }) as Record<string, string>
            )[code] ?? `limba ${code}`,
          sizeKb: (kb: string) => `${kb} KB`,
          sizeMb: (mb: string) => `${mb} MB`,
          types: {
            energy_label: "Etichetă energetică",
            product_sheet: "Fișă de produs",
            manual: "Manual",
            ce_declaration: "Declarație CE",
            datasheet: "Fișă tehnică",
            warranty: "Garanție",
            other: "Document",
          } as Record<string, string>,
        },
        spareParts: {
          title: "Piese de schimb",
          diagramAlt: (title: string) => `Fișa explodată: ${title}`,
          number: "Nr.",
          part: "Piesă",
          price: "Preț",
          view: "Vezi piesa",
          add: "Adaugă în coș",
          addLabel: (title: string) => `Adaugă în coș: ${title}`,
          noProduct: "Piesă fără produs în magazin",
          caption: "Piesele de schimb numerotate ca în fișă",
          pointLabel: (n: number) => `Piesa ${n}`,
        },
        compatible: { title: "Se montează cu", lede: "Produse cu care funcționează împreună." },
        related: { title: "Produse asociate", lede: "Accesorii și alternative potrivite." },
      },
    },
    gallery: {
      title: "Galeria de design a vitrinei",
      note: "Doar în dezvoltare. Cele trei presets, în tema deschisă și închisă; datele sunt de demonstrație.",
      presetLabel: "Preset",
      themeLabel: "Temă",
      light: "Deschisă",
      dark: "Închisă",
      announcementDemo: "Livrare gratuită la comenzile peste suma din setări",
      announcementLinkDemo: "/livrare-si-plata",
      sections: {
        header: "Header și meniu",
        hero: "Hero fotografic",
        trust: "Bandă de încredere",
        cards: "Carduri de produs",
        buttons: "Butoane și pastile",
        search: "Căutare",
        footer: "Footer",
      },
      hero: {
        title: "Piscina ta, pregătită pentru",
        accent: "tot sezonul.",
        lede: "Pompe, filtre și accesorii alese cu grijă, livrate la tine acasă.",
        primary: "Vezi categoriile",
        secondary: "Cere o ofertă",
        mediaCaption: "Imagine demonstrativă",
      },
      trust: {
        label: "De ce să alegi acest magazin",
        items: [
          { title: "Livrare în toată țara", text: "Colete și paleți, cu urmărire." },
          { title: "Garanție", text: "Cel puțin 24 de luni la echipamente." },
          { title: "Plată sigură", text: "Card, transfer sau ramburs." },
          { title: "Ajutor la alegere", text: "Răspundem la telefon și pe email." },
        ],
      },
      cards: {
        heading: "Alese pentru tine",
        lede: "Un exemplu de card cu imagine mare, nume, preț și stare.",
        items: [
          {
            name: "Pompă de filtrare 0,5 CP",
            brand: "Marcă demo",
            price: "1.290 lei",
            status: "În stoc",
          },
          {
            name: "Filtru cu nisip 400 mm",
            brand: "Marcă demo",
            price: "890 lei",
            oldPrice: "1.050 lei",
            status: "Stoc limitat",
          },
          {
            name: "Robot de curățare automat",
            brand: "Marcă demo",
            price: "3.490 lei",
            status: "La comandă",
          },
          {
            name: "Acoperire solară 5 × 3 m",
            brand: "Marcă demo",
            price: "249 lei",
            status: "Indisponibil",
          },
        ],
      },
      buttons: {
        primary: "Adaugă în coș",
        secondary: "Vezi detalii",
        ghost: "Anulează",
        disabled: "Indisponibil",
        pills: {
          neutral: "Nou",
          success: "În stoc",
          warning: "Stoc limitat",
          problem: "Indisponibil",
          info: "La comandă",
        },
      },
      menu: [
        {
          name: "Pompe și filtrare",
          children: [
            "Pompe de recirculare",
            "Filtre cu nisip",
            "Cartușe de filtrare",
            "Accesorii hidraulice",
          ],
        },
        {
          name: "Încălzire",
          children: ["Pompe de căldură", "Schimbătoare de căldură", "Acoperiri solare"],
        },
        { name: "Curățare", children: ["Roboți", "Aspiratoare manuale", "Perii și tije"] },
        {
          name: "Tratarea apei",
          children: ["Clor și dezinfectanți", "Reglare pH", "Teste și analize"],
        },
        { name: "Iluminat", children: ["Proiectoare LED", "Transformatoare"] },
      ],
      footerCompany: {
        name: "Magazin Demo",
        tagline: "Echipamente pentru piscine",
        legalName: "Firma Demo S.R.L.",
        vatId: "RO00000000",
        tradeRegister: "J00/000/2000",
        address: "Strada Exemplu 1, București",
        phone: "0700 000 000",
        email: "contact@exemplu.test",
      },
    },
  },
  /** Descrierea bogată a produsului (randare). */
  richText: {
    tableLabel: "Tabel derulabil",
  },
} as const;

export type Messages = typeof ro;
