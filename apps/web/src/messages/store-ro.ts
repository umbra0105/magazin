/**
 * Textele care ajung în browserul vizitatorului: vitrina, contul, autentificarea. Componentele client ale paginilor publice
 * le iau de aici (`getStoreMessages`), ca textele de administrare să nu intre în JavaScript-ul lor. `ro.ts` le include,
 * deci pe server `getMessages()` arată ca înainte.
 */
import { cmsMenuLabelsRo } from "@ecom/shared/cms-texts-ro";
import { shippingTextsRo } from "@ecom/shared/shipping-texts-ro";
import { pluralRo } from "@ecom/shared/plural";
import { accountRo } from "./account-ro";
import { digitalRo } from "./digital-ro";
import { twoFactorLoginRo } from "./two-factor-ro";
import { reviewsRo } from "./reviews-ro";
import { newsletterRo } from "./newsletter-ro";
import { liveTexts } from "./editable/live";

const countOf = pluralRo;
const produse = (n: number): string => countOf(n, "produs", "produse", "de produse");

export const storeTexts = {
  /** Recenziile de produs (Faza 17b): vitrina, contul și formularul; textele stau în `reviews-ro.ts`. */
  reviews: reviewsRo,
  newsletter: newsletterRo,
  /** Contul clientului și retururile (Faza 14): textele stau în `account-ro.ts`. */
  account: accountRo,
  /** Produsele digitale (Faza 14b): pagina produsului, biblioteca clientului, erorile accesului; textele stau în `digital-ro.ts`. */
  digital: digitalRo,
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
    sessionExpired: "Sesiunea a expirat. Autentifică-te din nou.",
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
      consentLinks: { terms: "Termeni și condiții", privacy: "Politica de confidențialitate" },
      draftNotice: "Textele juridice sunt în curs de redactare.",
      consentRequired: "Bifează acordul ca să poți crea contul.",
      termsChanged:
        "Termenii și condițiile sau Politica de confidențialitate s-au actualizat: citește textele și bifează din nou.",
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
  /**
   * Vitrina (Faza 6): etichetele header-ului și footer-ului și textele de DEMONSTRAȚIE ale galeriei de design (doar în dezvoltare).
   * Componentele din `@ecom/ui` nu au text: primesc etichetele de aici.
   */
  storefront: {
    searchSelect: {
      options: "Opțiuni",
      noResults: "Niciun rezultat.",
      results: (count: number) => pluralRo(count, "rezultat", "rezultate", "de rezultate"),
    },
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
        tooLong: (max: string) => `Cel mult ${max} de caractere.`,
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
    /** Portofoliul (mini-faza `lucrari`). */
    /** Etichetele controalelor din secțiunile de pagină (textele vizibile vin din blocuri). */
    sections: {
      previous: "Lucrările anterioare",
      next: "Lucrările următoare",
      compare: "Compară fotografiile: trage cursorul",
      draft: "Ciornă",
      pause: "Oprește mișcarea din pagină",
      play: "Pornește mișcarea din pagină",
    },
    portfolio: {
      title: "Lucrări",
      description: (storeName: string) => `Lucrări făcute de ${storeName}.`,
      filterLabel: "Filtrează după tipul lucrării",
      all: "Toate",
      empty: "Încă nu sunt lucrări de arătat.",
      emptyType: "Nu sunt lucrări de acest tip.",
      open: "Vezi lucrarea",
      clientRequest: "Ce a cerut clientul",
      steps: "Ce am făcut, pe etape",
      equipment: "Echipamente folosite",
      duration: "Durată",
      beforeAfter: "Înainte și după",
      before: "Înainte",
      after: "După",
      gallery: "Fotografii",
      suitedFor: "Pentru cine se potrivește",
      costFactors: "Ce a influențat costul",
      maintenance: "Cum se întreține",
      faq: "Întrebări și răspunsuri",
      ctaTitle: "Vrei ceva asemănător?",
      cta: "Vreau ceva asemănător",
      servicePage: (title: string) => `Vezi: ${title}`,
      others: "Alte lucrări",
      allWorks: "Toate lucrările",
      /** Mesajul cu care se deschide formularul de contact. */
      contactMessage: (title: string) => `Vreau ceva asemănător cu lucrarea «${title}».\n`,
      previewEmpty: "Fotografia principală nu e aleasă.",
    },
    cart: {
      title: "Coșul tău",
      drawerLabel: "Coșul tău",
      close: "Închide coșul",
      /** Butonul notei de pe ecran cu motivul pentru care un produs nu a intrat în coș. */
      dismissNotice: "Închide mesajul",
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
      totalNoVat: "Total",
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
      accountNote: (email: string) =>
        `Ești conectat ca ${email}. Comanda apare în contul tău dacă folosești acest email.`,
      accountUnverifiedNote: (email: string) =>
        `Ești conectat ca ${email}. După ce îți confirmi emailul, comenzile făcute pe el apar în contul tău.`,
      shippingLede: "Alege cum vrei să primești comanda.",
      shippingContactLink: "Mergi la pagina de contact",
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
      pickup: shippingTextsRo.pickup,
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
      offerPallet: shippingTextsRo.offerPallet,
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
        /** «1 punct», «7 puncte», «37 de puncte»: bucata pusă în textele de mai sus, din coș și din cont. */
        pointsCount: (count: number) => countOf(count, "punct", "puncte", "de puncte"),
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
        ORDER_SHIPPING_UNAVAILABLE: "Livrarea nu e disponibilă momentan, contactează-ne.",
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
      totalNoVat: "Total de plată",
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
        "Dacă emailul de confirmare nu ajunge, comanda rămâne înregistrată: o găsești la «Urmărește comanda».",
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
    /** Funcția de retragere din contract (OUG 34/2014 art. 11^1): textele butoanelor sunt cele din lege. */
    /** Notificarea armonizată despre garanția legală (Regulamentul (UE) 2025/1960). `text` e textul fișierului oficial. */
    guarantee: {
      footer: "Garanția legală",
      summary: "Drepturile tale privind garanția legală (minimum 2 ani)",
      title: "Garanția legală",
      description: "Drepturile cumpărătorului în baza garanției legale de conformitate.",
      lede: "Notificarea Uniunii Europene despre garanția legală, pentru bunurile vândute în magazin.",
      alt: "Notificarea Uniunii Europene despre garanția legală de conformitate de minimum doi ani; textul ei este mai jos.",
      europe: "europa.eu/youreurope/garanții",
      fullSize: "Deschide notificarea la mărime completă",
      textSummary: "Textul notificării",
      close: "Închide",
      text: [
        "Protecția oferită de garanția legală minimă de doi ani pentru bunurile vândute în Uniunea Europeană",
        "Consumatorii își pot exercita drepturile în baza garanției legale de conformitate, de exemplu în cazul în care bunurile:",
        ["nu corespund descrierii;", "nu funcționează astfel cum a fost prevăzut."],
        "Vânzătorii sunt răspunzători pentru orice neconformitate care exista în momentul livrării bunurilor și care este constatată în timpul perioadei de garanție legală. Vânzătorii care se află într-o astfel de situație au obligația să ofere:",
        [
          "repararea gratuită sau înlocuirea gratuită a bunului în cauză;",
          "în unele cazuri, o reducere de preț sau rambursarea integrală.",
        ],
        "Ce puteți face dacă bunurile primite sunt neconforme:",
        [
          "contactați-l cât mai curând posibil pe vânzător pentru a-i semnala problema;",
          "furnizați o dovadă care să ateste achiziționarea bunului, de exemplu o chitanță, o factură sau un extras de cont.",
        ],
        "În unele țări, perioada de garanție legală este mai lungă. Pentru bunurile de ocazie, se poate aplica o perioadă mai scurtă, însă aceasta nu poate fi mai mică de un an.",
        "Pentru mai multe informații cu privire la drepturile pe care le aveți într-o anumită țară, scanați codul QR de mai jos sau adresați-vă vânzătorului.",
        "Vânzătorii și producătorii pot oferi și garanții comerciale, care se aplică independent de garanția legală. De exemplu, puteți vedea această etichetă GARAN, care reprezintă o garanție comercială de durabilitate oferită fără costuri suplimentare de către producător și care acoperă întregul bun.",
      ] satisfies Array<string | string[]> as Array<string | string[]>,
    },
    withdrawal: {
      link: "Retrageți-vă din contract aici",
      title: "Retragerea din contract",
      description: "Trimite declarația de retragere din contract, fără cont și fără motiv.",
      intro:
        "Te poți retrage din contract fără să explici de ce și fără cont. Completează datele de mai jos.",
      window: (days: string) => `Termenul de retragere este de ${days} de la primirea produselor.`,
      /** Durata pusă în fraza de mai sus. */
      daysCount: (days: number) => countOf(days, "zi", "zile", "de zile"),
      terms: "Condițiile de retur și rambursare",
      formLabel: "Declarația de retragere",
      name: "Nume și prenume",
      orderRef: "Numărul comenzii",
      orderRefHelp: "Îl găsești în emailul de confirmare a comenzii.",
      email: "Email pentru confirmare",
      emailHelp: "Aici primești confirmarea, cu data și ora.",
      items: "Produsele de care te retragi (opțional)",
      itemsHelp: "Dacă lași câmpul gol, declarația privește toată comanda.",
      wholeOrder: "Toată comanda",
      next: "Continuă",
      reviewTitle: "Verifică declarația",
      statement:
        "Declar că mă retrag din contractul de vânzare încheiat prin comanda de mai jos. Declarația se trimite când apeși butonul de confirmare.",
      confirm: "Confirmați retragerea",
      back: "Modifică datele",
      sending: "Se trimite…",
      doneTitle: "Declarația de retragere a fost trimisă",
      doneNumber: "Declarația nr.",
      doneAt: "Data și ora trimiterii",
      doneEmail: (email: string) =>
        `Trimitem confirmarea la ${email}. Dacă nu o vezi în câteva minute, verifică și dosarul de spam.`,
      limited:
        "Ai trimis deja mai multe declarații într-un timp scurt. Încearcă din nou peste o oră sau scrie-ne.",
      failed: "Declarația nu a putut fi trimisă. Încearcă din nou sau scrie-ne.",
      writeUs: (email: string) => `Ne poți scrie și la ${email}.`,
      errors: {
        name: {
          required: "Scrie numele și prenumele.",
          invalid: "Numele nu este valid.",
          tooLong: "Numele este prea lung.",
          link: "Nu pune adrese de internet în acest câmp.",
        },
        orderRef: {
          required: "Scrie numărul comenzii.",
          invalid: "Numărul comenzii nu este valid.",
          tooLong: "Numărul comenzii este prea lung.",
          link: "Nu pune adrese de internet în acest câmp.",
        },
        email: {
          required: "Scrie adresa de email.",
          invalid: "Adresa de email nu este validă.",
          tooLong: "Adresa de email este prea lungă.",
          link: "Nu pune adrese de internet în acest câmp.",
        },
        items: {
          required: "Completează câmpul.",
          invalid: "Textul nu este valid.",
          tooLong: "Textul este prea lung (cel mult 1.000 de caractere).",
          link: "Nu pune adrese de internet în acest câmp.",
        },
      },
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
      anpc: "ANPC – Protecția consumatorilor",
      sal: "Soluționarea alternativă a litigiilor (SAL), pictograma ANPC",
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
        lowestPrice: (price: string) => `Cel mai mic preț din ultimele 30 de zile: ${price}`,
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
        title: "Magazinul tău, pregătit pentru",
        accent: "fiecare client.",
        lede: "Produse alese cu grijă, livrate la tine acasă.",
        primary: "Vezi categoriile",
        secondary: "Cere o ofertă",
        mediaCaption: "Imagine demonstrativă",
      },
      trust: {
        label: "De ce să alegi acest magazin",
        items: [
          { title: "Livrare în toată țara", text: "Colete și paleți, cu urmărire." },
          { title: "Garanție", text: "Garanție legală de conformitate." },
          { title: "Plată sigură", text: "Card, transfer sau ramburs." },
          { title: "Ajutor la alegere", text: "Răspundem la telefon și pe email." },
        ],
      },
      cards: {
        heading: "Alese pentru tine",
        lede: "Un exemplu de card cu imagine mare, nume, preț și stare.",
        items: [
          {
            name: "Produs de exemplu A",
            brand: "Marcă demo",
            price: "1.290 lei",
            status: "În stoc",
          },
          {
            name: "Produs de exemplu B",
            brand: "Marcă demo",
            price: "890 lei",
            oldPrice: "1.050 lei",
            status: "Stoc limitat",
          },
          {
            name: "Produs de exemplu C",
            brand: "Marcă demo",
            price: "3.490 lei",
            status: "La comandă",
          },
          {
            name: "Produs de exemplu D",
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
          name: "Categoria A",
          children: ["Subcategoria A1", "Subcategoria A2", "Subcategoria A3", "Subcategoria A4"],
        },
        {
          name: "Categoria B",
          children: ["Subcategoria B1", "Subcategoria B2", "Subcategoria B3"],
        },
        {
          name: "Categoria C",
          children: ["Subcategoria C1", "Subcategoria C2", "Subcategoria C3"],
        },
        {
          name: "Categoria D",
          children: ["Subcategoria D1", "Subcategoria D2", "Subcategoria D3"],
        },
        { name: "Categoria E", children: ["Subcategoria E1", "Subcategoria E2"] },
      ],
      footerCompany: {
        name: "Magazin Demo",
        tagline: "Produse alese cu grijă",
        legalName: "Firma Demo S.R.L.",
        vatId: "RO00000000",
        tradeRegister: "J00/000/2000",
        address: "Strada Exemplu 1, București",
        phone: "0700 000 000",
        email: "contact@exemplu.test",
      },
    },
  },
  /** Descrierea bogată (randare). */
  richText: {
    tableLabel: "Tabel derulabil",
  },
  /** Răspunsurile descărcărilor din cont, pe care clientul le poate vedea direct în browser. */
  downloads: {
    loginRequired: "Autentificare necesară",
    refused: "Cerere refuzată",
    invalidRequest: "Cerere invalidă",
    tooMany: "Prea multe cereri",
    documentMissing: "Documentul nu există",
    pdfFailed: "PDF-ul nu a putut fi descărcat",
    exportFailed: "Exportul nu a putut fi pregătit",
  },
} as const;

/** Textele magazinului, cu schimbările administratorului (vezi `editable/live.ts`); `storeTexts` e doar pentru registru. */
export const storeRo = liveTexts(storeTexts);
