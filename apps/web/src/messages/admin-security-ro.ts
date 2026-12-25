/** Ecranul «Setări» → «Securitate» (Faza 18a). Cheile câmpurilor sunt cele din registrul de setări. */
export const adminSecurityRo = {
  title: "Securitate",
  description:
    "Limitele de încercări, parolele și sesiunile, adresa vizitatorului și importurile. Se schimbă rar: o valoare prea mică poate bloca clienți, una prea mare slăbește o apărare.",
  proxyWarning: {
    title: "Aplicația nu vede adresa vizitatorilor",
    body: "«Proxy-uri de încredere» este 0 într-o instalare de producție. Limitele pe adresă devin limite comune pentru toți, iar o blocare la conectare îi atinge pe toți cei care folosesc același email. Dacă în fața magazinului e un proxy (Caddy sau panoul de găzduire), scrie câte sunt, de obicei 1.",
  },
  sections: {
    twoFactor: {
      title: "Autentificare în doi pași",
      description:
        "Privește doar conturile cu acces în administrare; clienții magazinului nu văd nimic nou. Un administrator fără autentificare în doi pași este dus la configurare și nu poate face nimic altceva până nu o termină.",
    },
    proxy: {
      title: "Adresa vizitatorului",
      description:
        "0 când aplicația e expusă direct. Dacă e în spatele unui proxy și lași 0, adresa vizitatorului rămâne necunoscută și limitele slăbesc. Dacă scrii un număr mai mare decât cel real sau aplicația se poate deschide și fără proxy, oricine își alege singur adresa (antetul X-Forwarded-For) și ocolește limitele. Cu Cloudflare în față numărul rămâne cel al proxy-urilor de pe serverul tău (de obicei 1): pentru Cloudflare bifezi căsuța de mai jos.",
    },
    login: { title: "Conectare", description: "Încercări greșite, blocări și ritmul pe adresă." },
    register: {
      title: "Înregistrare",
      description: "Câte conturi noi se pot cere într-o fereastră.",
    },
    passwordReset: {
      title: "Resetarea parolei",
      description: "Câte cereri se pot trimite și cât e valabil linkul.",
    },
    emailVerification: {
      title: "Verificarea emailului",
      description: "Linkul de verificare, retrimiterile și conturile rămase neverificate.",
    },
    sessions: {
      title: "Parole și sesiuni",
      description: "Se aplică la conectările de după salvare.",
    },
    invitations: {
      title: "Invitații în administrare",
      description: "Linkurile de invitație pentru conturile cu acces la administrare.",
    },
    imports: {
      title: "Importuri",
      description:
        "Mărimea fișierelor de import și numărul de operații, ca un fișier prea mare sau repetat să nu blocheze serverul.",
    },
    images: {
      title: "Poze din linkuri",
      description:
        "Domeniile de pe care importul de produse (obișnuit și WooCommerce) poate aduce poze. Adaugă doar magazine sau servere pe care le cunoști.",
    },
  },
  fields: {
    "auth.requireAdminTwoFactor": "Obligatorie pentru toți administratorii",
    "auth.trustedProxyHops": "Proxy-uri de încredere în fața aplicației",
    "auth.behindCloudflare": "Site-ul e în spatele Cloudflare (norul portocaliu în DNS)",
    "auth.loginMaxAttempts": "Parole greșite până la blocare (email și adresă)",
    "auth.loginWindowMinutes": "Fereastra în care se numără (minute)",
    "auth.loginIpMaxAttempts": "Parole greșite de pe o adresă până la blocarea ei",
    "auth.loginRatePerMinutePerIp": "Conectări pe minut de pe o adresă",
    "auth.lockoutMinutes": "Durata de bază a unei blocări (minute)",
    "auth.lockoutThreshold": "Eșecuri pe un email până la alertă în jurnal",
    "auth.registerMaxAttempts": "Înregistrări cu același email",
    "auth.registerMaxPerIp": "Înregistrări de pe o adresă",
    "auth.registerWindowMinutes": "Fereastra în care se numără (minute)",
    "auth.passwordResetMaxAttempts": "Cereri pentru același email",
    "auth.passwordResetMaxPerIp": "Cereri de pe o adresă",
    "auth.passwordResetWindowMinutes": "Fereastra în care se numără (minute)",
    "auth.passwordResetMinutes": "Linkul de resetare e valabil (minute)",
    "auth.requireEmailVerification": "Clienții trebuie să își verifice emailul",
    "auth.emailVerificationHours": "Linkul de verificare e valabil (ore)",
    "auth.verificationResendMaxAttempts": "Retrimiteri pentru același email",
    "auth.verificationResendMaxPerIp": "Retrimiteri de pe o adresă",
    "auth.verificationResendWindowMinutes": "Fereastra retrimiterilor (minute)",
    "auth.verifyEmailMaxAttempts": "Încercări de confirmare de pe o adresă",
    "auth.verifyEmailWindowMinutes": "Fereastra confirmărilor (minute)",
    "auth.unverifiedAccountRetentionDays": "Conturile neverificate se șterg după (zile)",
    "auth.minPasswordLength": "Lungimea minimă a parolei",
    "auth.customerSessionDays": "Sesiunea unui client ține (zile)",
    "auth.adminSessionHours": "Sesiunea de administrare ține (ore)",
    "auth.adminInviteHours": "Linkul de invitație e valabil (ore)",
    "auth.adminInviteRetentionDays": "Invitațiile expirate se șterg după (zile)",
    "auth.adminInviteMaxPerHour": "Invitații trimise pe oră",
    "auth.adminInviteAcceptMaxPerHour": "Încercări de acceptare pe oră de pe o adresă",
    "import.maxUploadBytes": "Mărimea maximă a fișierului (MB)",
    "import.maxRows": "Rânduri într-un import",
    "import.maxColumns": "Coloane într-un import",
    "import.maxCellLength": "Caractere într-o celulă",
    "import.maxUncompressedBytes": "Conținut decomprimat dintr-un XLSX (MB)",
    "import.maxZipEntries": "Fișiere în arhiva unui XLSX",
    "import.syncMaxRows": "Rânduri aplicate pe loc (peste, în fundal)",
    "import.retentionHours": "Fișierul neaplicat și raportul se păstrează (ore)",
    "import.historyRetentionDays": "Raportul detaliat din istoric se păstrează (zile)",
    "import.interruptedAfterMinutes": "Un import blocat apare «întrerupt» după (minute)",
    "import.uploadMaxAttempts": "Încărcări pe utilizator într-o fereastră",
    "import.uploadWindowMinutes": "Fereastra încărcărilor (minute)",
    "import.reportDownloadMaxAttempts": "Descărcări de rapoarte într-o fereastră",
    "import.stepMaxAttempts": "Pași «analizează» sau «verifică» într-o fereastră",
    "import.refusedAuditMaxAttempts": "Încercări refuzate trecute în jurnal pe adresă",
    "imageImport.allowedHosts": "Domenii permise pentru poze",
  } as Record<string, string>,
  hints: {
    "auth.behindCloudflare":
      "Bifează doar dacă în Cloudflare înregistrarea DNS a domeniului are norul portocaliu (Proxied). Atunci limitele pe adresă văd vizitatorul real, nu serverul Cloudflare. Adresa trimisă de Cloudflare este crezută numai la conexiunile care vin chiar de la Cloudflare: cine intră direct pe server nu își poate alege adresa. Dacă în Cloudflare norul e gri (DNS only), lasă căsuța debifată.",
    "auth.loginRatePerMinutePerIp":
      "Toți cei dintr-o rețea comună (birou, furnizor cu o singură adresă) se numără împreună: o rețea mare poate cere mai mult.",
    "auth.lockoutMinutes": "Se dublează la blocări repetate, până la 24 de ore.",
    "imageImport.allowedHosts":
      "Un domeniu pe linie, de exemplu cdn.exemplu.ro: doar numele, fără https:// și fără cale. Dacă lista e goală, nicio poză nu se descarcă.",
  } as Record<string, string>,
  range: (min: number, max: number) => `Între ${min} și ${max}.`,
  invalidHosts: (invalid: string[] | undefined, max: number) =>
    invalid && invalid.length > 0
      ? `Nu sunt nume de domeniu: ${invalid.join(", ")}. Scrie doar numele, de exemplu cdn.exemplu.ro.`
      : `Cel mult ${max} domenii.`,
  invalid: (min: number, max: number) => `Scrie un număr întreg între ${min} și ${max}.`,
  save: "Salvează",
  saving: "Se salvează…",
  unsaved: "Modificări nesalvate",
  saved: "Setările de securitate au fost salvate.",
  nothingChanged: "Nimic de salvat.",
  fixErrors: "Corectează câmpurile marcate.",
  saveFailed: "Nu am putut salva. Încearcă din nou.",
  twoFactorFirst:
    "Ca să o faci obligatorie, activează întâi autentificarea în doi pași pentru contul tău (Contul meu). Nu s-a salvat nimic.",
};
