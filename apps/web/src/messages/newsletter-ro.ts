import { MARKETING_CONSENT_TEXT } from "@ecom/shared/marketing-constants";

/**
 * Textele newsletterului în vitrină (Faza 17c): formularul din subsol, bifa de la comandă, paginile de confirmare și de dezabonare.
 * Textul acordului e UNUL singur (`MARKETING_CONSENT_TEXT`, din `@ecom/shared`): ce vede clientul e ce se salvează la decizie.
 * Răspunsul la înscriere e același pentru orice adresă (anti-enumerare): nu spune dacă adresa există deja.
 */
export const newsletterRo = {
  consentText: MARKETING_CONSENT_TEXT,
  footer: {
    title: "Newsletter",
    intro: "Oferte și noutăți, direct pe email.",
    label: "Adresa ta de email",
    placeholder: "adresa@exemplu.ro",
    submit: "Mă abonez",
    sending: "Se trimite…",
    sent: "Dacă adresa e validă, ți-am trimis un email. Apasă linkul din el ca să confirmi abonarea.",
    limited: "Ai încercat de prea multe ori. Mai încearcă puțin mai târziu.",
    failed: "Nu am putut trimite cererea. Mai încearcă.",
    errors: { email: "Scrie o adresă de email validă" },
  },
  checkout: {
    label: MARKETING_CONSENT_TEXT,
    help: "Opțional. Dacă nu ai cont verificat, îți trimitem un email de confirmare.",
  },
  confirm: {
    title: "Confirmă abonarea",
    help: "Apasă butonul de mai jos ca să începi să primești oferte și noutăți pe email.",
    button: "Confirmă abonarea",
  },
  unsubscribe: {
    title: "Dezabonare",
    help: "Apasă butonul de mai jos ca să nu mai primești oferte, noutăți și mementouri pe email.",
    button: "Mă dezabonez",
    reviewsNote:
      "Cererile de recenzie de după livrare sunt altceva: fiecare mesaj de acest fel are linkul lui de dezabonare, iar dacă ai cont le poți opri și din «Recenziile mele».",
    toReviews: "Recenziile mele",
  },
  result: {
    toShop: "Înapoi în magazin",
    confirmare: {
      confirmat: {
        title: "Abonarea e confirmată",
        help: "Îți mulțumim! De acum primești oferte și noutăți pe email. Te poți dezabona oricând, dintr-un click, din fiecare mesaj.",
      },
      deja: {
        title: "Abonarea era deja confirmată",
        help: "Nu mai e nimic de făcut. Te poți dezabona oricând din fiecare mesaj.",
      },
      expirat: {
        title: "Linkul a expirat",
        help: "Linkul de confirmare e valabil o perioadă limitată. Abonează-te din nou din subsolul magazinului ca să primești unul nou.",
      },
      invalid: {
        title: "Linkul nu mai e valid",
        help: "Abonează-te din nou din subsolul magazinului ca să primești un link nou.",
      },
      indisponibil: {
        title: "Abonarea nu e disponibilă acum",
        help: "Newsletterul nu e activ în acest moment. Mai încearcă mai târziu.",
      },
    },
    dezabonare: {
      gata: {
        title: "Te-ai dezabonat",
        help: "Nu vei mai primi oferte, noutăți sau mementouri pe email. Dacă te răzgândești, te poți abona din nou oricând.",
      },
      invalid: {
        title: "Linkul nu mai e valid",
        help: "Dacă ai cont, te poți dezabona și din contul tău, la «Date personale».",
      },
    },
  },
} as const;
