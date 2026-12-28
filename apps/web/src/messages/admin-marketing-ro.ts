import { pluralRo } from "@ecom/shared/plural";

/**
 * Textele ecranelor «Marketing» → «Abonați» și «Coș abandonat» (Faza 17c). Nicio valoare de business nu e scrisă în text: limitele
 * și momentele vin din setări. Adresele abonaților apar doar în listă (cu `marketing.read`) și în export (cu `marketing.manage`).
 */
export const adminMarketingRo = {
  crumb: "Abonați",
  subscribers: {
    title: "Abonați",
    description:
      "Persoanele înscrise la newsletter, cu acord și dublu opt-in. Campaniile nu se trimit din magazin: se trimit din unealta ta de email marketing, din lista descărcată de aici.",
    readOnly:
      "Poți doar să vezi abonații. Pentru dezabonare, ștergere și descărcare e nevoie de dreptul de a administra marketingul.",
    settingsLink: "Setări newsletter",
    listLabel: "Lista abonaților",
    actionsFor: (email: string) => `Acțiuni: ${email}`,
    viewsLabel: "Vederi după stare",
    views: {
      all: (n: number) => `Toți (${n})`,
      confirmed: (n: number) => `Confirmați (${n})`,
      pending: (n: number) => `În așteptare (${n})`,
      unsubscribed: (n: number) => `Dezabonați (${n})`,
    },
    status: { confirmed: "Confirmat", pending: "În așteptare", unsubscribed: "Dezabonat" },
    source: { footer: "Subsol", checkout: "Comandă", account: "Cont" },
    filters: {
      q: "Caută după adresă",
      source: "Sursă",
      allSources: "Toate",
      apply: "Filtrează",
      reset: "Șterge filtrele",
    },
    columns: {
      subscriber: "Abonat",
      status: "Stare",
      source: "Sursă",
      consent: "Acord dat la",
      actions: "Acțiuni",
    },
    withAccount: "Cu cont",
    export: {
      confirmed: "Descarcă lista (CSV): doar confirmații",
      all: "Descarcă lista (CSV): toți",
    },
    empty: {
      title: "Niciun abonat încă",
      description:
        "Abonații apar aici după ce se înscriu din subsolul magazinului sau din bifa de la comandă și confirmă prin email.",
      filtered: "Niciun abonat nu se potrivește filtrelor.",
    },
    actions: {
      unsubscribe: "Dezabonează",
      delete: "Șterge",
      cancel: "Anulează",
      close: "Închide",
      unsubscribeTitle: "Dezabonezi persoana?",
      unsubscribeText:
        "Nu va mai primi niciun email de marketing de la magazin. Se poate înscrie din nou doar ea, cu un nou email de confirmare.",
      unsubscribeConfirm: "Dezabonează",
      deleteTitle: "Ștergi abonatul?",
      deleteText:
        "Adresa dispare definitiv din listă și nu se poate recupera. Abonatul poate fi înscris din nou doar de el, cu un nou email de confirmare.",
      deleteConfirm: "Șterge definitiv",
    },
    errors: {
      generic: "Nu am putut face asta acum. Încearcă din nou.",
      MARKETING_SUBSCRIBER_NOT_FOUND: "Abonatul nu mai există.",
    } as Readonly<Record<string, string>>,
    pagination: {
      label: "Paginile listei",
      previous: "Înapoi",
      next: "Înainte",
      of: (page: number, pages: number) => `Pagina ${page} din ${pages}`,
    },
  },
  settings: {
    crumb: "Setări newsletter",
    back: "← Înapoi la abonați",
    title: "Setări newsletter",
    description:
      "Linkul de dezabonare din emailuri nu are termen și nu depinde de nimic de aici: funcționează oricând.",
    readOnly:
      "Poți doar să vezi setările. Pentru modificări e nevoie de dreptul de a administra marketingul.",
    save: "Salvează setările",
    saving: "Se salvează…",
    unsaved: "Modificări nesalvate",
    saved: "Setările au fost salvate.",
    error: "Nu am putut salva setările. Încearcă din nou.",
    fixErrors: "Corectează câmpurile marcate.",
    invalid: "Valoare invalidă.",
    sections: {
      confirmation: "Confirmarea abonării",
      welcome: "Cuponul de bun venit",
      limits: "Limite de înscriere",
    },
    fields: {
      confirmationDays: "Cât timp e valabil linkul de confirmare (zile)",
      confirmationResendHours: "Retrimiterea emailului de confirmare, cel mult o dată la (ore)",
      welcomeEnabled: "Trimite un cupon de bun venit după prima confirmare",
      welcomePercentBps: "Reducerea cuponului (puncte de bază; 1000 = 10%)",
      welcomeValidityDays: "Cuponul e valabil (zile)",
      welcomeMinSubtotalMinor: "Valoarea minimă a produselor pentru cupon (lei, opțional)",
      signupPerIpPerHour: "Înscrieri pe oră de la aceeași adresă IP",
      signupPerEmailPerDay: "Înscrieri pe zi pentru aceeași adresă de email",
      signupUnknownIpPerHour: "Înscrieri pe oră când adresa IP nu se poate stabili",
    },
    help: {
      welcomeEnabled:
        "Cuponul e unic, se folosește o singură dată, doar la prima comandă, și se trimite o singură dată pe abonat.",
      welcomeMinSubtotalMinor: "Gol = fără valoare minimă.",
    },
  },
  abandonedCart: {
    title: "Coș abandonat",
    crumb: "Coș abandonat",
    description:
      "Până la trei emailuri de reamintire către clienții cu cont care au bifat «oferte și noutăți». Nu se trimit oaspeților, nici după o comandă plasată; emailul nu conține prețuri sau cupon.",
    readOnly:
      "Poți doar să vezi cifrele și setările. Pentru modificări e nevoie de dreptul de a administra marketingul.",
    figures: {
      label: "Cifre",
      step: (n: number) => `Pas ${n}: trimise`,
      orders: "Comenzi în 7 zile după un email",
      queued: "În coadă",
      skipped: "Sărite",
      noneSkipped: "Niciun memento sărit.",
    },
    skipReasons: {
      superseded: "Pas depășit de unul următor",
      series_pause: "Pauză între serii",
      order_placed: "Clientul a plasat o comandă",
      nothing_purchasable: "Niciun produs nu mai era disponibil",
      consent_missing: "Acord retras sau lipsă",
      cart_changed: "Coșul s-a modificat",
      too_old: "Coș prea vechi",
      email_failed: "Emailul a eșuat",
      email_skipped: "Emailul a fost omis la trimitere",
    } as Readonly<Record<string, string>>,
    unknownReason: "Alt motiv",
    settings: {
      title: "Setări",
      save: "Salvează setările",
      saving: "Se salvează…",
      unsaved: "Modificări nesalvate",
      saved: "Setările au fost salvate.",
      error: "Nu am putut salva setările. Încearcă din nou.",
      fixErrors: "Corectează câmpurile marcate.",
      invalid: "Valoare invalidă.",
      sections: { timing: "Când pleacă emailurile", limits: "Limite" },
      fields: {
        stepsMinutes:
          "Cele trei momente (minute de la ultima modificare a coșului, în ordine crescătoare)",
        maxCartAgeDays: "Un coș nemodificat de mai mult de (zile) nu mai primește mementouri",
        minDaysBetweenSeries: "Pauza dintre două serii de mementouri la același client (zile)",
      },
      help: {
        stepsMinutes: "De exemplu: 60, 1440, 4320 (1 oră, 24 de ore, 72 de ore).",
      },
    },
  },
  nav: { subscribers: "Abonați", abandonedCart: "Coș abandonat" },
  count: (n: number) => pluralRo(n, "abonat", "abonați", "de abonați"),
} as const;
