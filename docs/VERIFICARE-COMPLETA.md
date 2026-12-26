# Verificare completă (mini-faza `verificare-completa`)

Sursa: `local-data\verificari-toate-fazele.txt`, completată cu pașii din `docs/VERIFICARI.md` care lipseau (ghid-instalare,
alerta-copie). Fiecare punct are un singur verdict: **TRECUT** (făcut în aplicația de probă sau test automat care verifică
exact acel comportament), **PICAT**, **NU SE POATE DE PE PC** (spune ce lipsește), **DEPĂȘIT** (spune ce l-a înlocuit).
★ = punct marcat ca important în fișierul sursă. «E2E x» = test de browser, «test x» = test unitar sau de integrare.

**Stare: încheiată.** Toate cele 559 de puncte au verdict. Testele citate au trecut pe codul verificat: 11.540 unitare și de integrare, 847 de browser și 3 pe S3.

## Probleme nereparate (de la cea mai gravă)

**Amândouă sunt reparate în mini-faza `reparatii-2` (2026-12-26):** facturile în așteptare se emit singure (`fe39e50d`), iar `admin:unlock` deblochează magazinul pornit, fără repornire (`297b954a`). Textul de mai jos descrie starea de la data verificării.

1. **Facturile și proformele rămase în așteptare nu se mai emit singure** (facturare; nereparat, conform regulii). Dacă
   la prima încercare furnizorul de facturare nu e configurat (sau nu e activ), documentul rămâne «în așteptare» și
   **nu se emite nici după ce configurezi furnizorul**. Magazinul îl repune în coadă la fiecare 15 secunde, dar coada
   îl ignoră: folosește același identificator de lucrare ca prima încercare, pe care o mai ține minte ca terminată
   (`invoice-queue.ts` + `InvoiceService.requeue`, care nu numără încercarea). Se deblochează doar când se procesează
   alt document de facturare la peste o oră după prima încercare; într-un magazin liniștit poate sta mult. În admin nu
   există «Reîncearcă» pentru un document în așteptare. **Pași:** dezactivează furnizorul de facturare, plasează o
   comandă cu ramburs, așteaptă un minut, activează furnizorul: factura rămâne «în așteptare» cu «Furnizorul de
   facturare nu e configurat». **Dovada din probă:** trei documente blocate minute în șir s-au emis în 25 de secunde
   după ștergerea lucrărilor terminate din coada de probă. Același mecanism atinge, după cod (neprobat separat), un
   storno care își așteaptă factura și o factură care își așteaptă proforma.
   **Ce faci până la reparație:** configurează și activează facturarea ÎNAINTE de prima comandă reală.
2. **`admin:unlock` nu deblochează în aplicația pornită** (securitate / acces; nereparat, conform regulii). Comanda scrie
   «Blocările și contoarele de eșecuri … au fost șterse», dar aplicația păstrează o copie a blocării în memoria procesului
   (`ResilientCounterStore.set` scrie și în memorie, `ttl` ia maximul), pe care comanda, rulată în alt proces, nu o poate
   șterge. Parola corectă de pe aceeași adresă primește 429 până la expirare (15 minute, iar la blocări repetate până la
   24 de ore) sau până la repornirea aplicației. **Pași:** pune 6 parole greșite pe un cont, rulează
   `admin:unlock <email>`, apoi intră cu parola corectă de pe același calculator: «Prea multe încercări».
   **Ocolire acum:** după `admin:unlock`, repornește aplicația (verificat: conectarea merge imediat). Același mecanism
   ține și blocările de la al doilea factor și de la parola cerută din sesiune.

## Ce am reparat

1. Import de produse: indicația despre șablonul CSV spunea să alegi delimitatorul «;», deși fișierul e separat cu TAB (cu test).
2. Proba CSV în Excel (`scripts/excel-csv-probe.ps1`) nu pornea cu comanda din instrucțiuni (`powershell -File`): scriptul are acum semnul de codare de care are nevoie (cu test).
3. La comanda doar digitală, pasul «Facturare» închis spunea «Aceleași date ca la livrare», deși nu există livrare; acum arată numele de pe factură (`billing-summary.ts`, cu test).
4. Panoul de control pe telefon: pe cardurile cu sume, «RON» se rupea în două («183,25 R» / «ON»). Acum suma se rupe doar între cifră și «RON» (cu test).
5. Copia de siguranță: când folderul copiilor nu se poate crea, scriptul scrie acum «Eroare: Nu pot crea folderul copiilor…» (înainte rămânea doar mesajul tehnic al comenzii mkdir). Cu test.
6. Ghidul de verificare (Faza 18b): comenzile pentru contul de proprietar și pentru permisiuni trimiteau la fișiere care nu mai există în pachet; acum numesc comenzile corecte. Cu test.
7. Unealta de probă a actualizării (scripts/dev-update-probe.sh, doar pentru dezvoltare): număra comenzile dintr-un tabel care nu există și lăsa adresa pe https fără server web. Acum pașii din ghid se pot urma. Cu teste.
8. Actualizarea (scripts/update.sh): întreba de sănătate mereu pe portul 3000. În producție e corect, dar pe o instalare care ascultă pe alt port (stiva de probă din ghid) refuza să actualizeze. Acum folosește portul aplicației. Cu test.

## Totaluri

| Secțiune | Puncte | Trecut | Picat | Nu se poate de pe PC | Depășit |
| --- | --- | --- | --- | --- | --- |
| FAZA 1 — FUNDAȚIA PROIECTULUI | 5 | 4 | 0 | 1 | 0 |
| FAZA 2 — BAZĂ DE DATE, SETĂRI, AUTENTIFICARE | 13 | 12 | 1 | 0 | 0 |
| FAZA 3 — MEDIA | 14 | 14 | 0 | 0 | 0 |
| FAZA 4 — CATALOG: MODEL ȘI ADMINISTRARE | 34 | 33 | 0 | 0 | 1 |
| FAZA 5 — STOC | 13 | 11 | 0 | 0 | 2 |
| Redesignul adminului | 6 | 6 | 0 | 0 | 0 |
| FAZA 6 — DESIGN SYSTEM ȘI LAYOUT | 7 | 7 | 0 | 0 | 0 |
| FAZA 7 — STOREFRONT CATALOG | 9 | 9 | 0 | 0 | 0 |
| MINI-FAZA POARTA-DRAFT — POARTA ACCEPTĂ PR DRAFT | 0 | — | — | — | — |
| FAZA 8 — MOTOR DE PREȚURI ȘI COȘ | 9 | 9 | 0 | 0 | 0 |
| MINI-FAZA CI-JOBURI — CI ÎMPĂRȚIT ÎN JOBURI | 0 | — | — | — | — |
| FAZA 9 — CHECKOUT ȘI PLASARE COMANDĂ | 9 | 9 | 0 | 0 | 0 |
| FAZA 10 — PLĂȚI ONLINE | 12 | 11 | 0 | 1 | 0 |
| MINI-FAZA CI-E2E-PARALEL — TESTELE E2E ÎN PARALEL ÎN CI | 0 | — | — | — | — |
| FAZA 11 — ADMIN COMENZI ȘI EMAILURI | 10 | 9 | 0 | 0 | 1 |
| FAZA 12 — LIVRARE ȘI AWB | 9 | 8 | 0 | 0 | 1 |
| MINI-FAZA E2E-CURATARE-COMENZI — CURĂȚAREA COMENZILOR DIN TESTELE E2E | 0 | — | — | — | — |
| FAZA 13 — FACTURARE ȘI E-FACTURA | 9 | 6 | 0 | 0 | 3 |
| FAZA 14 — CONT CLIENT ȘI RETURURI | 10 | 10 | 0 | 0 | 0 |
| MINI-FAZA STORNO-TOTAL — STORNARE TOTALĂ CORECTĂ | 3 | 3 | 0 | 0 | 0 |
| Faza 14b — produse digitale | 8 | 8 | 0 | 0 | 0 |
| Faza 14c — checkout digital | 8 | 8 | 0 | 0 | 0 |
| FAZA 15 — GRUPURI DE CLIENȚI, PREȚURI DE PARTENER ȘI NIR | 11 | 11 | 0 | 0 | 0 |
| MINI-FAZA PRISMA-JOIN-TEMA — FILTRE, COȘ ȘI TEMA ADMINULUI | 4 | 4 | 0 | 0 | 0 |
| Faza 15b — puncte de loialitate | 14 | 13 | 0 | 0 | 1 |
| MINI-FAZA RIDICARE-INCASARE — RIDICARE ȘI ÎNCASARE LA GHIȘEU | 6 | 6 | 0 | 0 | 0 |
| Faza 15c — vouchere cadou | 13 | 13 | 0 | 0 | 0 |
| MINI-FAZA CARD-ADAUGA-IN-COS — BUTON DE COȘ PE CARDURI | 8 | 8 | 0 | 0 | 0 |
| MINI-FAZA CI-INSTALARE-BROWSER — BROWSERUL DE TEST ÎN CI | 0 | — | — | — | — |
| Faza 15d — imagini din descrieri | 3 | 3 | 0 | 0 | 0 |
| FAZA 16A — PAGINI, HOMEPAGE DIN BLOCURI ȘI MENIURI | 13 | 13 | 0 | 0 | 0 |
| FAZA 16B — ȘABLOANE DE PAGINĂ, PREVIZUALIZAREA CIORNEI, BLOCURI SALVATE ȘI PRODUSE ALESE MANUAL | 13 | 13 | 0 | 0 | 0 |
| FAZA 16C — BLOG, FAQ, BANNERE, COLECȚII ȘI CONTACT | 15 | 15 | 0 | 0 | 0 |
| FAZA 16D — PAGINI LEGALE CU VERSIUNI, CONSIMȚĂMÂNT ȘI COOKIE-URI | 14 | 14 | 0 | 0 | 0 |
| MINI-FAZA UTILIZATORI-ROLURI — UTILIZATORI ȘI ROLURI ÎN ADMINISTRARE | 10 | 10 | 0 | 0 | 0 |
| FAZA 17A — CUPOANE DE REDUCERE | 12 | 12 | 0 | 0 | 0 |
| FAZA 17B — RECENZII DE PRODUS | 13 | 13 | 0 | 0 | 0 |
| FAZA 17C — NEWSLETTER CU DUBLU OPT-IN ȘI COȘ ABANDONAT | 13 | 13 | 0 | 0 | 0 |
| FAZA 17D — SEO ȘI MARKETING: FEED GOOGLE MERCHANT, GA4, DATE STRUCTURATE ȘI AUDIT SEO | 16 | 16 | 0 | 0 | 0 |
| MINI-FAZA CI-MEMORIE — BUILD-UL DIN CI NU MAI RĂMÂNE FĂRĂ MEMORIE | 3 | 3 | 0 | 0 | 0 |
| MINI-FAZA CURIERI — REFUZUL CURIERULUI SE RECUNOAȘTE DUPĂ COD, NU DUPĂ CLASĂ | 6 | 5 | 0 | 0 | 1 |
| FAZA 18A — SECURITATE: ANTETE, ECRANUL «SECURITATE», PERMISIUNE SEPARATĂ | 10 | 10 | 0 | 0 | 0 |
| FAZA 18B — PACHETUL DE PRODUCȚIE (DOCKER, PROXY, SCRIPTURI) | 17 | 17 | 0 | 0 | 0 |
| FAZA 18C — ASISTENTUL DE INSTALARE /INSTALL | 8 | 8 | 0 | 0 | 0 |
| FAZA 18D — CHECKLIST DE PRIMI PAȘI, AUDIT DE NEUTRALITATE ȘI VERIFICAREA CSV | 16 | 15 | 0 | 1 | 0 |
| FAZA 19 — ACTUALIZĂRI | 6 | 6 | 0 | 0 | 0 |
| MINI-FAZA CORECTIE-19 — CORECȚII LA SCRIPTURILE DE ACTUALIZARE | 0 | — | — | — | — |
| FAZA 20A — PANOU CU INDICATORI, RAPOARTE, EXPORT, RAPOARTE PROGRAMATE ȘI COLETE ÎNTÂRZIATE | 12 | 11 | 0 | 1 | 0 |
| FAZA 20B — PERFORMANȚĂ ȘI HARDENING | 10 | 9 | 0 | 1 | 0 |
| MINI-FAZA ACTUALIZARE-NEXT — NEXT 15.5.28 → 15.5.31 | 8 | 7 | 0 | 1 | 0 |
| MINI-FAZA CI-LIMITA-INTEGRARE — LIMITA DE TIMP A TESTELOR DE INTEGRARE | 0 | — | — | — | — |
| FAZA 20C — 2FA PENTRU ADMINISTRATORI, JURNALUL DE AUDIT ȘI PANOUL DE COZI | 14 | 14 | 0 | 0 | 0 |
| MINI-FAZA REGISTRU-VERIFICARI — ACEST DOCUMENT | 0 | — | — | — | — |
| Faza 22 — testare finală | 0 | — | — | — | — |
| MINI-FAZA WOOT — WOOTPRO SINGURUL CURIER INTEGRAT | 8 | 2 | 0 | 6 | 0 |
| MINI-FAZA OBLIO — FACTURI, STORNO ȘI STOC PRIN OBLIO | 19 | 14 | 0 | 5 | 0 |
| Faza 22 — reparațiile | 30 | 27 | 0 | 2 | 1 |
| FAZA 21 — PACHETUL DE INSTALARE | 12 | 4 | 0 | 8 | 0 |
| Mini-faza ghid-instalare (din docs/VERIFICARI.md) | 8 | 1 | 0 | 7 | 0 |
| Mini-faza alerta-copie (din docs/VERIFICARI.md) | 6 | 4 | 0 | 2 | 0 |
| **Total** | **559** | **511** | **1** | **36** | **11** |

## FAZA 1 — FUNDAȚIA PROIECTULUI

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Pe un calculator curat (nu pe al tău: ar folosi aceleași containere și aceeași bază),… | **NU SE POATE DE PE PC** | Cere un calculator curat: pe acesta pnpm e blocat, iar porturile și containerele sunt ale tale. Instalarea pe curat din pachet e probată la Faza 17/21, iar CI pornește de la o clonă nouă. |
| 2 ★ | Deschide http://localhost:3000/, http://localhost:3000/admin și… | **TRECUT** | În aplicația de probă: vitrina se încarcă («Magazin online»), /admin duce la autentificare, /api/health arată «ok» cu versiunea 0.1.0. |
| 3 | docker stop ecom-dev-redis-1, reîncarcă http://localhost:3000/api/health, apoi docker… | **TRECUT** | În aplicația de probă, cu Redis-ul meu oprit: 503 «degraded»; după repornire 200 «ok». |
| 4 | Rulează node scripts/run-all.mjs lint, apoi node scripts/run-all.mjs typecheck, apoi… | **TRECUT** | Rulate în această sesiune: suita unitară și de integrare și `verify:full` de la final (lint, typecheck, unitare). |
| 5 | Cu git status curat, rulează git commit --allow-empty -m "test prost". Dacă totuși… | **TRECUT** | Făcut: `git commit --allow-empty -m "test prost"` pe ramură a fost refuzat de hook (cod 1, «type may not be empty»); nimic de anulat. |

## FAZA 2 — BAZĂ DE DATE, SETĂRI, AUTENTIFICARE

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Dacă nu ai încă un proprietar: npm.cmd run admin:create (email, nume, parolă de cel… | **TRECUT** | Făcut pe baza de probă: `admin:create` a creat proprietarul, parola nu s-a afișat, a doua rulare a refuzat («Există deja un cont Owner»), fără terminal interactiv refuză (terminalul a fost simulat). test prompt «nu afișează NIMIC» |
| 2 ★ | Într-o fereastră privată deschide http://localhost:3000/admin, apoi autentifică-te ca… | **TRECUT** | E2E auth «/admin fără sesiune duce la autentificare cu ?next, iar un ?next extern e…» E2E faza2 «Faza 2 cap-coadă: înregistrare → email → login → fără admin → rol Suport →…» |
| 3 | Meniul de cont (dreapta sus) → «Întunecat», reîncarcă; apoi «Deconectare» și deschide… | **TRECUT** | E2E admin «dark mode: alegerea se aplică, se păstrează după reîncărcare și funcționează…» E2E admin «deconectarea nu merge prin link GET; merge prin buton (POST)» |
| 4 ★ | La /inregistrare creează un client de probă: întâi cu o parolă de 5 caractere, apoi cu… | **TRECUT** | E2E faza2 «Faza 2 cap-coadă: înregistrare → email → login → fără admin → rol Suport →…» E2E auth «înregistrare: parolă nouă cu autocomplete=new-password și cerință de lungime» |
| 5 | Deschide emailul în Mailpit (http://localhost:8025), urmează linkul, apasă butonul;… | **TRECUT** | E2E email «înregistrare → email → link → cont verificat → login; linkul nu mai merge a…» E2E admin «clientul fără roluri nu intră în admin» |
| 6 ★ | La /autentificare greșește parola clientului de probă de mai multe ori la rând. | **TRECUT** | E2E auth «după 5 încercări, a 6-a spune în română peste câte minute poți reîncerca» |
| 7 | Cât e blocat, intră cu alt cont; apoi npm.cmd run admin:unlock -- emailul-clientului și… | **PICAT** | Deblocarea din linia de comandă nu are efect în aplicația pornită: scrie că blocarea a fost ștearsă, dar parola corectă primește în continuare «Prea multe încercări» de pe aceeași adresă, până la expirare sau repornirea aplicației. Vezi «Probleme nereparate». |
| 8 ★ | La /recuperare-parola cere resetarea pentru clientul de probă, urmează linkul din… | **TRECUT** | E2E email «am uitat parola → email → resetare → login cu parola nouă; linkul nu mai merge» |
| 9 ★ | «Setări» → «Utilizatori» → «Invită un coleg» cu rolul «Suport clienți»; acceptă… | **TRECUT** | E2E users-roles «Owner invită un email, destinatarul își face contul și vede doar ce permite…» E2E admin «Suport: meniul ascunde ce nu are voie, iar ruta interzisă duce la „Acces…» |
| 10 | npm.cmd run dev:age-session -- emailul-tău 9, apoi reîncarcă /admin. | **TRECUT** | E2E admin «sesiune de admin mai veche decât limita: redirect la autentificare cu…» |
| 11 | npm.cmd run dev:flag -- blog on, reîncarcă adminul și vitrina; apoi npm.cmd run dev:flag… | **TRECUT** | E2E admin «un flag pornit arată funcția în meniu, unul oprit o ascunde (și ruta dă 404)» E2E content16c «un articol programat nu se vede, publicat apare în blog și în sitemap; cu…» |
| 12 ★ | Deschide «Jurnal de audit» și caută acțiunile de la pașii de mai sus (creare de cont,… | **TRECUT** | În aplicația de probă: jurnalul are crearea conturilor (cli:admin:create) și deblocarea (cli:admin:unlock); nicio parolă în detalii sau în pagină. |
| 13 | Pe /admin, apasă Tab de la începutul paginii; apoi îngustează fereastra la mărimea unui… | **TRECUT** | E2E admin «tastatură: skip-link primul, meniul utilizatorului cu Enter/Escape» E2E admin «telefon: sidebar-ul e ascuns și se deschide din buton; Escape îl închide» |

## FAZA 3 — MEDIA

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | npm.cmd run storage:init, de două ori la rând. | **TRECUT** | Făcut pe stocarea de probă: două rulări la rând, ambele cu cod 0 («Bucketul există deja», politica deja aplicată). |
| 2 | Ca proprietar deschide http://localhost:3000/admin/media. | **TRECUT** | E2E media «Owner: încarcă 3 imagini, se procesează singure, editează, folder, caută, șterge» |
| 3 ★ | Trage 3 imagini în zona de încărcare. | **TRECUT** | E2E media «Owner: încarcă 3 imagini, se procesează singure, editează, folder, caută, șterge» E2E media «imagine de ~12 MB (între 10 și 20 MB): încărcată ÎNTREAGĂ, originalul stocat…» |
| 4 | Încearcă fals.jpg și imaginea de peste 20 MB. | **TRECUT** | test image «HTML, text și octeți aleatorii» test upload-handler «peste limită» |
| 5 | Clic dreapta pe o miniatură → deschide imaginea într-o filă nouă. | **TRECUT** | În aplicația de probă: adresa miniaturii e un identificator («…/public/media/<id>/thumb.<hash>.webp»), fără numele fișierului și fără «original». |
| 6 ★ | Într-o fereastră privată deschide http://localhost:9000/ecom/ (rădăcina stocării). | **TRECUT** | Făcut: rădăcina bucketului de probă răspunde anonim cu 403 AccessDenied (nu listează fișierele). |
| 7 | Pe o imagine: completează «Text alternativ» și «Taguri», salvează, apoi caută tagul în… | **TRECUT** | E2E media «Owner: încarcă 3 imagini, se procesează singure, editează, folder, caută, șterge» |
| 8 | «Folder nou», mută o imagine în el, apoi încearcă să creezi un folder cu același nume. | **TRECUT** | test library «nume unic în același părinte» E2E media «Owner: încarcă 3 imagini, se procesează singure, editează, folder, caută, șterge» |
| 9 | Deschide o imagine → «Regenerează variantele». | **TRECUT** | test library «regenerarea pune fișierul pending» test processing «regenerarea scrie variante noi» |
| 10 ★ | Deschide o imagine nefolosită → «Șterge…» → «Anulează», apoi «Șterge definitiv». | **TRECUT** | E2E media-warehouses-design «confirmarea ștergerii: «Șterge definitiv» de pericol (nu principal),…» E2E media «Owner: încarcă 3 imagini, se procesează singure, editează, folder, caută, șterge» |
| 11 ★ | «Catalog» → «Branduri» → un brand de probă → «Alege logoul» din bibliotecă, salvează,… | **TRECUT** | E2E media «fișier folosit de un produs: ștergerea e refuzată cu lista produselor; după…» |
| 12 ★ | Invită un coleg cu rolul Manager, apoi unul cu rolul «Suport clienți», și deschide… | **TRECUT** | E2E media «Manager: încarcă și editează, dar nu are «Șterge» și nu poate șterge nici…» E2E media «Depozit (doar media.read): vede biblioteca, fără butoane de scriere; serverul…» |
| 13 | Pe telefon (fereastră îngustă), apoi cu tema «Întunecat» și doar cu tastatura. | **TRECUT** | E2E media «telefon (375 px): fără scroll orizontal; mod întunecat: altă culoare de fundal» E2E media «tastatură: săgețile mută focusul între carduri, Enter deschide, Escape închide» |
| 14 | Testele automate (oprește întâi serverul de dezvoltare): npm.cmd run test:integration,… | **TRECUT** | Rulate în această sesiune: integrare, E2E complet și E2E pe stocarea S3. |

## FAZA 4 — CATALOG: MODEL ȘI ADMINISTRARE

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 | http://localhost:3000/admin/produse: caută după nume și după SKU, filtrează după stare,… | **TRECUT** | E2E products «căutare după titlu/SKU, filtru de stare, paginare pe server; costul nu apare…» E2E product-list-design «filtrele active apar ca etichete eliminabile; ștergerea lor readuce lista;…» E2E product-list-design «paginare: numere cu pagina curentă, «rânduri pe pagină» care păstrează…» |
| 2 ★ | «Produs nou»: titlu, SKU TEST-001, preț 121, brand, categorie, clasă de livrare →… | **TRECUT** | E2E product-editor «Owner: creează un produs complet (titlu, preț, brand, categorie), apoi preț…» |
| 3 ★ | La «Preț redus» scrie 150 și salvează; apoi 99,50; apoi la preț scrie abc. | **TRECUT** | În aplicația de probă: 150 peste preț e refuzat, 99,50 se salvează, «abc» dă mesaj în română și prețul rămâne. |
| 4 | Încă un produs cu același SKU TEST-001. | **TRECUT** | test product-service «SKU deja folosit» |
| 5 | Schimbă titlul fără să salvezi și încearcă să pleci din pagină. | **TRECUT** | E2E product-editor «avertisment la părăsirea paginii cu modificări nesalvate; fără modificări,…» E2E product-editor «butonul «înapoi» al browserului cu modificări nesalvate: dialog propriu, nu…» |
| 6 | Tabul «Variante»: generează Culoare = Alb, Albastru, previzualizează, creează; editează… | **TRECUT** | E2E product-catalog-data «variante: generator cu plan (nimic șters), editare în rând cu validări,…» test product-service «refuză ultima variantă» |
| 7 ★ | Tabul «Prețuri»: la «Preț de achiziție (lei, fără TVA)» pune 80 cu data de azi,… | **TRECUT** | E2E product-editor «Owner: editează prețul de achiziție (server action), cu istoric; auditul are…» test cost-price «o intrare mai veche rămâne doar în istoric» |
| 8 | În listă editează direct (creion) titlul, starea, stocul și prețul unui produs; la preț… | **TRECUT** | În aplicația de probă: titlul, starea, stocul și prețul editate din listă și salvate; 12,345 e refuzat cu mesaj în română, prețul rămâne. Prețul pe variante: mesajul «Prețul se editează pe variante» (produsele de probă au o singură variantă). |
| 9 ★ | Bifează 2 produse demo, notează prețurile, «Ajustează prețul cu un procent» cu 10,… | **TRECUT** | În aplicația de probă: +10% apoi −10% pe două produse, 500 refuzat. Prețurile NU revin la cele inițiale (110% apoi 90% din ele dau 99%: 200,00 → 220,00 → 198,00); așteptarea «revin» din listă e greșită aritmetic. |
| 10 | Tot în masă: schimbă starea, adaugă într-o categorie, schimbă brandul. | **TRECUT** | În aplicația de probă: stare, categorie și brand schimbate în masă, fiecare cu dialog de confirmare și «Modificate: 2 produse». |
| 11 | «Catalog» → «Categorii»: creează două, mută una sub cealaltă (din butoane și prin… | **TRECUT** | E2E categories «Owner: creează, mută cu tastatura, reordonează; ștergerea cu produse e…» E2E categories «glisare: o categorie trasă peste alta devine subcategoria ei; mutarea ilegală…» |
| 12 | Șterge o categorie care are subcategorii sau produse, apoi una goală; creează una cu… | **TRECUT** | E2E categories «Owner: creează, mută cu tastatura, reordonează; ștergerea cu produse e…» E2E categories «creare cu adresă generată, ștergere refuzată cu numărul de produse, apoi reușită» test category-service «la redenumire» |
| 13 | «Catalog» → «Branduri»: creează, pune logo, creează încă unul cu același nume, șterge un… | **DEPĂȘIT** | Numele identic e permis intenționat: al doilea brand primește adresa cu sufix (test category-brand «creare cu adresă unică»); refuzată e adresa identică (același test). Ștergerea brandului folosit e refuzată în română, verificată în aplicația de probă. |
| 14 | «Catalog» → «Atribute»: un atribut «Număr» și unul «Listă»; completează-le pe un produs;… | **TRECUT** | E2E product-catalog-data «atribute: definiții, valori numerice exacte pe produs, tip blocat, ștergere…» |
| 15 | Pe un produs: tabul «Media» (2 imagini din bibliotecă, schimbă ordinea, scoate una). | **TRECUT** | În aplicația de probă: două imagini din bibliotecă (se salvează la alegere), ordinea schimbată și scoaterea păstrate după reîncărcare; prima are «Principală». |
| 16 ★ | Tabul «Documente»: încarcă un PDF, descarcă-l, încearcă un fișier text redenumit… | **TRECUT** | E2E product-documents «PDF real: încărcat sub private/, nu în biblioteca media; descărcare cu antete…» E2E product-documents «refuzuri: .txt redenumit .pdf, PDF cu JavaScript, peste limită, fără origine;…» |
| 17 | Tabul «Conformitate»: clasă energetică și «Link EPREL» cu http://, apoi cu https://;… | **TRECUT** | E2E product-documents «Conformitate: clasă energetică, EPREL doar https, GPSR; Editorul le vede doar…» E2E product-editor «Owner: creează un produs complet (titlu, preț, brand, categorie), apoi preț…» E2E product-catalog-data «relații: accesoriu și piesă de schimb, vizibile din ambele părți; fără…» |
| 18 | Cu fișele explodate pornite: «Catalog» → «Fișe explodate» → «Fișă nouă», «Adaugă… | **TRECUT** | E2E parts-diagrams «creare cu imagine din bibliotecă, 3 hotspot-uri (numeric, click, săgeți),…» |
| 19 | «Duplică» un produs; arhivează copia, dezarhiveaz-o; mut-o în coșul de gunoi,… | **TRECUT** | E2E product-lifecycle «duplicare: ciornă cu cod și adresă noi; fără cost, EAN, documente,…» E2E product-lifecycle «arhivare, coș de gunoi și restaurare pe selecție, cu confirmare și un singur…» |
| 20 ★ | Din «Coș de gunoi», «Șterge definitiv…» pe copie: întâi cu adresa greșită, apoi cu cea… | **TRECUT** | E2E product-lifecycle «ștergere definitivă: doar din coșul de gunoi, cu adresa tastată; hotspot-ul…» |
| 21 ★ | «Exportă…» → tot catalogul, CSV; deschide fișierul cu dublu-click în Excel. | **TRECUT** | Export din aplicația de probă, deschis în Excel 16 (scripts/excel-csv-probe.ps1): coloane separate, diacritice corecte, nicio coloană de cost. |
| 22 | Export XLSX, apoi doar «Produsele selectate», apoi după un filtru de brand. | **TRECUT** | XLSX din aplicația de probă: SKU «000123-AB12» cu zerouri; «selectate» 2 rânduri, filtru de brand 2 rânduri doar Marca Alfa, tot catalogul 9. |
| 23 | «Catalog» → «Produse» → «Import produse»: descarcă șablonul XLSX, încarcă-l neschimbat,… | **TRECUT** | În aplicația de probă: șablonul XLSX neschimbat, «Verifică»: 2 rânduri cu erori în română (categorie și brand inexistente), «Nu s-a modificat nimic în catalog.», produsele rămân 9. |
| 24 | Golește în șablon coloanele «Categorii» și «Brand», verifică, aplică; încarcă același… | **TRECUT** | În aplicația de probă: fără categorie și brand, 2 produse noi; a doua oară «Neschimbate 2»; cu un preț schimbat «Actualizate 1». |
| 25 ★ | Adaugă în fișier o coloană «Pret achizitie» și încarcă; apoi încearcă un .txt redenumit… | **TRECUT** | E2E product-import «coloana de cost nu se poate mapa: nici din interfață, nici forțând cererea;…» E2E product-import «XLSX se încarcă și se aplică; fișierele nepotrivite sunt refuzate cu mesaj clar» |
| 26 | Import cu profilul «WooCommerce (export de produse)» pe exportul tău real din… | **TRECUT** | Exportul WooCommerce real din local-data, în baza de probă: 8 produse noi ca ciornă (cu categoriile și brandurile create după confirmare), a doua oară «Neschimbate 8»; coloana de cost e semnalată și necitită (în acest fișier e goală), niciun produs importat nu are preț de achiziție. |
| 27 | Același import cu «Aduce imaginile din adrese, în fundal, după ce produsele sunt create»… | **TRECUT** | Teste cu descărcări simulate: domeniul nepermis nu produce nicio cerere și apare în raport test woo-images «nu produc nicio cerere în rețea»; a doua rulare nu descarcă nimic test woo-images «a doua rulare nu descarcă nimic». Descărcarea de pe domeniul tău real rămâne în lista ta. |
| 28 | «Istoric importuri»: detaliile unui import, raportul CSV deschis în Excel, tabul… | **TRECUT** | E2E product-import-history «import generic aplicat: apare în istoric, detaliile au filtru pe rezultat, CSV…» E2E product-import-history «fila Exporturi: exportul făcut apare cu numere, fără valori din catalog» CSV-ul din Excel: vezi F4.21. |
| 29 ★ | Editorul descrierii (tabul «General»): titlu, aldin, listă, tabel, imagine din… | **TRECUT** | E2E product-description-editor «scrie, formatează, pune link, tabel și imagine; salvează sanitizat; după…» E2E product-description «randează formatarea, tabelul derulabil, linkurile și imaginea; nu execută…» test product-description-write «HTML-ul ostil se curăță» |
| 30 ★ | Lipește în editor textul <p>ok</p><img src=x onerror=alert(1)><script>alert(2)</script>… | **TRECUT** | E2E product-description-editor «conținut ostil lipit în editor nu se execută și nu se salvează; fără ferestre…» E2E product-description-editor «golirea editorului și salvarea scriu NULL, nu un paragraf gol; previzualizarea…» |
| 31 | Import WooCommerce cu «Doar descrierile produselor existente»: verifică, apoi aplică pe… | **TRECUT** | E2E product-import-woo «reimport «doar descrierile produselor existente»: verificare fără scrieri,…» |
| 32 ★ | Cu rolul Editor (invitat din «Utilizatori»): lista de produse, un produs, apoi… | **TRECUT** | E2E product-editor «Editor: vede prețul doar pentru citire, costul lipsește din HTML, editează…» E2E product-import «încărcarea e protejată: fără origine 403, fără sesiune 401, Editorul și…» E2E products «Editor: vede lista și poate edita doar titlul; fără selecție, fără acțiuni în…» E2E product-export «drepturi: fără products.export nu există buton, iar ruta refuză; origine…» |
| 33 ★ | Cu rolul Manager deschide un produs cu preț de achiziție. | **TRECUT** | E2E product-editor «Manager: vede prețul de achiziție doar pentru citire și poate edita prețul» |
| 34 | În «Jurnal de audit» deschide o intrare product.cost.update. | **TRECUT** | În aplicația de probă: costul salvat apare în jurnal ca «[ascuns]», suma nu e nicăieri în pagină. |

## FAZA 5 — STOC

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | «Catalog» → «Stoc», caută «demo stoc». | **TRECUT** | E2E stock «Manager: cantități cu zecimale, pași și rest nevandabil; negestionat, digital…» |
| 2 | La «Mozaic placare», tabul «Unitate și pas», pune pasul 2,0301. | **TRECUT** | E2E measure-units «mozaic: mp cu 2 zecimale, cutia de 2,03 mp, minim 2 cutii; refuzuri în română;…» E2E measure-units «fără unitate aleasă produsul se vinde la «buc»: un pas cu zecimale e refuzat…» |
| 3 ★ | La «Furtun de dozare»: «Ajustează», motiv «Vânzare în magazin», -10; apoi «Istoric»;… | **TRECUT** | E2E stock «Manager: «Vânzare în magazin» scade stocul, scrie mișcarea și auditul;…» E2E stock «validări proprii în română, fără widgeturi native; sub zero se refuză de la…» |
| 4 | Deschide pe rând «Cartuș filtru», «Pompă de căldură» și «Ghid de întreținere», tabul… | **TRECUT** | E2E product-stock-tab «starea cea mai bună și cantitatea: gestionat, mai multe variante, negestionat,…» E2E product-stock-tab «gestionat → negestionat: apare «Negestionat până la inventar» și…» E2E product-stock-tab «hibrid și termen propriu: «La comandă» cu termenul ales; golirea lasă setarea…» E2E product-stock-tab «produs digital: doar nota, fără controale de stoc» |
| 5 | În «Stoc» pornește «Stoc mic», schimbă «Prag» la o variantă, apoi șterge pragul;… | **TRECUT** | E2E low-stock «comutator cu număr, ordine de urgență, motiv, prag și numărători; fără element…» E2E low-stock «setează pragul propriu și apoi îl șterge (setarea globală): rândul apare/iese…» E2E low-stock «Owner vede cele trei carduri, cu numere și legături spre vederea «Stoc mic»;…» |
| 6 ★ | npm.cmd run dev:stock-race (rulează pe baza de test și își șterge datele). | **TRECUT** | Rulat dev:stock-race pe baza de probă: 100 de cereri pe stoc 10 → exact 10 reușite; webhook dublu și curse cu expirarea → o singură angajare. |
| 7 | npm.cmd run dev:stock-jobs (tot pe baza de test). | **TRECUT** | Rulat dev:stock-jobs pe baza de probă: rezervarea a expirat singură, disponibilul a revenit, «REUȘIT». |
| 8 ★ | Pe pagina unui produs epuizat din magazin completează «Anunță-mă când revine» cu o… | **TRECUT** | În aplicația de probă: cerere «Anunță-mă» pe un produs gestionat epuizat, apoi «Recepție marfă» +3: un singur email în cutia de probă (în câteva secunde), a doua recepție nu mai trimite, cererea se șterge. |
| 9 ★ | «Stoc» → «Import stoc la zi»: alege exportul real din local-data\, «Verifică»; aplică… | **DEPĂȘIT** | Importul de stoc din fișier a fost scos; stocul vine din sincronizarea cu Oblio («Stoc» → «Stoc din Oblio»). Înlocuitorul e acoperit: aplicarea citirii test oblio-stock-sync «aplică stocul citit», o bucată scăzută o singură dată test oblio-stock-sync «o bucată se scade o dată» și ecranul în browser (e2e/oblio-stock). Proba cu contul tău Oblio rămâne în lista ta. |
| 10 | Din ecranul de import, «Pornește gestionarea stocului», cu același fișier; oprește-te la… | **DEPĂȘIT** | Previzualizarea de «pornire a gestionării» din fișier a dispărut odată cu importul; gestionarea se pornește din editorul produsului (folosită în proba F5.8), iar citirea din Oblio spune ce produse lipsesc (e2e/oblio-stock). |
| 11 ★ | Cu un cont Editor: tabul «Stoc» al unui produs, apoi /admin/produse/stoc. | **TRECUT** | E2E product-stock-tab «Editorul vede starea variantelor, fără cantități și fără acțiuni; câmpurile…» E2E stock «editor: nu vede stocul (acces interzis), iar meniul nu are «Stoc»» |
| 12 | npm.cmd run dev:flag -- multiWarehouse on; «Catalog» → «Depozite»; transferă din «Stoc»… | **TRECUT** | E2E warehouses «elementul «Depozite» lipsește din meniu, iar ruta dă 404» E2E warehouses «două depozite active: selectorul listează depozitele, alegerea schimbă lista,…» E2E warehouses «transfer: dialogul arată sursa, disponibilul și pasul; mută marfa în două…» |
| 13 | La final: npm.cmd run dev:seed-stock -- --remove. | **TRECUT** | În baza de probă: scriptul creează 10 produse fictive; «--remove» șterge 9 fără mișcări și îl păstrează pe cel cu o recepție. |

## Redesignul adminului

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 | /admin/produse/fise-explodate pe calculator, apoi în fereastră îngustă. | **TRECUT** | E2E diagrams-design «1440 px: titlu cu număr, antet gri, rânduri de 48–72 px cu miniatură,…» E2E diagrams-design «390 px: carduri (mod stivuit) de cel mult 120 px, fără derulare orizontală,…» |
| 2 | Editorul unei fișe: privește butoanele și apasă «Șterge fișa», apoi renunță. | **TRECUT** | E2E diagrams-design «1440 px: antet cu legătură înapoi și titlu, secțiuni cu titlu de 16 px…» E2E diagrams-design «ștergerea fișei: butonul declanșator e secundar, confirmarea de pericol (nu…» |
| 3 | /admin/produse/import: apasă «Încarcă și analizează» fără fișier. | **TRECUT** | În aplicația de probă, pe calculator și la 390 px: un singur buton principal, «Alege mai întâi un fișier.», pașii pe un rând care se derulează. |
| 4 | /admin/produse/import/istoric: taburile «Importuri» și «Exporturi», detaliul unui… | **TRECUT** | E2E product-import-history «import generic aplicat: apare în istoric, detaliile au filtru pe rezultat, CSV…» E2E import-design «detaliile unui import: antet cu stare în pastilă, contoare în chenar-token,…» E2E import-design «fila Exporturi e paginată: cu limita 1 apare un singur rând și «Încarcă mai…» |
| 5 | /autentificare cu formularul gol; /pagina-care-nu-exista; /admin/pagina-care-nu-exista. | **TRECUT** | E2E auth «câmpuri goale: erori în română, legate de câmp prin ARIA, fără cerere către…» E2E states-design «404 public: în cadrul vitrinei (header, footer), un singur H1 și o acțiune;…» E2E states-design «404 în admin: stare în cadrul adminului (meniul rămâne), o singură acțiune…» |
| 6 | Tema «Întunecat» pe ecranele de mai sus; Tab prin butoane. | **TRECUT** | În aplicația de probă, tema întunecată (din sistem): ecranele se citesc, focusul de la Tab are contur vizibil. |

## FAZA 6 — DESIGN SYSTEM ȘI LAYOUT

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 | Deschide acasă și derulează; deschide meniul de categorii din antet, pe calculator și pe… | **TRECUT** | În aplicația de probă: antetul rămâne sus la derulare, meniul de categorii se deschide pe calculator și în sertar pe telefon; imaginile din meniu sunt verificate în browser (e2e/storefront-layout). |
| 2 ★ | «Setări» → «Aspect»: alege un preset (cere confirmare), schimbă o culoare într-una cu… | **TRECUT** | În aplicația de probă: «Contrast 1,16:1 … (minim 4,5:1)», semnalat fără blocare; presetul cu confirmare, salvarea, reîncărcarea și previzualizarea în timp real sunt verificate în browser (e2e/appearance-editor). |
| 3 | În «Aspect», la CSS personalizat scrie @import url(https://exemplu.ro/a.css); și salvează. | **TRECUT** | E2E appearance-editor «CSS personalizat: cel cu url() e respins pe câmp; cel valid ajunge în temă,…» |
| 4 | În «Aspect»: logo, bara de anunț, varianta de antet, subsol și card de produs; salvează… | **TRECUT** | În aplicația de probă: logoul (dat ca adresă de imagine din bibliotecă) apare în antetul magazinului; bara de anunț și variantele de antet, subsol și card sunt verificate în browser (e2e/appearance-editor «variante de pagină și bară de anunț»). |
| 5 | Deschide o adresă inexistentă și, cât se încarcă o listă, privește pagina. | **TRECUT** | E2E storefront-layout «o eroare într-o pagină păstrează cadrul și arată starea de eroare, cu…» E2E storefront-layout «cât se încarcă pagina apare scheletul (regiune status, ocupat), apoi conținutul» E2E states-design «404 public: în cadrul vitrinei (header, footer), un singur H1 și o acțiune;…» |
| 6 ★ | Într-o fereastră privată, pe acasă: bannerul de cookie-uri. | **TRECUT** | E2E storefront-layout «prima vizită: bannerul apare după hidratare (cookie-ul se citește în browser,…» E2E storefront-layout ««Refuz» și «Acceptă tot» au exact același stil și aceeași înălțime (refuzul e…» E2E storefront-layout «din subsol alegerea se poate schimba oricând, pornind de la alegerea curentă» |
| 7 ★ | «Setări» → «Mentenanță»: pornește, deschide magazinul într-o fereastră privată și /admin… | **TRECUT** | E2E appearance-editor «pornit din admin: vizitatorii primesc 503 cu Retry-After și mesajul; admin,…» E2E appearance-editor «oprit din admin: vitrina se redeschide (200), iar /mentenanta redevine 404» |

## FAZA 7 — STOREFRONT CATALOG

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | /magazin: filtrează după brand și după un interval numeric scris cu virgulă (12,5);… | **TRECUT** | E2E storefront-catalog «formularul GET ajunge la adresa canonică, lista se îngustează, apar chip-uri…» E2E storefront-catalog «intervalul se scrie cu virgulă: chip-ul, câmpul și adresa canonică» |
| 2 | Pe telefon (fereastră îngustă), pe /magazin, apasă «Filtrează». | **TRECUT** | E2E storefront-catalog «bifa aplică singură filtrul; intervalul are glisoare legate de câmpuri;…» |
| 3 | Scrie «pompa» în căutarea din antet, mergi cu săgețile, Escape, apoi Enter; caută și… | **TRECUT** | E2E storefront-catalog «autocomplete în header: sugestii, navigare cu tastatura; Enter fără sugestie…» E2E storefront-catalog «găsește fără diacritice și cu diacritice; pagina de căutare nu se indexează» |
| 4 | Deschide /brand/… și /colectie/… pentru un brand și o colecție. | **TRECUT** | Listele de marcă și de colecție sunt verificate în browser: e2e/card-add-to-cart «categorie, marcă și căutare» și e2e/content16c (colecția în ordinea aleasă). |
| 5 ★ | Un produs cu etichetă energetică, documente și piese: taburile de jos. | **TRECUT** | În aplicația de probă: clasa energetică A++ pe pagina produsului, documentul în «Descărcări», fila «Piese de schimb» și «Se montează cu». |
| 6 ★ | Pe un produs epuizat: formularul «Anunță-mă», fără să bifezi acordul, apoi cu bifa. | **TRECUT** | În aplicația de probă: bifa de acord e nebifată din start; fără ea formularul e refuzat, cu ea cererea se înregistrează. |
| 7 | Un produs cu titlu foarte lung, în listă. | **TRECUT** | E2E storefront-catalog «titlul foarte lung de produs coboară o treaptă și nu depășește trei rânduri pe…» |
| 8 ★ | Deschide /sitemap.xml, /robots.txt, /llms.txt și caută în sursa paginii unui produs… | **TRECUT** | E2E storefront-catalog «robots.txt, sitemap.xml și llms.txt» E2E storefront-catalog «categoria are BreadcrumbList și ItemList; produsul are Product cu oferta…» E2E seo-feed-analytics «sitemap: produsul activ apare, ciorna nu» |
| 9 | «catalog.showSalePricing» (afișarea prețului vechi tăiat) e oprit implicit: nu îl porni… | **TRECUT** | În aplicația de probă (la 390 px): setarea oprită, o singură sumă, nimic tăiat; promoția activă nu se aplică nici în coș cât setarea e oprită (comportament intenționat). |

## FAZA 8 — MOTOR DE PREȚURI ȘI COȘ

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | «Setări» → «Coș și transport»: prag de transport gratuit 300; pune în coș produse de 199… | **TRECUT** | E2E cart-free-shipping «din admin: pragul se setează, indicatorul apare în coș și dispare când câmpul…» Sumele apar acum în «lei», nu în «RON». |
| 2 ★ | Adaugă un produs vândut în pași (6,09 mp la 123,45 lei/mp) și unul la sac (2 × 120 lei). | **TRECUT** | E2E cart «3 cutii de 2,03 mp = 6,09 mp = 751,81 lei (nu 751,80); apoi 4 cutii = 8,12 mp…» E2E cart «prețul pe pas: 2 saci de 25 kg × 120,00 = 240,00 lei, fără rotunjire» |
| 3 ★ | Adaugă un produs «La comandă» cu termen de 21 de zile lângă unul din stoc. | **TRECUT** | E2E cart «coș mixt: livrare toată odată, cu termenul cel mai lung» |
| 4 ★ | Cu un produs în coș, fă-l indisponibil din admin și reîncarcă /cos. | **TRECUT** | E2E cart «produs devenit indisponibil: marcat, ieșit din total, cu acțiune clară de…» |
| 5 ★ | Schimbă prețul unui produs aflat în coș și reîncarcă /cos. | **TRECUT** | E2E cart «preț schimbat: mesaj cu vechiul și noul preț, totalul urmează prețul curent,…» |
| 6 | Pe o pagină cu piese de schimb, adaugă o piesă din tabel în coș. | **TRECUT** | În aplicația de probă: piesa adăugată din tabel apare în coș, 1 buc, cu prețul ei. |
| 7 ★ | Ca vizitator pune produse în coș, apoi autentifică-te ca un client care are deja coș. | **TRECUT** | E2E cart «coșul de oaspete se mută în coșul contului; cookie-ul dispare, insigna arată…» E2E cart-lock «îmbinarea coșului de oaspete la autentificare așteaptă blocarea coșului contului» |
| 8 | /cos pe telefon și în sursa paginii. | **TRECUT** | E2E cart «pagina de produs: bara lipicioasă cu «Adaugă în coș»; /cos fără defilare…» E2E cart «meta robots noindex și Disallow în robots.txt» |
| 9 | Butonul din coș spre finalizare. | **TRECUT** | E2E cart «finalizarea duce la /checkout când coșul nu are probleme, transportul se…» |

## FAZA 9 — CHECKOUT ȘI PLASARE COMANDĂ

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 | «Setări» → «Zone de livrare»: schimbă un preț; adaugă o zonă cu un județ deja luat;… | **TRECUT** | E2E shipping-zones «creează, editează și șterge o zonă; județul nu poate fi în două zone active;…» |
| 2 ★ | Finalizează o comandă cu ramburs ca vizitator (Alba, Alba Iulia). | **TRECUT** | E2E checkout «de la coș la confirmare, cu totaluri corecte, comandă confirmată, stoc…» |
| 3 ★ | O comandă cu transfer bancar. | **TRECUT** | E2E checkout «date bancare fictive, termen de rezervare, comandă în așteptare, fără taxă de…» |
| 4 ★ | Coș cu un produs «La comandă»: metodele de plată. | **TRECUT** | E2E checkout «rambursul e dezactivat cu explicație; transferul merge; comanda păstrează…» |
| 5 ★ | Coș peste 10.000 lei ca persoană fizică; apoi cu firmă (CUI de probă RO14399840, «Firma… | **TRECUT** | E2E checkout «peste 10.000 lei (persoană fizică) rambursul dispare, cu explicație;…» E2E checkout «o sumă de 5.500 lei: persoană fizică da, firmă (CUI) nu — limita de 5.000 lei» |
| 6 ★ | Apasă de două ori repede «Plasează comanda». | **TRECUT** | E2E checkout «dublu-click pe «Plasează comanda»: o singură comandă» |
| 7 ★ | /comanda/urmarire: număr și email corecte, apoi o pereche greșită. | **TRECUT** | E2E checkout «perechea corectă arată comanda; oricare pereche greșită dă ACELAȘI mesaj; nu…» |
| 8 | Adresă în București cu «Sector 3»; comandă pe telefon cu bannerul de cookie-uri deschis. | **TRECUT** | E2E checkout «cele 6 sectoare sunt selectabile ca localitate și se salvează pe comandă» E2E checkout «bannerul de cookie-uri nu acoperă butonul «Plasează comanda»; fără derulare…» |
| 9 | Cererea de instalare din checkout, lăsată nebifată. | **TRECUT** | E2E checkout «bifa de instalare e nebifată implicit, nu schimbă totalul, iar observațiile se…» |

## FAZA 10 — PLĂȚI ONLINE

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Comandă cu «Card online» → «Plătește» în pagina DEMO. | **TRECUT** | E2E card-payments «succes: confirmarea vine din notificare, pagina de așteptare o arată, comanda…» |
| 2 ★ | La alta, «Refuză plata», apoi «Reîncearcă plata». | **TRECUT** | E2E card-payments «eșec: comanda rămâne în așteptare, stocul se eliberează; «Reîncearcă plata»…» |
| 3 | Ajungi în pagina de plată și nu plătești; deschide /comanda/plata/<id> din adresă. | **TRECUT** | E2E card-payments «returul clientului la pagina de plată NU confirmă nimic: fără notificare,…» |
| 4 ★ | «Plătește, cu notificarea trimisă de 3 ori». | **TRECUT** | E2E card-payments «același webhook trimis de 3 ori: un singur efect (o confirmare, o angajare, un…» |
| 5 ★ | «Plătește altă sumă». | **TRECUT** | E2E card-payments «sumă diferită: comanda NU se confirmă, plata cere atenție, clientul vede că…» E2E payments-admin «suma greșită apare în «Necesită atenție», cu instrucțiune în română» |
| 6 ★ | Pe o plată reușită: rambursare parțială 50 lei, apoi «Rambursează tot»; încearcă peste… | **TRECUT** | E2E payments-admin «rambursare parțială apoi totală din admin; plafonul se aplică; Contabilul nu…» |
| 7 | «La rambursare, DEMO răspunde: manual necesar», rambursează, apoi «Am rambursat manual»… | **TRECUT** | E2E payments-admin «rambursare manuală necesară: apare în «Necesită atenție», se închide cu…» |
| 8 ★ | Cu rol Contabil, Suport și Manager deschide «Plăți». | **TRECUT** | E2E payments-admin «Suport nu vede plățile; Manager le vede, dar nu configurează; Contabilul doar…» |
| 9 | La EuPlătesc pune chei inventate, salvează, apoi «Treci în LIVE». | **TRECUT** | E2E payments-admin «cheile se salvează criptat și nu se mai afișează; formatul se validează; LIVE…» Cu chei inventate; nimic nu pleacă spre procesator. |
| 10 ★ | Din PowerShell, o notificare nesemnată: try { Invoke-WebRequest -Method Post -Uri… | **TRECUT** | În aplicația de probă: notificare nesemnată → 401, iar «Setări» → «Plăți cu card» arată «IPN-uri respinse în ultimele 24 h: 1». |
| 11 | Activează «Ridicare personală»: cere stradă și oraș în «Datele firmei»; comandă cu… | **TRECUT** | E2E checkout-pickup «adresa magazinului apare în toate locurile; adresa clientului nu e prezentată…» E2E checkout-pickup «o schimbare ulterioară a adresei magazinului nu modifică o comandă veche» E2E checkout-pickup «ridicarea dispare din checkout, livrarea cu curier rămâne» |
| 12 | Plată reală pe contul tău de test Netopia sau EuPlătesc (cont și chei de sandbox). | **NU SE POATE DE PE PC** | Cere un cont de test (sandbox) Netopia sau EuPlătesc, cu cheile lui. |

## FAZA 11 — ADMIN COMENZI ȘI EMAILURI

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | «Setări» → «Plăți cu card»: limită de rambursare pentru Suport 500; cu un cont Suport… | **TRECUT** | test return-flow «rolul cu limită (Suport)» test digital-refund «limita rolului Suport se aplică» |
| 2 ★ | «Marchează plătit» la un transfer bancar fără referință, apoi cu referință. | **TRECUT** | E2E orders-offers «transfer bancar: comanda apare în listă, «Marchează plătit» o confirmă,…» Fără referință: «Scrie referința din extras». |
| 3 | Marcajul «La furnizor…» pe o comandă. | **TRECUT** | test admin-order-list «fiecare comandă apare exact în vederile ei» E2E account «sumarul și istoricul arată comenzile lui; detaliul nu conține nimic intern» |
| 4 | Comandă cu ridicare și ramburs. | **TRECUT** | test checkout-dto «Plătești în magazin la ridicare» E2E pickup-collect «checkout: «Vei primi X puncte» sub total, de la deschidere, schimbat de…» |
| 5 ★ | «Comenzi» → «Oferte de plată» → «Ofertă nouă»; deschide linkul într-o fereastră privată;… | **TRECUT** | E2E orders-offers «oferta creată, deschisă din link într-o fereastră separată, plătită prin DEMO:…» E2E orders-offers «după conversie, din link se continuă plata ACEEAȘI comenzi (fără a doua…» |
| 6 | Golește stocul unui produs din ofertă și redeschide linkul; în admin «Retrimite (link… | **TRECUT** | E2E orders-offers «stocul a dispărut între timp: nu se creează comandă, oferta devine «Învechită»» E2E orders-offers «retrimiterea dă un link nou, iar cel vechi nu mai merge» |
| 7 | Plasează o comandă și privește clopoțelul și contoarele din meniu. | **TRECUT** | În aplicația de probă: la comandă nouă apare numărul pe «Comenzi» (scade la anulare) și pleacă emailul intern «Comandă nouă …» către destinatarii din «Setări» → «Email». Clopoțelul rămâne gol la o comandă obișnuită: el adună doar situațiile de rezolvat. (la o cerere de retur apare «Cerere nouă de retur», probat.) |
| 8 | «Comenzi» → «Șabloane email»: previzualizează, trimite test, modifică un text; pune… | **TRECUT** | În aplicația de probă: previzualizare, test primit în cutia de probă («[TEST] … »), variabila inexistentă refuzată, textul propriu cu {{numar}} salvat și revenit la implicit. |
| 9 ★ | Export CSV de comenzi, deschis cu dublu-click în Excel. | **TRECUT** | Export din aplicația de probă (3 comenzi), deschis în Excel 16: coloane separate, diacritice corecte, fără preț de achiziție. |
| 10 | Alerta de stoc SmartBill pe email: acoperită doar de teste automate. | **DEPĂȘIT** | SmartBill a fost înlocuit de Oblio: alerta pe email la nepotriviri e acoperită de testele sincronizării Oblio. |

## FAZA 12 — LIVRARE ȘI AWB

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Produs paletizat în coș. | **TRECUT** | E2E shipping «un produs `pallet`: doar transport paletizat, 350 lei, cu ramburs doar cu cardul» |
| 2 | Coș de peste ~100 kg; apoi schimbă prețul paletului în «Setări» → «Transport paletizat»… | **TRECUT** | E2E shipping «curierul peste 400 lei: curierul și easybox dispar, apare paletul de 350 lei» E2E shipping «se văd valorile implicite, valorile greșite se refuză, apoi paletul mai scump…» |
| 3 ★ | Pe o comandă: «Expediere» cu AWB scris manual → «Marchează expediată» → «Marchează… | **TRECUT** | E2E shipping «AWB manual la comanda paletizată: «expediată», email cu AWB, apoi «livrată»» |
| 4 ★ | «Comenzi» → «Rambursuri» → «Marchează încasat» cu suma, referința și data; o dată cu… | **TRECUT** | E2E shipping «rambursul: comanda apare la reconciliere și se încasează cu suma, referința și…» E2E pickup-collect «o sumă diferită, cu bifă: se înregistrează și comanda cere atenție» |
| 5 | Comandă cu ridicare: ecranul de expediere. | **TRECUT** | E2E shipping «comanda cu ridicare nu primește AWB și nu are formular de expediere» |
| 6 | «Setări» → «Curieri»: curierul DEMO; «Comenzi» → «Expediere în masă»; etichetă PDF/ZPL;… | **TRECUT** | E2E shipping «în masă, cu ramburs transmis; etichete PDF și ZPL; anulare readuce comanda în…» Curierul DEMO. |
| 7 | wootPRO sau Sameday cu cont real. | **TRECUT** | E2E shipping «wootPRO e singurul curier real, «încă netestat cu un cont real»; LIVE e…» Singurul curier real e wootPRO (Sameday direct nu mai există); proba cu cont real rămâne la tine. |
| 8 | Cu workerul pornit, urmărirea DEMO. | **TRECUT** | În aplicația de probă, cu workerul pornit: AWB DEMO, apoi stările «preluat», «în tranzit» și «livrat» au apărut singure; comanda a trecut în «livrată». |
| 9 | Lista de puncte easybox. | **DEPĂȘIT** | Easybox nu e construit (`shipping.easyboxEnabled` oprit); opțiunea rămâne ascunsă pentru produsele mari: E2E shipping «curierul peste 400 lei: curierul și easybox dispar, apare paletul de 350 lei» |

## FAZA 13 — FACTURARE ȘI E-FACTURA

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 | «Setări» → «Datele firmei»: program de ridicare; fă o comandă cu ridicare. | **TRECUT** | E2E invoicing «se salvează programul de ridicare; valorile salvate rămân după reîncărcare» E2E invoicing «checkout-ul și confirmarea arată programul de ridicare; la plasare factura…» |
| 2 ★ | «Setări» → «Facturare»: activează DEMO, «Testează conexiunea»; comandă ramburs. | **TRECUT** | E2E invoicing «DEMO apare cu garda de dezvoltare, se alege și se activează; LIVE la Oblio e…» E2E invoicing «panoul «Facturare» al comenzii: în coadă, apoi emis (SIMULAT), cu PDF marcat» Furnizorul DEMO. |
| 3 ★ | Comandă cu card DEMO, apoi una cu transfer (proformă), «Marchează plătit». | **TRECUT** | În aplicația de probă (facturare DEMO): factura la card după plată; la transfer întâi proforma, apoi factura după «Marchează plătit». Vezi și problema nereparată cu facturile rămase în așteptare. |
| 4 ★ | Anulează o comandă facturată. | **TRECUT** | E2E invoicing «storno total din panou: dialog de confirmare, apoi stornoul intră în coadă» test storno-total «anulare după retur parțial» |
| 5 | e-Factura pe factura DEMO: «Validată» manual. | **TRECUT** | test invoice-service «e-Factura se poate marca manual» Numai pe factura DEMO; la Oblio e-Factura se face din contul Oblio. |
| 6 | SmartBill cu chei inventate (nu reale); așteaptă ~25 de minute cu workerul pornit;… | **DEPĂȘIT** | SmartBill a fost scos; înlocuitorul e Oblio. Comportamentul (document cu rezultat nesigur, reîncercarea cere confirmare): E2E invoicing «un document eșuat cu rezultat nesigur: «Reîncearcă» cere confirmarea că nu…» |
| 7 ★ | «Comenzi» → «Fără factură» → «Emite factura»; «Comenzi» → «Facturi»: filtru și PDF. | **TRECUT** | E2E invoicing «lista «Comenzi fără factură»: o comandă confirmată, fără factură, apare cu…» E2E invoicing «panoul «Facturare» al comenzii: în coadă, apoi emis (SIMULAT), cu PDF marcat» |
| 8 | Verificarea rotunjirii pe cont SmartBill de test: npm.cmd run… | **DEPĂȘIT** | Scriptul e acum pentru Oblio. Rulat pe baza de probă fără `--confirm-cont-de-test`: a afișat doar planul celor 3 proforme, fără să contacteze Oblio. |
| 9 | Storno la rambursare parțială fără retur. | **DEPĂȘIT** | Storno la rambursare fără retur e construit între timp: test storno-total «suma rambursată, TVA din brut la cota facturii» |

## FAZA 14 — CONT CLIENT ȘI RETURURI

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Creează și confirmă un cont cu emailul folosit la o comandă de vizitator. | **TRECUT** | În aplicația de probă: cont creat și confirmat cu emailul unei comenzi de vizitator: se văd cele două comenzi ale acelui email, nu și comanda altui email. |
| 2 ★ | /cont/comenzi/…: cronologia comenzii și factura. | **TRECUT** | E2E account «sumarul și istoricul arată comenzile lui; detaliul nu conține nimic intern» |
| 3 ★ | Cu alt client, deschide adresa comenzii sau a facturii primului. | **TRECUT** | E2E account «alt client nu vede comanda, returul sau factura clientului» |
| 4 | «Comandă din nou»; adrese: adaugă, editează, implicită, șterge. | **TRECUT** | «Comandă din nou» umple coșul (probat, 390 px); adresele: adaugă, editează, implicită, șterge prin E2E account «se adaugă o adresă (devine implicită), se modifică și se șterge cu dialog». |
| 5 | Favorite oprite, apoi npm.cmd run dev:flag -- wishlist on. | **TRECUT** | E2E account «ruta și API-ul dau 404, iar meniul nu are «Favorite»» |
| 6 ★ | /cont/date-personale: nume, telefon, parolă; «Oferte și noutăți»; export de date. | **TRECUT** | E2E account «profil, preferințe (marketing implicit oprit), export fără câmpuri interne» |
| 7 ★ | Șterge contul cu o comandă sau un retur deschis, apoi pe un cont fără nimic deschis. | **TRECUT** | E2E account «ștergerea e refuzată cât există comenzi nefinalizate (cu mesaj clar)» E2E account «ștergerea reușește pe un cont fără comenzi nefinalizate: contul se…» |
| 8 ★ | Retur: comandă «Marchează ridicată», cerere din cont, aprobare, AWB, recepție,… | **TRECUT** | E2E account «aprobare, AWB manual, recepție, inspecție și rambursare pornită» E2E account «clientul vede AWB-ul de retur și starea; nu vede nota internă» |
| 9 ★ | Retur respins; anulat; cantitate peste cea cumpărată; în afara termenului. | **TRECUT** | E2E account «returul nu se poate cere înainte de livrare» E2E account «cantitate peste cât a rămas: refuzată de server; apoi o cerere validă, cu…» E2E account «alt client nu vede comanda, returul sau factura clientului» |
| 10 | «Comenzi» → «Retururi» → motive: filtru și CSV în Excel; verifică pe roluri. | **TRECUT** | În aplicația de probă, cu un retur real: raportul de motive, filtrul pe stare, CSV deschis în Excel (4 coloane, diacritice corecte); rolul Depozit primește «Acces interzis» și CSV 403, iar fără cont 401. |

## MINI-FAZA STORNO-TOTAL — STORNARE TOTALĂ CORECTĂ

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Comandă cu card DEMO de 5 × 200 lei cu ridicare, factură DEMO; retur parțial de 400;… | **TRECUT** | test storno-total «calea 2, rambursarea manuală» |
| 2 ★ | Pe o comandă cu un storno parțial: «stornează» manual, de două ori. | **TRECUT** | test storno-total «calea 3, acțiunea manuală» test storno-total «rest zero» |
| 3 ★ | Anulare după storno parțial; ramburs returnat. | **TRECUT** | test storno-total «anulare după retur parțial» test storno-total «refuz de ramburs după retur parțial» |

## Faza 14b — produse digitale

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 | Admin: produsul DEMO → tabul «Conținut digital»; apoi pagina produsului în magazin. | **TRECUT** | E2E digital «tabul «Conținut digital»: încarcă un fișier cu progres, îl marchează…» E2E digital «previzualizarea e publică doar pentru modulul marcat; produsul arată secțiunea…» |
| 2 ★ | /cont/produsele-mele: deschide lecția și «Descarcă» de mai multe ori. | **TRECUT** | E2E digital «detaliul: modulul se descarcă prin link scurt, contorul scade, la limită…» E2E digital «adminul resetează contorul din panoul «Acces digital»; clientul descarcă din nou» |
| 3 ★ | Comanda B: stare, apoi marchează livrată. | **TRECUT** | E2E digital «biblioteca: dreptul acordat cu descărcările rămase și comanda «în așteptarea…» E2E checkout-digital «coș mixt cu ramburs: pas de livrare și «la nivelul solului» pentru partea…» |
| 4 ★ | Copiază un link de descărcare, așteaptă să expire; deschide-l; încearcă din alt cont. | **TRECUT** | E2E digital «alt client primește 404 pe pagină și pe cerere de link; fără sesiune: 401» test s3-driver «linkul semnat modificat sau expirat» |
| 5 ★ | «Comenzi» → «Acces digital»: resetează, prelungește, retrage, restabilește. | **TRECUT** | test digital-admin «prelungirea: crește limita» test digital-admin «revocarea oprește linkurile» E2E digital «adminul resetează contorul din panoul «Acces digital»; clientul descarcă din nou» |
| 6 ★ | Rambursează o linie digitală. | **TRECUT** | test digital-grant «rambursare integrală» test checkout-digital-access «rambursarea comenzii digitale» |
| 7 | Jurnalul de acces; «Setări» → «Livrare conținut digital»: pragul de IP. | **TRECUT** | test digital-admin «jurnalul de accesări» test digital-rules «distinct» Cheile Bunny/S3 reale nu se probează de aici. |
| 8 ★ | Șterge contul unui client cu acces și exportă datele înainte. | **TRECUT** | E2E digital «exportul de date conține achiziția digitală, fără chei de stocare sau jetoane» test digital-privacy «ștergerea contului» |

## Faza 14c — checkout digital

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Pagina unui produs digital. | **TRECUT** | E2E checkout-digital «oaspetele cu un produs digital: fără selector de cantitate, «Disponibil», e…» |
| 2 ★ | Comandă ca vizitator un produs digital. | **TRECUT** | E2E checkout-digital «oaspetele cu un produs digital: fără selector de cantitate, «Disponibil», e…» E2E checkout-digital «contul cu emailul neverificat nu poate comanda produse digitale; poate cere…» |
| 3 ★ | Coș 100% digital: pașii și metodele. | **TRECUT** | E2E checkout-digital «coș 100% digital cu transfer bancar: fără livrare, fără ramburs, bifa legală…» |
| 4 ★ | Bifa «Solicit livrarea imediată…». | **TRECUT** | În aplicația de probă (curs digital, client autentificat, 390 px): bifa e separată de Termeni, nebifată din start, fără ea comanda nu se plasează (mesaj în română), iar emailul de confirmare îi reia textul. Reparat pe loc: rezumatul «Facturare» pomenea livrarea. |
| 5 ★ | Plată DEMO cu cardul; apoi una cu transfer și «Marchează plătit». | **TRECUT** | E2E checkout-digital «coș 100% digital cu transfer bancar: fără livrare, fără ramburs, bifa legală…» test checkout-digital-access «100% digital cu cardul» |
| 6 ★ | Coș mixt cu ramburs. | **TRECUT** | E2E checkout-digital «coș mixt cu ramburs: pas de livrare și «la nivelul solului» pentru partea…» |
| 7 | Comanda digitală în «Expediere în masă»; factura ei. | **TRECUT** | E2E checkout-digital «coș 100% digital cu transfer bancar: fără livrare, fără ramburs, bifa legală…» test invoice-digital «comandă doar digitală» |
| 8 | Coș cu 2 bucăți din același produs digital («Păstrează 1 bucată»). | **TRECUT** | E2E checkout-digital «un coș vechi cu 2 bucăți digitale cere o decizie: nu se modifică în tăcere,…» |

## FAZA 15 — GRUPURI DE CLIENȚI, PREȚURI DE PARTENER ȘI NIR

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | «Clienți» → «Grupuri de clienți»: privește grupurile; creează, editează și șterge un… | **TRECUT** | E2E customer-groups «admin: grupurile — CRUD cu selector de tip, «Client standard» neștergibil» test customer-group-service ««Client standard»: se redenumește, dar nu se șterge» |
| 2 | «Clienți» → «Lista clienților»: filtrează, atribuie unul și apoi mai mulți într-un grup. | **TRECUT** | E2E customer-groups «admin: atribuire individuală și în masă, cu badge și filtru în lista de clienți» |
| 3 ★ | Cu un client Fidel, pagina unui produs de 100 lei. | **TRECUT** | E2E customer-groups «clientul Fidel: prețul −5% pe pagina produsului, «Preț standard» tăiat,…» |
| 4 | Preț redus + grup (cere afișarea prețului redus, în așteptarea avizului juridic). | **TRECUT** | test cart-group-pricing «fără cumul se ia cel mai mic preț» |
| 5 ★ | Produs cu cost NIR 100 lei, client Partener 1. | **TRECUT** | E2E customer-groups «clientul Partener: prețul cost-plus (135,52) pe pagină și în coș; produsul…» test cart-group-pricing «costNet 100,00 · adaos 12%» |
| 6 ★ | Comandă de partener și factura ei. | **TRECUT** | test checkout-group «nimic despre cost în comandă» Factura se construiește numai din liniile comenzii. |
| 7 ★ | După pasul cu clientul, deschide același produs într-o fereastră privată. | **TRECUT** | E2E customer-groups «oaspetele și clientul fără grup văd prețurile publice, iar pagina publică din…» |
| 8 ★ | «Catalog» → «Import prețuri NIR»: șablon, verifică în Excel, previzualizare, confirmă,… | **TRECUT** | E2E nir-import «previzualizarea nu scrie nimic; confirmarea aplică în fundal; raportul se…» E2E nir-import «același fișier a doua oară: totul «neschimbat», fără rânduri noi de istoric;…» |
| 9 ★ | Cu un cont care nu e proprietar sau administrator, /admin/produse/import-nir. | **TRECUT** | E2E nir-import «permisiuni: managerul vede costul, dar nu importă; editorul nu vede nimic;…» |
| 10 | Filtrul «fără preț NIR» și «Clienți» → «Vânzări per grup». | **TRECUT** | E2E nir-import «fără preț NIR: indicator și filtru în lista de produse, doar pentru cine vede…» E2E customer-sales «Managerul vede numerele, nu și sumele, și i se spune de ce» |
| 11 ★ | Trei comenzi obișnuite (vizitator, client, ramburs). | **TRECUT** | E2E checkout «de la coș la confirmare, cu totaluri corecte, comandă confirmată, stoc…» E2E checkout «date bancare fictive, termen de rezervare, comandă în așteptare, fără taxă de…» |

## MINI-FAZA PRISMA-JOIN-TEMA — FILTRE, COȘ ȘI TEMA ADMINULUI

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | /categorie/…: filtrează după brand și după un atribut numeric, apoi după o opțiune din… | **TRECUT** | E2E storefront-catalog «formularul GET ajunge la adresa canonică, lista se îngustează, apar chip-uri…» E2E storefront-catalog «filtrul pe opțiuni de atribut (listă) îngustează lista în build-ul de producție» |
| 2 ★ | Adaugă în coș ca vizitator, apoi autentifică-te. | **TRECUT** | E2E cart «coșul de oaspete se mută în coșul contului; cookie-ul dispare, insigna arată…» |
| 3 ★ | Comandă cu două variante ale aceluiași produs. | **TRECUT** | În aplicația de probă: comandă ramburs cu ambele variante ale aceluiași produs (E2E-000007): «angajat» crește cu 1 la amândouă. |
| 4 | Windows în mod întunecat, admin pe «Luminos»; deconectează-te și intră iar; apoi… | **TRECUT** | E2E admin-theme ««Întunecat» salvat: adminul e întunecat de la prima afișare, deși sistemul e…» E2E admin-theme «fără alegere salvată: meniul evidențiază «Sistem», iar adminul urmează…» E2E admin-theme ««Întunecat» salvat: adminul e întunecat și meniul evidențiază «Întunecat»,…» Modul întunecat al sistemului e emulat de browser. |

## Faza 15b — puncte de loialitate

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | «Setări» → «Puncte de loialitate»: activează «Reducere pe factură» și bifa «Cere… | **DEPĂȘIT** | Nu există o bifă de confirmare: e un avertisment («Cere confirmarea contabilului…»), iar în pachet tratamentul TVA e gol, caz în care punctele nu se pot folosi (test loyalty-settings «folosirea punctelor cere și»). |
| 2 | Ca vizitator, pe un produs. | **TRECUT** | E2E loyalty «pagina produsului: oaspetele e invitat să-și facă cont, clientul vede punctele…» |
| 3 ★ | Client Standard cumpără de cel puțin 300 lei cu card DEMO, ridicare; admin «Marchează… | **TRECUT** | E2E loyalty «comanda livrată (ridicată) apare în cont cu punctele în așteptare și data» |
| 4 ★ | npm.cmd run dev:loyalty -- --zile=15. | **TRECUT** | test loyalty-checkout «jobul nu acordă înainte de termen»; comanda `dev:loyalty -- --zile=15` rulată pe baza de probă. |
| 5 ★ | «Clienți» → «Puncte»: ajustează cu 500, cu motiv; clientul deschide /cont/puncte. | **TRECUT** | E2E loyalty «admin: ajustarea cere motiv; apare în istoric și în contul clientului, fără…» |
| 6 ★ | La checkout folosește puncte la maximum, cu ridicare. | **TRECUT** | E2E loyalty «checkout: cursorul merge până la maxim, reducerea e o linie separată, cardul…» test loyalty-checkout «minimul în bani» |
| 7 ★ | Anulează comanda; fă un retur parțial pe alta. | **TRECUT** | E2E loyalty «anularea unei comenzi cu puncte le întoarce în cont» test loyalty-returns «retur parțial, apoi restul» |
| 8 ★ | Client Fidel și client Partener. | **TRECUT** | E2E loyalty «pagina produsului: oaspetele e invitat să-și facă cont, clientul vede punctele…» E2E loyalty «Partenerul nu primește promisiuni de puncte în checkout» |
| 9 | Pragul de transport gratuit cu puncte; limita de ramburs 500 (apoi pune înapoi). | **TRECUT** | test loyalty-checkout «limita de ramburs se compară cu suma încasată DUPĂ puncte» test loyalty-checkout «transport gratuit se calculează ÎNAINTE de puncte» |
| 10 | Pune tratamentul TVA pe «Nestabilit», apoi înapoi. | **TRECUT** | E2E loyalty «fără tratament TVA stabilit nu există cursor și nici nota din coș» |
| 11 | «Clienți» → «Datorie în puncte», CSV în Excel. | **TRECUT** | Din aplicația de probă: CSV-ul datoriei în puncte, deschis în Excel 16 (coloane separate, «Luna expirării», rândul «În așteptare», diacritice corecte). |
| 12 | npm.cmd run dev:loyalty -- --zile=340 (ireversibil: mută datele punctelor). | **TRECUT** | test loyalty-jobs «pleacă pentru lotul care expiră»; comanda `dev:loyalty -- --zile=340` rulată pe baza de probă. |
| 13 ★ | Client deschide /admin/clienti/puncte; apoi npm.cmd run dev:flag -- loyalty off. | **TRECUT** | E2E loyalty «permisiuni: Depozit nu vede nimic, Contabilul vede fără ajustare și descarcă…» E2E loyalty «flag-ul oprit ascunde meniul, rutele și mesajele din vitrină» |
| 14 ★ | Trei comenzi fără puncte. | **TRECUT** | E2E checkout «de la coș la confirmare, cu totaluri corecte, comandă confirmată, stoc…» E2E checkout «date bancare fictive, termen de rezervare, comandă în așteptare, fără taxă de…» |

## MINI-FAZA RIDICARE-INCASARE — RIDICARE ȘI ÎNCASARE LA GHIȘEU

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Comandă ramburs cu ridicare, cu puncte folosite (clientul A are 100 de puncte puse de… | **TRECUT** | E2E pickup-collect «checkout: «Vei primi X puncte» sub total, de la deschidere, schimbat de…» |
| 2 ★ | În «Expediere»: «Marchează ridicată și încasată». | **TRECUT** | E2E pickup-collect «admin: «Marchează ridicată și încasată» în Expediere; comanda plătită și…» |
| 3 ★ | Cu o sumă diferită de total. | **TRECUT** | E2E pickup-collect «o sumă diferită, cu bifă: se înregistrează și comanda cere atenție» |
| 4 | Panoul «Retururi» al aceleiași comenzi. | **TRECUT** | E2E pickup-collect «admin: «Marchează ridicată și încasată» în Expediere; comanda plătită și…»: după «Marchează ridicată și încasată», panoul «Retururi» nu are niciun buton. |
| 5 ★ | Exportul de date al clientului; un retur al comenzii; rambursare manuală din clopoțel. | **TRECUT** | E2E pickup-collect «admin: «Marchează ridicată și încasată» în Expediere; comanda plătită și…» (exportul are punctele, fără motive interne) și E2E pickup-collect «rambursarea returului: adminul vede înainte câte puncte se întorc» («Se întorc 100 de puncte clientului»). |
| 6 | Card cu ridicare ca vizitator: «Marchează ridicată»; ramburs prin curier: «Comenzi» →… | **TRECUT** | E2E pickup-collect «client fără cont: mesajul de cont sub total; Depozitul nu poate încasa la…» E2E shipping «rambursul: comanda apare la reconciliere și se încasează cu suma, referința și…» test cod-pickup-collect «fără puncte în așteptare și fără acordare» |

## Faza 15c — vouchere cadou

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | «Setări» → «Vouchere cadou» fără tratament TVA. | **TRECUT** | E2E vouchers «cu tratamentul TVA gol: avertismentul, activare blocată și niciun câmp de…» |
| 2 ★ | Doar pentru probă: «Voucher cu utilizare unică: TVA la vânzare», «Activează vânzarea de… | **TRECUT** | E2E vouchers «adminul setează tratamentul și activează vânzarea; produsul apare în vitrină» |
| 3 ★ | Cumpără 200 lei pentru un destinatar. | **TRECUT** | E2E vouchers «cumpărarea unui voucher de 200 lei cu cardul DEMO: email cu codul la…» |
| 4 ★ | Folosește-l parțial: 2 produse de 150 lei. | **TRECUT** | E2E vouchers «destinatarul îl folosește parțial: cardul plătește totalul minus voucherul; a…» |
| 5 ★ | Voucher de 500 care acoperă tot. | **TRECUT** | test voucher-checkout «500,00 pe 300,00 cu ridicare» test voucher-checkout «o metodă greșită e refuzată» |
| 6 ★ | Cod greșit sau folosit. | **TRECUT** | E2E vouchers «cod greșit: același mesaj general, fără alt detaliu» |
| 7 ★ | Încearcă puncte și voucher împreună. | **TRECUT** | test voucher-checkout «cu voucher aplicat, punctele nu se mai oferă» |
| 8 ★ | Anulează comanda cu voucher; retur parțial pe una plătită mixt. | **TRECUT** | test voucher-orders «anulare de admin» test voucher-returns «retur parțial, apoi rambursare liberă» |
| 9 | «Retragere în 14 zile» pe un voucher nefolosit. | **TRECUT** | test voucher-purchase «retragerea unui voucher cumpărat singur» test voucher-purchase «după 14 zile e refuzată» |
| 10 ★ | «Clienți» → «Vouchere cadou»: cod mascat, «Arată codul», «Scade din sold» (motiv… | **TRECUT** | E2E vouchers «adminul vede codul mascat, îl dezvăluie și anulează voucherul; apoi codul nu…» |
| 11 ★ | Cu un cont fără drept, /admin/clienti/vouchere. | **TRECUT** | E2E vouchers «fără permisiune: depozitul nu vede meniul, ecranele sau exportul» |
| 12 | npm.cmd run dev:voucher -- --zile=340 (schimbă toate voucherele, ireversibil), apoi --… | **TRECUT** | test voucher-purchase «avertizarea pleacă o singură dată» și test voucher-purchase «jobul de expirare»; `dev:voucher` cu 340, 0 și 30 de zile rulat pe baza de probă. |
| 13 | «Clienți» → «Datorie în vouchere», CSV în Excel; apoi npm.cmd run dev:flag -- vouchers… | **TRECUT** | Din aplicația de probă: CSV-ul datoriei în vouchere deschis în Excel 16; funcția oprită ascunde ecranele (E2E vouchers «raportul de datorie se descarcă pentru Excel; funcția oprită ascunde ecranele…»). |

## MINI-FAZA CARD-ADAUGA-IN-COS — BUTON DE COȘ PE CARDURI

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Acasă: «Adaugă în coș» pe un card, de două ori. | **TRECUT** | E2E card-add-to-cart «pagina de start: butonul stă sub preț; clic → sertarul cu produsul, contorul…»: pe pagina de start, două apăsări dau «2 buc» în sertar și contorul crește. |
| 2 ★ | Card de produs indisponibil, cu variante și «La comandă». | **TRECUT** | E2E card-add-to-cart «categorie, marcă și căutare: aceleași trei situații peste tot» E2E card-add-to-cart ««Alege opțiunile» duce pe pagina produsului și nu pune nimic în coș» |
| 3 ★ | Produs vândut în pași («Liner placare»). | **TRECUT** | E2E card-add-to-cart «magazinul: pasul de vânzare și minimul se respectă, apoi comanda se finalizează» |
| 4 | /magazin, categorie, /cautare, /brand/…, produse similare, sugestiile din /cos. | **TRECUT** | E2E card-add-to-cart «categorie, marcă și căutare: aceleași trei situații peste tot» E2E card-add-to-cart «pe pagina coșului, produsele sugerate au butonul; adăugarea actualizează coșul» |
| 5 ★ | Client Partener pe card. | **TRECUT** | E2E card-add-to-cart «clientul Partener: prețul din sertar e cel de pe card, iar HTML-ul din cache…» |
| 6 | Card orizontal din «Setări» → «Aspect»; telefon; tema închisă. | **TRECUT** | În aplicația de probă, 390 px: card orizontal ales în «Aspect», temă deschisă și închisă: fără derulare laterală, butonul de 48 px, fără erori. |
| 7 | npm.cmd run dev:flag -- wishlist on și apoi off; /cont/favorite. | **TRECUT** | E2E card-add-to-cart «în listă: inima adaugă la favorite fără să deschidă produsul; ea și «Adaugă în…» E2E card-add-to-cart ««Favorite»: cardurile nu au buton de coș, iar inima scoate produsul fără să…» |
| 8 ★ | Doar cu tastatura (Tab, Enter) adaugă în coș și comandă cu DEMO. | **TRECUT** | În aplicația de probă, doar Tab, săgeți, spațiu și Enter: de la «Adaugă în coș» de pe card până la plata DEMO confirmată (E2E-000005). |

## Faza 15d — imagini din descrieri

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 | Import WooCommerce cu «Aduce și imaginile din descrieri, în fundal» (indisponibil fără… | **TRECUT** | E2E product-import-woo «domenii permise, verificare fără cereri, aplicare, descărcare în fundal care…» E2E product-import-woo «un cont fără drept de media importă produsele, dar nu vede opțiunea de imagini» |
| 2 | După descărcare, deschide un produs importat. | **TRECUT** | test description-images-importer «aceeași adresă la două produse» |
| 3 | Al doilea import identic; în istoric «Reia imaginile». | **TRECUT** | test description-images-importer «a doua rulare nu descarcă nimic» E2E product-import-woo «domenii permise, verificare fără cereri, aplicare, descărcare în fundal care…» |

## FAZA 16A — PAGINI, HOMEPAGE DIN BLOCURI ȘI MENIURI

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 | Deschide http://localhost:3000 într-o fereastră privată. | **TRECUT** | În aplicația de probă: titlul mare, banda de beneficii, categorii, produse recomandate, mărci; în subsol nu există «Informații», doar cele două legături legale și «Setările cookie-urilor» (apărute în Faza 17d). |
| 2 ★ | În fereastra obișnuită, conectat ca proprietar: meniul din stânga «Conținut» → «Pagini»… | **TRECUT** | E2E content «ciorna modificată nu schimbă pagina publică; «noindex» publicat scoate pagina…» |
| 3 | Apasă «Publică». | **TRECUT** | E2E content «pagină nouă cu două blocuri: adresa rezervată e refuzată, ciorna nu se vede,…» |
| 4 | Meniul «Media» → «Alege fișiere» → local-data\foto-hero\piscina-exterior.webp, așteaptă… | **TRECUT** | E2E content «pagina de start: imaginea din Media apare după publicare și fișierul nu se mai…» |
| 5 | La blocul «1. Hero» apasă «Mută jos», apoi «Publică». | **TRECUT** | E2E content ««Mută jos» schimbă ordinea blocurilor pe pagina de start, după publicare» |
| 6 ★ | «Conținut» → «Pagini» → «Pagină nouă»: «Titlu» „Despre noi” (adresa se propune… | **TRECUT** | E2E content «pagină nouă cu două blocuri: adresa rezervată e refuzată, ciorna nu se vede,…» |
| 7 | Apasă «Publică» și reîncarcă /despre-noi. | **TRECUT** | E2E content «pagină nouă cu două blocuri: adresa rezervată e refuzată, ciorna nu se vede,…» |
| 8 | «Conținut» → «Meniuri», la «Subsol: Informații» → «Adaugă element», «Tip de legătură»… | **TRECUT** | E2E content «meniurile: legătura periculoasă e refuzată; pagina adăugată în subsol și…» |
| 9 | «Pagină nouă» cu «Adresă» cos → «Creează ciorna». | **TRECUT** | E2E content «pagină nouă cu două blocuri: adresa rezervată e refuzată, ciorna nu se vede,…» |
| 10 ★ | «Media» → deschide fotografia → «Șterge…» → «Șterge definitiv». | **TRECUT** | E2E content «pagina de start: imaginea din Media apare după publicare și fișierul nu se mai…» |
| 11 | Deschide http://localhost:3000/sitemap.xml (Ctrl+F5). | **TRECUT** | Pagina «Despre noi» creată și publicată: /despre-noi răspunde și apare în sitemap.xml. |
| 12 ★ | În «Despre noi» apasă «Retrage din publicare» și confirmă. | **TRECUT** | E2E content «retragerea: 404 imediat, pagina pleacă din sitemap și din subsol, iar…» |
| 13 ★ | Într-o altă fereastră privată creează un cont nou de client la /inregistrare, apoi… | **TRECUT** | E2E content «fără drept de conținut (Manager), ecranele sunt refuzate; din «Conținut» are…» E2E admin «clientul fără roluri nu intră în admin» |

## FAZA 16B — ȘABLOANE DE PAGINĂ, PREVIZUALIZAREA CIORNEI, BLOCURI SALVATE ȘI PRODUSE ALESE MANUAL

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 | «Conținut» → «Pagini» → «Pagină nouă»: titlu „Catalogul nostru”, adresă… | **TRECUT** | E2E content «o pagină nouă din șablonul «Catalog» pornește cu blocurile lui» |
| 2 ★ | Deschide http://localhost:3000 într-o fereastră privată. În editorul «Pagina de start»… | **TRECUT** | E2E content ««Aplică un șablon» pe pagina de start: publicul nu se schimbă până la «Publică»» |
| 3 | Apasă «Publică». | **TRECUT** | E2E content ««Aplică un șablon» pe pagina de start: publicul nu se schimbă până la «Publică»» |
| 4 | În editorul «Catalogul nostru» apasă «Previzualizează ciorna». | **TRECUT** | E2E content ««Previzualizează ciorna»: doar cu sesiune și drept, neindexată, fără cache,…» |
| 5 ★ | Copiază adresa acelei file într-o fereastră privată nouă. | **TRECUT** | E2E content ««Previzualizează ciorna»: doar cu sesiune și drept, neindexată, fără cache,…» |
| 6 | În editor schimbă «Titlu» (sus, în «Setările paginii») fără să salvezi. | **TRECUT** | E2E content ««Previzualizează ciorna»: doar cu sesiune și drept, neindexată, fără cache,…» |
| 7 | «Salvează ciorna», apoi «Previzualizează ciorna». | **TRECUT** | E2E content ««Previzualizează ciorna»: doar cu sesiune și drept, neindexată, fără cache,…» |
| 8 | Adaugă un bloc «Text liber», scrie „Livrăm în toată țara.”, apasă «Salvează ca bloc… | **TRECUT** | E2E content «blocuri salvate: card restrâns și duplicat, salvare, inserare ca o copie,…» |
| 9 ★ | Încarcă o fotografie nouă în «Media». Pe o pagină adaugă «Text cu imagine», alege… | **TRECUT** | E2E content «un fișier dintr-un bloc salvat nu se poate șterge din Media; după ștergerea…» |
| 10 | Pe «Despre noi» adaugă blocul «Produse», «Sursa produselor» → «Alese manual», caută un… | **TRECUT** | E2E content «produse alese manual: apar în ordinea aleasă, iar un produs retras dispare din…» |
| 11 ★ | Trece unul dintre ele în ciornă din «Catalog» → «Produse», apoi reîncarcă pagina publică. | **TRECUT** | E2E content «produse alese manual: apar în ordinea aleasă, iar un produs retras dispare din…» |
| 12 | Îngustează fereastra cât un telefon și deschide «Blocuri salvate», «Pagină nouă» și… | **TRECUT** | La 390 px: «Blocuri salvate», «Pagină nouă» și editorul unei pagini, fără derulare laterală; pe cardul blocului salvat ștergerea stă în dreapta-sus (captură privită). |
| 13 ★ | Într-o fereastră privată, conectat cu un cont de client obișnuit, deschide… | **TRECUT** | E2E content ««Previzualizează ciorna»: doar cu sesiune și drept, neindexată, fără cache,…» E2E users-roles «un client obișnuit nu ajunge la utilizatori și roluri» |

## FAZA 16C — BLOG, FAQ, BANNERE, COLECȚII ȘI CONTACT

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | «Conținut» → «Bannere» → «Banner nou»: nume „Anunț de probă”, loc «Bara de anunț», text… | **TRECUT** | E2E content16c «un banner de campanie programat nu se vede; activ se vede; expirat dispare» |
| 2 ★ | Cu blogul pornit (npm.cmd run dev:flag -- blog on): «Conținut» → «Blog» → «Articol nou»,… | **TRECUT** | E2E content16c «un articol programat nu se vede, publicat apare în blog și în sitemap; cu…» |
| 3 ★ | npm.cmd run dev:flag -- blog off, apoi reîncarcă /blog și adresa articolului. | **TRECUT** | E2E content16c «un articol programat nu se vede, publicat apare în blog și în sitemap; cu…» |
| 4 ★ | În fereastra privată deschide /contact, completează numele, emailul și mesajul, bifează… | **TRECUT** | E2E content16c «mesajul unui vizitator ajunge în căsuță; robotul și trimiterea prea rapidă nu» |
| 5 ★ | Robotul: în fereastra privată, pe /contact, deschide consola browserului (F12) și… | **TRECUT** | E2E content16c «mesajul unui vizitator ajunge în căsuță; robotul și trimiterea prea rapidă nu» test contact «capcana completată» |
| 6 | «Catalog» → «Colecții» → «Colecție nouă», atașează 3 produse, schimbă ordinea cu… | **TRECUT** | E2E content16c «o colecție nouă cu trei produse ordonate le arată în ordinea aleasă» |
| 7 | «Bannere» → «Banner nou» pe «Deasupra paginii de start», cu o imagine din «Media» și un… | **TRECUT** | test banner-media-usage «un fișier dintr-un banner activ sau oprit nu se șterge» |
| 8 | Două bannere active pe același loc, cu priorități 10 și 20. | **TRECUT** | test banner-rules «câștigă prioritatea cea mai mare» |
| 9 | npm.cmd run dev:flag -- faq on. «Conținut» → «Întrebări frecvente»: o categorie… | **TRECUT** | E2E content16c «trei întrebări apar în acordeon; cu funcția oprită pagina dă 404» |
| 10 | Trimite din /contact un mesaj cu trei adrese web în text. | **TRECUT** | test contact «prea multe linkuri» |
| 11 | Deschide un mesaj, «Marchează rezolvat», apoi «Mută la spam». Trimite două mesaje de pe… | **TRECUT** | test contact «acestui email» test contact «stările: rezolvatul» |
| 12 | «Setări» → «Firmă»: completează telefonul, adresa și «Programul de contact», pune… | **TRECUT** | E2E content16c «programul și durata păstrării din «Setări» → «Firmă» ajung pe pagina de contact» |
| 13 | Dacă ai destinatari interni și SMTP configurate («Setări» → «Email», în dezvoltare… | **TRECUT** | test contact «pune în coadă un email intern» |
| 14 | Îngustează fereastra cât un telefon și deschide «Bannere», «Blog», «Întrebări… | **TRECUT** | La 390 px: Bannere, Blog, Întrebări frecvente (după pornirea funcției), Mesaje, /blog, /intrebari-frecvente, /contact: fără derulare laterală. |
| 15 | «Catalog» → «Produse» → un produs → «Variante» → «Editează varianta …»: la «Greutate… | **TRECUT** | În aplicația de probă: 1500 rămâne după redeschidere; «1500,5» dă eroare la câmp și nu se salvează; câmpul gol se salvează fără greutate. |

## FAZA 16D — PAGINI LEGALE CU VERSIUNI, CONSIMȚĂMÂNT ȘI COOKIE-URI

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | «Conținut» → «Pagini legale» → «Termeni și condiții» → «Generează ciornă». | **TRECUT** | E2E legal «administratorul generează ciorna Termenilor, dar nu o poate marca revizuită…» E2E legal «proprietarul: fără revizuire nu se publică, cu loc necompletat se refuză, apoi…» |
| 2 ★ | Fă la fel pentru «Politica de confidențialitate». Apoi, într-o fereastră privată,… | **TRECUT** | E2E legal «comanda după publicare salvează versiunile; un acord schimbat între timp e…» |
| 3 ★ | Într-o fereastră privată pune alt produs în coș și mergi până la ultimul pas al… | **TRECUT** | E2E legal «comanda după publicare salvează versiunile; un acord schimbat între timp e…» |
| 4 ★ | Într-o fereastră privată îngustă cât un telefon (sau pe telefon) deschide pagina de start. | **TRECUT** | E2E consent «bannerul e compact: trei butoane pe un rând, de cel puțin 44 px, «Refuz» cât…» E2E storefront-layout ««Refuz» și «Acceptă tot» au exact același stil și aceeași înălțime (refuzul e…» |
| 5 ★ | Într-o fereastră privată, conectat cu un cont de client obișnuit, deschide… | **TRECUT** | E2E legal «editorul de conținut nu ajunge la paginile legale și nici la previzualizarea lor» E2E users-roles «un client obișnuit nu ajunge la utilizatori și roluri» |
| 6 | Cu varianta cu build de producție: pune un produs în coș, mergi până la ultimul pas,… | **TRECUT** | E2E checkout «prețul s-a schimbat între timp: comanda NU se plasează, cu mesaj, și nimic nu…» E2E checkout-refusals «preț schimbat între verificare și «Plasează comanda»: mesajul spune ce s-a…» Pe build de producție. |
| 7 | «Pagini legale» → «Politica de cookie-uri»: generează, scrie un text scurt, revizuiește,… | **TRECUT** | E2E legal «cookie-uri și retur, publicate din admin: subsol, banner, sitemap; formularul…» |
| 8 | «Politica de retur»: generează; în text înlocuiește locurile «[de completat: …]» sau… | **TRECUT** | E2E legal «cookie-uri și retur, publicate din admin: subsol, banner, sitemap; formularul…» |
| 9 | Într-o ciornă lasă un loc «[de completat: …]», revizuiește și încearcă să publici. | **TRECUT** | E2E legal «proprietarul: fără revizuire nu se publică, cu loc necompletat se refuză, apoi…» test legal-concurrency «salvarea șterge revizuirea» |
| 10 | Pe o ciornă apasă «Previzualizează», apoi copiază adresa filei noi într-o fereastră… | **TRECUT** | E2E legal «editorul de conținut nu ajunge la paginile legale și nici la previzualizarea lor» |
| 11 | Deschide /anpc-sal-sol înainte să publici pagina, apoi /sitemap.xml. | **TRECUT** | E2E legal «cookie-uri și retur, publicate din admin: subsol, banner, sitemap; formularul…» |
| 12 | După publicarea politicii de confidențialitate: deschide /contact și un produs epuizat. | **TRECUT** | După publicarea politicii de confidențialitate: legătura apare sub bifa de la contact și la «Anunță-mă când revine». |
| 13 | «Setări» → «Firmă»: schimbă telefonul și salvează; deschide «Pagini legale» → o pagină… | **TRECUT** | test legal-generator «spune ce date s-au schimbat de la generare» |
| 14 | Deschide pe rând «Pagini legale», o pagină cu ciornă și dialogul de publicare pe o… | **TRECUT** | La 390 px, temă deschisă și închisă (capturi privite): «Pagini legale», ciorna și dialogul de publicare fără derulare laterală, butoane de 44 px. |

## MINI-FAZA UTILIZATORI-ROLURI — UTILIZATORI ȘI ROLURI ÎN ADMINISTRARE

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | «Setări» → «Utilizatori» → «Invită»: emailul depozit-proba@exemplu.test, rolul… | **TRECUT** | E2E users-roles «Owner invită un email, destinatarul își face contul și vede doar ce permite…» |
| 2 ★ | Deschide a doua oară același link din email. | **TRECUT** | E2E users-roles «Owner invită un email, destinatarul își face contul și vede doar ce permite…» |
| 3 ★ | Invită admin-proba@exemplu.test cu rolul «Admin», creează-i contul și conectează-te cu… | **TRECUT** | În aplicația de probă: Admin invitat și conectat: pe rândurile proprietarilor și pe al lui nu e niciun buton; «Owner» lipsește la «Schimbă rolurile» și la «Invită». |
| 4 ★ | Lasă contul de Depozit conectat într-o fereastră privată. În fereastra proprietarului:… | **TRECUT** | E2E users-roles «accesul retras taie sesiunea deschisă în altă fereastră» |
| 5 ★ | Invită manager-proba@exemplu.test cu rolul «Manager», creează contul, conectează-te →… | **TRECUT** | E2E media «Manager: încarcă și editează, dar nu are «Șterge» și nu poate șterge nici…» |
| 6 | Ca proprietar: «Setări» → «Roluri» → «Rol nou»: nume «Sezonier», bifează «Vede… | **TRECUT** | E2E users-roles «un Admin își face un rol propriu doar cu permisiunile care se pot da» |
| 7 | «Invită» un email și apoi, în «Invitații în așteptare», «Retrimite». | **TRECUT** | test invitation-service «retrimiterea anulează tokenul vechi» test invitation-service «folosit, revocat, expirat» |
| 8 | «Invită» cu emailul unui client care are deja cont. | **TRECUT** | test invitation-service «un email care are deja cont» |
| 9 | «Comenzi» → «Șabloane email» → «Invitație în administrare». | **TRECUT** | «Invitație în administrare» are previzualizare, fără câmpuri de text, cu explicația că textul e fix. |
| 10 | Pe telefon (sau o fereastră îngustă) deschide «Utilizatori» și «Roluri». | **TRECUT** | «Utilizatori» și «Roluri» la 390 px (capturi privite): fără derulare laterală, butoane de 44 px. |

## FAZA 17A — CUPOANE DE REDUCERE

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Administrare → «Marketing» → «Reduceri» → «Cupon nou»: nume «Probă 10%», cod PROBA10,… | **TRECUT** | E2E discounts «admin: cupon de 10% cu valoare minimă, creat din interfață» E2E discounts «coș și comandă cu ramburs: reducerea apare, iar comanda din admin are codul și…» |
| 2 ★ | Continuă comanda cu ramburs până la capăt. | **TRECUT** | E2E discounts «coș și comandă cu ramburs: reducerea apare, iar comanda din admin are codul și…» |
| 3 ★ | Creează un cupon cu «Folosiri în total» 1 și unul cu «Valabil până la» o dată de ieri.… | **TRECUT** | E2E discounts «limită de o folosire: a doua e refuzată, iar codul inexistent și cel expirat…» |
| 4 ★ | Creează un cupon cu o singură folosire și plasează o comandă cu el prin «Transfer… | **TRECUT** | E2E discounts «anularea unei comenzi neplătite eliberează codul pentru alt client» |
| 5 ★ | Ca un client cu cont, comandă 2 bucăți dintr-un produs, cu cuponul PROBA10, prin… | **TRECUT** | E2E discounts «retur parțial: se rambursează ce s-a plătit pentru bucata returnată» |
| 6 | «Cupon nou» cu «Tipul reducerii» «Transport gratuit». La comandă, cu un produs obișnuit… | **TRECUT** | E2E discounts «transport gratuit: acoperă un produs standard, nu și transportul paletizat» |
| 7 | La un cupon bifează «Nu se aplică grupurilor care au deja preț redus sau de partener» și… | **TRECUT** | E2E discounts «partener: un cupon care nu se cumulează cu prețul de grup îl refuză, cu motiv» |
| 8 | «Reduceri» → «Generează coduri»: nume «Lot de probă», prefix PROBA, «Număr de coduri» 5,… | **TRECUT** | În aplicația de probă: lot «PROBA» de 5 coduri, CSV deschis în Excel 16 (5 coloane, «Valabil până la» corect). |
| 9 | Cu facturarea de probă pornită, emite factura unei comenzi cu cupon. | **TRECUT** | test return-coupon «are pe fiecare produs rândul de reducere» test coupon «cu cupon și puncte» Factură DEMO. |
| 10 | Intră cu un cont de Depozit. | **TRECUT** | E2E discounts «un cont fără drept pe reduceri nu ajunge la ecrane și nici la fișier» |
| 11 | Pe telefon (sau o fereastră îngustă) deschide coșul cu cupon, finalizarea comenzii și… | **TRECUT** | La 390 px, cu un cupon aplicat: coș, finalizare și «Reduceri» fără derulare laterală (capturi privite). |
| 12 | La un cupon bifează «Doar la prima comandă a clientului». Într-o fereastră privată, pune… | **TRECUT** | test cart-discount «doar prima comandă» |

## FAZA 17B — RECENZII DE PRODUS

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Pregătire. În magazin, cu un cont de client (creează unul și confirmă emailul din… | **TRECUT** | E2E reviews «clientul cu o comandă livrată scrie o recenzie: apare «În așteptare» și NU se…» |
| 2 ★ | În administrare: «Marketing» → «Recenzii» → deschide recenzia (cea din «În așteptare») →… | **TRECUT** | E2E reviews «adminul aprobă: apare pe pagina produsului cu insigna, media și numărul, iar…» |
| 3 ★ | Cu un al doilea client (care a cumpărat sau nu), scrie o recenzie de 1 stea, corectă,… | **TRECUT** | E2E reviews «un client fără cumpărare scrie o recenzie de 1 stea cu text periculos: după…» |
| 4 ★ | Cu un client care NU a cumpărat produsul, scrie o recenzie și aprob-o. | **TRECUT** | E2E reviews «un client fără cumpărare scrie o recenzie de 1 stea cu text periculos: după…» |
| 5 ★ | Oprește funcția: într-o fereastră PowerShell, npm.cmd run dev:flag -- reviews off (din… | **TRECUT** | E2E reviews «cu flag-ul «reviews» oprit dispare tot: pagina produsului, cardurile, contul,…» |
| 6 | La o recenzie publicată, în administrare, scrie un «Răspuns public» și apasă «Răspunde». | **TRECUT** | E2E reviews «adminul răspunde public: răspunsul apare sub recenzie, etichetat cu numele…» |
| 7 | Ca autorul unei recenzii publicate, deschide «Recenziile mele» → «Editează», schimbă… | **TRECUT** | E2E reviews «aceeași persoană editează: recenzia dispare din vitrină până la o nouă aprobare» |
| 8 | Scrie o recenzie cu textul <script>alert(1)</script> și aprob-o. | **TRECUT** | E2E reviews «un client fără cumpărare scrie o recenzie de 1 stea cu text periculos: după…» |
| 9 | Cerere de recenzie pe email: «Marketing» → «Recenzii» → «Setări recenzii», «Trimite… | **TRECUT** | test review-requests «întârziere 0 = chiar în ziua livrării» test review-requests «UN email în outbox» |
| 10 | Din emailul de mai sus apasă «Nu mai primi cereri de recenzie». | **TRECUT** | E2E reviews «dezabonarea din link funcționează, în pagină de confirmare, și cu flag oprit» |
| 11 | Intră cu un cont de Depozit. | **TRECUT** | E2E reviews «contul de Depozit nu vede «Recenzii» în meniu, iar adresa dă «Acces interzis»» E2E reviews «adresa veche /admin/recenzii redirecționează permanent la noua adresă» |
| 12 | În cont, «Date personale» → descarcă datele: | **TRECUT** | test review-privacy «secțiunea doar când există recenzii» test account-delete-reviews «nu atinge recenziile lui» |
| 13 | Pe telefon (sau o fereastră îngustă) deschide pagina produsului cu recenzii, formularul,… | **TRECUT** | La 390 px: pagina produsului cu recenzii, formularul, «Recenziile mele», lista și detaliul din administrare, fără derulare laterală; stele de 44×44, butoane de 44–48 px (capturi privite). |

## FAZA 17C — NEWSLETTER CU DUBLU OPT-IN ȘI COȘ ABANDONAT

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Pregătire. În magazin, la subsol (jos de tot, pe prima pagină), caută zona «Newsletter».… | **TRECUT** | E2E newsletter «subsol: înscrierea dă răspunsul generic, abonatul e «În așteptare» în admin și…» |
| 2 ★ | Din emailul de confirmare apasă butonul «Confirmă abonarea» (el deschide o pagină cu un… | **TRECUT** | E2E newsletter «deschiderea linkului de confirmare NU confirmă; confirmarea se face la…» |
| 3 ★ | Cu codul din email: adaugă un produs în coș, la «Ai un cupon?» scrie codul și apasă… | **TRECUT** | E2E newsletter «codul de bun venit reduce prima comandă; a doua folosire e refuzată» |
| 4 ★ | Din emailul «Bine ai venit!» apasă «Dezabonează-te». | **TRECUT** | E2E newsletter «dezabonare din email: deschiderea linkului arată butonul, apăsarea…» |
| 5 ★ | Coș abandonat. Pornește funcțiile (vezi «Pornire»). În administrare: «Marketing» → «Coș… | **TRECUT** | E2E abandoned-cart «clientul cu acord și coș lăsat primește pasul 1; ceilalți nu primesc nimic» E2E abandoned-cart «admin: «Coș abandonat» arată cifrele (doar numere) și setările; drepturile se…» E2E abandoned-cart «dezabonarea din mementou oprește marketingul și retrage acordul din cont» |
| 6 | Cu un cont cu rol de Depozit: | **TRECUT** | E2E newsletter «drepturi: un cont fără marketing.read nu vede «Abonați» în meniu și adresa dă…» E2E abandoned-cart «admin: «Coș abandonat» arată cifrele (doar numere) și setările; drepturile se…» |
| 7 | La comandă (pasul «Plată»), | **TRECUT** | E2E newsletter «checkout: bifa «oferte și noutăți» există, e NEPREBIFATĂ și poartă textul…» test checkout-optin «cu email de confirmare (dublu opt-in)» |
| 8 | În «Abonați»: «Descarcă lista (CSV): toți», apoi deschide fișierul cu dublu-click în… | **TRECUT** | CSV-ul abonaților deschis în Excel 16: Email, Stare, Sursă, Acord dat la, Confirmat la, Dezabonat la, separate și cu diacritice corecte. |
| 9 | În «Abonați», la un abonat: «Dezabonează» (cu confirmare) | **TRECUT** | test marketing-admin «dezabonează (idempotent)» test marketing-admin «șterge definitiv» test marketing-admin «căutare după adresă» |
| 10 | Oprește funcția: npm.cmd run dev:flag -- newsletter off. | **TRECUT** | E2E newsletter «cu flag-ul oprit dispare tot ce ține de înscriere, dar linkul de dezabonare…» E2E abandoned-cart «cu flag-ul oprit, ecranul dispare din meniu și adresa dă 404» |
| 11 | În cont, «Date personale»: debifează «Vreau să primesc pe email oferte, noutăți…». | **TRECUT** | E2E abandoned-cart «bifa din cont: textul acordului e cel salvat; bifat apoi debifat, abonatul…» test marketing-privacy «starea abonării» |
| 12 | În «Marketing» → «Abonați» → «Setări newsletter»: schimbă reducerea de bun venit (de… | **TRECUT** | În aplicația de probă: cu 1500 emailul de bun venit arată 15%; cu cuponul de bun venit debifat nu mai vine niciun cupon. |
| 13 | Pe pagina de dezabonare de la cererile de recenzie (din emailul unei cereri de recenzie,… | **TRECUT** | Pagina de dezabonare de la cererile de recenzie arată explicația despre oferte și mementouri, cu legătura «Date personale» (deschisă în aplicația de probă). |

## FAZA 17D — SEO ȘI MARKETING: FEED GOOGLE MERCHANT, GA4, DATE STRUCTURATE ȘI AUDIT SEO

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Feed-ul. Deschide în browser http://localhost:3000/feed/google.xml. | **TRECUT** | E2E seo-feed-analytics «feed: XML valid, un rând pe produs cu SKU, EAN și preț, fără cookie-uri; fără…» E2E seo-feed-analytics «feed: prețul din feed e prețul de pe pagina produsului» |
| 2 ★ | Preț absurd. În administrare, la un produs din feed, pune prețul la o sumă uriașă (de… | **TRECUT** | E2E seo-feed-analytics «un produs cu preț peste plafon iese din feed și apare în «Excluse», cu alertă» |
| 3 ★ | Nimic înainte de acord. În «Marketing» → «Analytics» scrie ID-ul de probă G-TESTABC123… | **TRECUT** | E2E seo-feed-analytics «GA4: înainte de acord nu există script, cookie sau cerere către Google» E2E seo-feed-analytics «GA4: după «Acceptă tot» pornește scriptul, cu semnalele Consent Mode înainte;…» |
| 4 ★ | Recenzii în datele structurate. Alege un produs care are cel puțin o recenzie aprobată… | **TRECUT** | E2E seo-feed-analytics «pagina produsului cu o recenzie aprobată are AggregateRating, Review și…» |
| 5 ★ | Audit SEO. Creează un produs nou (sau alege unul) și lasă gol câmpul «Descriere SEO». În… | **TRECUT** | E2E seo-feed-analytics ««Audit SEO» listează un produs creat în test fără descriere SEO, doar citire» |
| 6 | Feed oprit. Oprește funcția: npm.cmd run dev:flag -- merchantFeed off. | **TRECUT** | E2E seo-feed-analytics «cu flag-ul oprit, feed-ul și ecranul dau 404» |
| 7 | Categorii Google. «Feed Merchant» → «Categorii Google»: la o categorie scrie 632 (sau o… | **TRECUT** | E2E seo-feed-analytics «corespondența categoriei cu categoria Google ajunge în feed» |
| 8 | Setări feed. «Feed Merchant» → «Setări feed»: schimbă plafonul (în lei) și «Feed-ul se… | **TRECUT** | În aplicația de probă: «Setările au fost salvate.»; cu plafonul 100 lei feed-ul rămâne gol după «Regenerează acum», cu 50.000 revine produsul. Produsele digitale: test feed-reader «digital: exclus implicit». |
| 9 | O singură comandă = un purchase. Cu ID-ul de probă pus și cookie-urile acceptate,… | **TRECUT** | E2E seo-feed-analytics «o comandă plasată trimite UN purchase, cu numărul comenzii, fără date…» |
| 10 | Nimic în administrare. Cu cookie-urile acceptate, deschide orice pagină din… | **TRECUT** | E2E seo-feed-analytics «GA4: în administrare nu se încarcă nimic, nici cu acordul dat» |
| 11 | ID invalid. În «Analytics» scrie UA-12345-1 și apasă «Salvează». | **TRECUT** | E2E seo-feed-analytics «admin: ID-ul de măsurare se validează cu mesaj propriu și se salvează» |
| 12 | Politica de cookie-uri. În «Conținut» → «Pagini legale» → «Politica de cookie-uri» apasă… | **TRECUT** | Ciorna generată în aplicația de probă (captură privită): _ga și _ga_* la «Statistici și marketing», 730 de zile; la «strict necesare» doar cookie-urile magazinului. |
| 13 | Sitemap și robots. http://localhost:3000/sitemap.xml: | **TRECUT** | În aplicația de probă: sitemap cu cele 14 produse active (nu cele 12 ciorne), fără priority; robots.txt cu cele trei Disallow și fără /feed. |
| 14 | Permisiuni. Cu un cont cu rol de Depozit: | **TRECUT** | E2E seo-feed-analytics «un cont fără marketing.read nu vede «Feed Merchant», «Analytics» și «Audit…» |
| 15 | Link rupt în audit. Adaugă în «Conținut» → «Meniuri» un element către un produs, apoi… | **TRECUT** | test seo-audit «ținta ascunsă» |
| 16 | Fără cod de bare. «Feed Merchant» → «Stare»: | **TRECUT** | E2E seo-feed-analytics «fără EAN produsul rămâne în feed cu identifier_exists=no, iar «Avertizări» îl…» |

## MINI-FAZA CI-MEMORIE — BUILD-UL DIN CI NU MAI RĂMÂNE FĂRĂ MEMORIE

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Toate verificările sunt verzi. Deschide tabul «Pull requests», apoi cererea… | **TRECUT** | Citit cu `gh pr checks 56`: toate verificările verzi. |
| 2 ★ | Limita nouă se vede în jurnal. La verificarea e2e-isolated din cerere apasă «Details»,… | **TRECUT** | Citit din jurnalul CI al ultimei rulări de pe `main` (e2e-isolated): «Limita efectivă a heap-ului Node (MB): 8384». |
| 3 ★ | După îmbinare. Deschide tabul «Actions»: cea mai nouă rulare de pe main | **TRECUT** | Ultima rulare de pe `main` (`fb27de61`) e verde. |

## MINI-FAZA CURIERI — REFUZUL CURIERULUI SE RECUNOAȘTE DUPĂ COD, NU DUPĂ CLASĂ

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Toate verificările sunt verzi. Pe GitHub, în depozitul magazinului: tabul «Pull… | **TRECUT** | Citit cu `gh pr checks 57`: toate verificările verzi. |
| 2 ★ | Produs obișnuit, preț neschimbat. Deschide http://localhost:3000, pune în coș un produs… | **TRECUT** | E2E checkout «de la coș la confirmare, cu totaluri corecte, comandă confirmată, stoc…» |
| 3 ★ | Produs paletizat. În administrare: «Catalog» → «Produse» → un produs de probă → câmpul… | **TRECUT** | E2E shipping «un produs `pallet`: doar transport paletizat, 350 lei, cu ramburs doar cu cardul» |
| 4 ★ | Ecranul curierilor. «Setări» → «Curieri»: | **DEPĂȘIT** | Sameday direct nu mai există; rămâne wootPRO, cu mesajul «încă netestat cu un cont real»: E2E shipping «wootPRO e singurul curier real, «încă netestat cu un cont real»; LIVE e…» |
| 5 | Produs supradimensionat. Ca la pasul 3, cu «Supradimensionat»: | **TRECUT** | test easybox «un singur produs oversized blochează easybox» E2E shipping «un produs `pallet`: doar transport paletizat, 350 lei, cu ramburs doar cu cardul» |
| 6 | Ridicare personală. La pasul de livrare alege «Ridicare personală»: | **TRECUT** | E2E checkout-pickup «adresa magazinului apare în toate locurile; adresa clientului nu e prezentată…» |

## FAZA 18A — SECURITATE: ANTETE, ECRANUL «SECURITATE», PERMISIUNE SEPARATĂ

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Totul arată și merge ca înainte. Cu consola deschisă (F12), mergi prin magazin: pagina… | **TRECUT** | În aplicația de probă, 22 de pagini (vitrină, coș, finalizare, cont, administrare) în ambele teme: niciun mesaj de «Content Security Policy» în consolă. |
| 2 ★ | Comanda cu plata DEMO se termină. În «Setări» → «Plăți cu card», furnizorul «DEMO» e… | **TRECUT** | E2E security-headers «plata cu cardul prin DEMO se termină, fără încălcări» |
| 3 ★ | Ecranul «Securitate» (ca Owner). «Setări» → «Securitate». | **TRECUT** | E2E security-settings «Owner: intrarea din meniu, salvarea cu jurnal și avertismentul despre proxy» |
| 4 ★ | Un Admin nu intră. Cu un cont cu rolul «Admin» (dacă nu ai unul: «Setări» →… | **TRECUT** | E2E security-settings «Admin, fără permisiunea nouă: nu vede intrarea și nu deschide ecranul» |
| 5 ★ | Avertismentul despre proxy. Pe PC-ul tău valoarea «Proxy-uri de încredere» e 0 | **TRECUT** | E2E security-settings «Owner: intrarea din meniu, salvarea cu jurnal și avertismentul despre proxy» |
| 6 | Paginile sensibile se încarcă din nou. Pe pagina de start, F12 → «Network» (Rețea),… | **TRECUT** | E2E security-headers «de la acasă prin produs, coș, finalizare și autentificare: fiecare pagină…» |
| 7 | Pagina de eroare veche. Deschide… | **TRECUT** | E2E security-headers «antetele de pe răspunsuri reale, pe fiecare fel de pagină și pe rute care nu…» |
| 8 | Permisiunea se poate da. «Setări» → «Roluri» → «Rol nou»: la zona setărilor, «Modifică… | **TRECUT** | E2E security-settings «Owner o poate da unui rol personalizat din ecranul Roluri» |
| 9 | Video și imagini. Dacă ai un produs digital cu lecție de probă,… | **TRECUT** | E2E security-headers «videoul găzduit local: previzualizarea gratuită se încarcă în pagina de…» E2E security-headers-s3 «imaginile din bucket se încarcă sub politica de conținut, fără încălcări» |
| 10 ★ | Finalizarea cu internet lent (după reparația din 2026-12-14). Pe build de producție, cu… | **TRECUT** | E2E forms-activation «finalizarea comenzii: nimic din ce se scrie nu se pierde» E2E forms-activation «coșul: recomandările de pe pagină și coșul desenat în browser» |

## FAZA 18B — PACHETUL DE PRODUCȚIE (DOCKER, PROXY, SCRIPTURI)

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Pornești stiva. docker compose -p ecom-prod-probe -f docker/docker-compose.prod.yml -f… | **TRECUT** | Stiva de producție construită din ramură: toate serviciile «healthy», migrate «Exited 0», vitrina «Magazin online» se deschide. |
| 2 ★ | Creezi contul Owner. docker compose -p ecom-prod-probe -f docker/docker-compose.prod.yml… | **TRECUT** | Contul Owner creat cu admin-create (comanda actuală din imagine, /app/dist/cli), apoi conectare în «Panou de control». |
| 3 ★ | Pregătești magazinul de probă, în admin. «Setări» → «Datele firmei»: denumirea, CUI,… | **TRECUT** | Datele firmei, emailul SMTP (mailpit), plata DEMO și produsul activ în stoc: fiecare ecran a confirmat salvarea. |
| 4 ★ | Imaginea încărcată se vede. «Media» → «Alege fișiere» → o poză oarecare. La produs, fila… | **TRECUT** | Poza încărcată în «Media» și pusă pe produs se vede în vitrină (servită de magazin, de pe volum). |
| 5 ★ | Comanda cu plata DEMO se termină, iar emailul pleacă prin coadă. În vitrină: produsul →… | **TRECUT** | Comandă cu plata DEMO reușită; în Mailpit «Comanda 000001 a fost înregistrată» și «Am primit plata». |
| 6 | Redis păstrează blocările. docker compose -p ecom-prod-probe -f… | **TRECUT** | După repornirea Redis, «Panou de control» se reîncarcă fără autentificare nouă. |
| 7 | Consola fără erori de politică. Cu F12 → «Console» deschis, parcurgi vitrina, coșul,… | **TRECUT** | 24 de pagini (vitrină, coș, finalizare, administrare), ambele teme: niciun mesaj de Content Security Policy. |
| 8 | Curățenie. docker compose -p ecom-prod-probe -f docker/docker-compose.prod.yml -f… | **TRECUT** | down -v pe stiva de probă: containerele și volumele ei dispar; ecom-dev a rămas pornit. |
| 1b ★ | Instalarea cu install.sh, pe o instalare nouă. & "C:\Program Files\Git\bin\bash.exe"… | **TRECUT** | install.sh pe o instalare nouă (8443, certificat intern): toate serviciile «healthy», nicio parolă sau cheie în ieșire (doar codul de instalare, voit), «Proxy-uri de încredere» 1. |
| 2b ★ | Copie de siguranță, apoi restaurare pe o instalare nouă: produsul, poza și comanda… | **TRECUT** | backup.sh, down -v, instalare nouă, restore.sh: produsul, poza și comanda au revenit; conectare cu Owner-ul de dinainte. |
| 3b ★ | În imagini nu există fișiere de test. docker run --rm --entrypoint sh… | **TRECUT** | Căutarea de fișiere de test în imaginile app și worker nu găsește nimic. |
| 4b | Un jeton de invitație nu apare în jurnalul de acces. În browser deschizi… | **TRECUT** | /admin/invitatie/JETON-DE-PROBA-123 spune că invitația nu poate fi folosită; în jurnalul Caddy adresa apare «/admin/invitatie/…», fără jeton. |
| 5b ★ | CI verde pe cererea de îmbinare. Pe GitHub, la PR-ul fazei faza-18b, | **TRECUT** | Verificat pe GitHub: toate verificările PR #62 (faza-18b) sunt «pass». |
| 6b | Domeniu greșit refuzat. & "C:\Program Files\Git\bin\bash.exe" scripts/install.sh… | **TRECUT** | Rulat: install.sh --check-only cu https:// refuză și spune să scrii doar domeniul; fără el arată APP_URL=https://magazin.exemplu.ro. |
| 7b | Profilul fără Caddy. & "C:\Program Files\Git\bin\bash.exe" scripts/install.sh… | **TRECUT** | Rulat: --write-env-only --no-caddy într-un folder de probă: COMPOSE_PROFILES gol, secrete generate, nimic pornit. Instalarea pe un Coolify real rămâne nedovedită. |
| 8b | Simularea pentru permisiuni. docker compose -p ecom-prod-probe -f… | **TRECUT** | rbac-revoke support orders.refund: «SIMULARE … Nu am modificat nimic». |
| 9 | Curățenie. docker compose -p ecom-prod-probe -f docker/docker-compose.prod.yml -f… | **TRECUT** | Stiva de probă oprită cu down -v și imaginile ei șterse; containerele de dezvoltare au rămas pornite. |

## FAZA 18C — ASISTENTUL DE INSTALARE /INSTALL

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Fără cod nu se deschide. | **TRECUT** | E2E install «cod greșit: refuzat, fără sesiune; pagina are politica strictă și codul nu…» |
| 2 ★ | Reluarea. «Continuă» → la pasul «Magazin» reîncarci pagina (F5): | **TRECUT** | E2E install «parcurgere completă cu pașii opționali, reluare după reîncărcare, apoi 404» |
| 3 ★ | Parcurgerea completă. Magazin (scrii o denumire) → Firmă (denumire, CUI, email, adresă)… | **TRECUT** | E2E install «parcurgere completă cu pașii opționali, reluare după reîncărcare, apoi 404» |
| 4 ★ | După finalizare asistentul nu mai există. http://localhost:3100/install | **TRECUT** | E2E install «parcurgere completă cu pașii opționali, reluare după reîncărcare, apoi 404» |
| 5 ★ | Datele demo. | **TRECUT** | E2E install «parcurgere completă cu pașii opționali, reluare după reîncărcare, apoi 404» |
| 6 | Email de test. La o probă nouă (vezi curățenia), la pasul «Email»: server localhost,… | **TRECUT** | E2E install «parcurgere completă cu pașii opționali, reluare după reîncărcare, apoi 404» |
| 7 | Ecran îngust și consolă. F12 → bara de dispozitive (390 px): | **TRECUT** | E2E install «fără pașii opționali, pe ecran îngust: email sărit, fără siglă, fără conținut…» Testul cade dacă apare vreo încălcare Content Security Policy. |
| 8 | install.sh generează codul. New-Item -ItemType Directory -Force… | **TRECUT** | Rulat: scripts/install.sh --write-env-only într-un folder de probă: fișierul are INSTALL_CODE, iar codul apare o singură dată, pe ultimul rând al ieșirii. |

## FAZA 18D — CHECKLIST DE PRIMI PAȘI, AUDIT DE NEUTRALITATE ȘI VERIFICAREA CSV

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Cardul apare și pașii au stare scrisă. În «Panou de control», deasupra «Alerte de stoc», | **TRECUT** | E2E onboarding «Owner: cardul cu pașii, starea scrisă și legături spre ecranele existente» |
| 2 | Legăturile duc la ecranele existente. Apasă pe rând «Datele firmei», «Logo-ul… | **TRECUT** | E2E onboarding «Owner: cardul cu pașii, starea scrisă și legături spre ecranele existente» |
| 3 | Starea se schimbă singură, din datele reale. La «Datele firmei» pune un CUI cu spații… | **TRECUT** | test onboarding «se potrivește cu validarea ecranului «Datele firmei»» |
| 4 | Email. «Setări» → «Email»: serverul SMTP al probei (localhost, portul 1025, adresa… | **TRECUT** | test onboarding «testul se vede din jurnal» |
| 5 | Paginile legale: ciorna nu contează. Cât «Termeni și condiții» și «Politica de… | **TRECUT** | test onboarding «doar o versiune PUBLICATĂ contează» |
| 6 | Doar citire. Deschiderea Panoului | **TRECUT** | În aplicația de probă: Panoul reîncărcat de 5 ori; numărul rândurilor din jurnalul de audit, setările și integrările rămân identice. |
| 7 ★ | Memento-ul APP_KEY. La pasul «Păstrează APP_KEY într-un manager de parole» apasă «Am… | **TRECUT** | E2E onboarding «memento-ul APP_KEY: «Am salvat-o» îl face făcut, o singură dată, cu audit» |
| 8 ★ | Un Admin (nu Owner) vede mai puțin. Într-o altă fereastră privată, conectat ca un cont… | **TRECUT** | E2E onboarding «Admin (fără Owner): vede doar pașii ecranelor lui, fără memento și fără…» |
| 9 | Nicio valoare în pagină. În fereastra Admin: clic dreapta → «Vizualizare sursă pagină»… | **TRECUT** | E2E onboarding «nicio valoare din setări în pagină (nici în datele trimise componentelor), și…» |
| 10 | Ecran îngust și teme. F12 → bara de dispozitive (390 px): cardul nu se derulează… | **TRECUT** | E2E onboarding «nicio valoare din setări în pagină (nici în datele trimise componentelor), și…» E2E onboarding «Owner: cardul cu pașii, starea scrisă și legături spre ecranele existente» |
| 11 | Se ascunde singur la final. Pe o instalare proaspătă (npm.cmd run dev:install-probe,… | **TRECUT** | test evaluate «dispare singur când toți pașii obligatorii sunt făcuți» |
| 12 ★ | «Ascunde lista». (Pe instalarea de probă, nu pe ecom, fiindcă nu se poate reafișa din… | **TRECUT** | E2E onboarding «Owner: «Ascunde lista» cere confirmare, apoi cardul dispare pentru toți, cu…» |
| 13 | Separatorul de listă al PC-ului e «;» ((Get-Culture).TextInfo.ListSeparator scrie ;). | **NU SE POATE DE PE PC** | Separatorul de listă al acestui PC este «,», nu «;»; nu schimb setările Windows. |
| 14 | Sonda fără parametri: | **TRECUT** | Rulat: `excel-csv-probe.ps1` în Excel 16 → linia V4 «MERGE (diacritice corecte, 3 coloane)». |
| 15 | Sonda pe șablon și pe export: | **TRECUT** | Sonda rulată pe șablonul CSV și pe exportul de produse descărcate din aplicație: amândouă «OK». |
| 16 ★ | Dublu-click în Excel pe șablon și pe export: | **TRECUT** | Șablonul și exportul deschise în Excel 16 prin sondă (aceeași deschidere ca dublu-clickul): coloane separate, «Adresă», «Preț» corecte. |

## FAZA 19 — ACTUALIZĂRI

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | «Sistem» are un singur ecran, «Actualizări», doar pentru Owner; magazinul, editorul de… | **TRECUT** | E2E updates «Owner vede grupul «Sistem» cu un singur ecran, «Actualizări»; un Admin nu îl…» |
| 2 ★ | Ecranul «Actualizări» arată versiunea, jurnalul de modificări, istoricul și… | **TRECUT** | E2E updates ««Sistem» → «Actualizări»: versiunea, jurnalul, istoricul gol și integritatea…» |
| 3 ★ | Actualizare reușită pe stiva de probă, cu două versiuni reale de imagine, datele… | **TRECUT** | Pe stiva de probă cu imagini reale: 0.1.0 → 0.2.0 «Actualizare reușită»; versiunea 0.2.0, martorul și comanda neschimbate; în «Actualizări» intrarea «Reușită». Pentru asta au fost reparate update.sh și unealta de probă. |
| 4 ★ | Actualizare cu eșec provocat: revenire automată, baza și fișierele intacte, nicio… | **TRECUT** | 0.3.0 cu migrare de probă care pică pe o bază cu date: update.sh revine singur la 0.2.0 și restaurează copia; același martor și aceeași comandă; istoric «Revenit la versiunea veche». |
| 5 ★ | Copia de siguranță are exact trei fișiere și restore.sh o restaurează (aceeași… | **TRECUT** | Arhiva are db.dump, storage.tar, MANIFEST.txt; restaurată cu restore.sh pe o instalare golită readuce produsul, fișierele de pe volum și comanda. |
| 6 | Ecranul «Actualizări» pe telefon și în ambele teme. F12 → bara de dispozitive (390 px): | **TRECUT** | E2E updates «ecranul «Actualizări» încape pe un telefon (390 px), fără derulare laterală» Tema închisă folosește aceiași tokeni. |

## FAZA 20A — PANOU CU INDICATORI, RAPOARTE, EXPORT, RAPOARTE PROGRAMATE ȘI COLETE ÎNTÂRZIATE

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Panoul arată indicatorii reali, cu variație și grafic. Autentificat ca Owner, pe dev… | **TRECUT** | E2E dashboard «Owner: carduri cu variație și legături spre rapoarte, grafic cu descriere text…» |
| 2 ★ | Fără reports.financial nu există sume nicăieri. Din «Setări» → «Utilizatori» invită un… | **TRECUT** | E2E dashboard «Manager: comenzi, plăți, retururi, colete și facturi, dar fără sume și fără…» E2E reports «vede Vânzări cu comenzi și bucăți, fără «Vânzări» în bani, fără «Încasat» și…» |
| 3 ★ | Un colet întârziat apare în raport și în Panou, iar clopoțelul primește notificarea,… | **TRECUT** | test late-shipments «» test scheduled-reports «fără colete întârziate nu pleacă nimic» |
| 4 ★ | CSV-ul se deschide corect în Excel. Pe «Rapoarte» → «Vânzări» apasă «Descarcă CSV pentru… | **TRECUT** | CSV-ul vânzărilor deschis în Excel 16 (coloane separate, diacritice corecte); apostroful la «=» e verificat de test report-export «protecția împotriva formulelor»; în jurnal apare report.export cu filtrele, fără rânduri. |
| 5 ★ | «TVA de raportat» e informativ și coincide cu facturile. «Rapoarte» → «TVA de raportat»,… | **NU SE POATE DE PE PC** | Cere o lună cu facturi reale emise în contul tău Oblio (facturile SIMULATE nu intră în raport). Calculul: test reports «proformele, ciornele și documentele SIMULATE nu intră» |
| 6 | Perioada: presetări, interval liber și erori. Pe «Vânzări»: «Azi», «Ieri», «Ultimele 7… | **TRECUT** | E2E reports «perioada: presetare, interval liber, interval greșit și interval peste 400 de…» |
| 7 | Vânzări și Încasat sunt două cifre diferite; grupările se adună la același total. | **TRECUT** | test reports «după data plății și a rambursării» test report-export «paritate cu ecranul» |
| 8 | Raportul Stoc și valoarea inventarului. «Rapoarte» → «Stoc»: | **TRECUT** | test stock-report «valoarea inventarului: doar cu ambele permisiuni» test stock-report «sub prag» |
| 9 | Retururi, reduceri și clienți: doar agregate. «Retururi» | **TRECUT** | test reports «cupoane pe NUME, voucherele pe tip» test reports «nicio structură de raport nu conține emailul» |
| 10 | Rapoarte programate pe email. Ca Owner: «Rapoarte» → «Rapoarte programate». Pornește… | **TRECUT** | test scheduled-reports «doar conturile cu» test scheduled-reports «nu trimite adrese libere» E2E reports «ecranul de configurare: destinatari din listă, fără adrese libere; Contabilul…» |
| 11 | Contorul «Facturi» din meniu. Când există o factură eșuată (Comenzi → Facturi), | **TRECUT** | E2E dashboard «contorul «Facturi» din meniu apare doar la cine are ecranul și doar când…» |
| 12 | Panoul și rapoartele pe telefon și în ambele teme. F12 → 390 px: | **TRECUT** | La 390 px, în ambele teme: Panoul și rapoartele de vânzări, stoc și retururi, fără derulare laterală (capturi privite). Suma ruptă în mijlocul lui «RON» pe card a fost reparată. |

## FAZA 20B — PERFORMANȚĂ ȘI HARDENING

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Cu un cont de Manager, deschide /admin/clienti/vanzari. | **TRECUT** | E2E customer-sales «Managerul vede numerele, nu și sumele, și i se spune de ce» |
| 2 ★ | Același ecran cu contul proprietarului (sau Contabil). | **TRECUT** | E2E customer-sales «Contabilul vede sumele» |
| 3 | Fereastră îngustă (ca un telefon): pune un produs în coș și deschide /cos. | **TRECUT** | E2E cart «/cos: liniile sosite după hidratare nu mută subsolul vizibil (CLS sub 0,1)» |
| 4 | Tot pe îngust, pe pagina unui produs: firimiturile, numele magazinului și «Setările… | **TRECUT** | E2E accessibility «numele magazinului, firimiturile și «Setările cookie-urilor» au cel puțin 44…» E2E accessibility «legăturile spre comenzi au cel puțin 44 px înălțime» |
| 5 | Panou: | **TRECUT** | E2E low-stock «Owner vede cele trei carduri, cu numere și legături spre vederea «Stoc mic»;…» E2E stock-design «cardurile sunt legături pe fundal pastelat, fără bordură; bara se potrivește…» |
| 6 | «Rapoarte» → «Vânzări», fereastră îngustă: | **TRECUT** | E2E accessibility «raportul: regiunea tabelului se poate derula de la tastatură» |
| 7 | «Setări» → «Aspect»: | **TRECUT** | E2E accessibility «Setări: previzualizarea aspectului nu adaugă un al doilea <main>» E2E appearance-editor «culoarea modificată: previzualizarea o urmează, salvarea ajunge în /theme.css…» |
| 8 | În browser, F12 → «Network» → reîncarcă prima pagină → antetele răspunsului. | **TRECUT** | test response-headers «» Antetul `X-Powered-By` e oprit. |
| 9 | Dublu-click pe local-data\perf-20b\dupa\categorie-2.html. | **TRECUT** | Deschise în browser cele trei rulări «categorie»: 89 / 98 / 100 / 92, ca în docs/PERFORMANTA.md. |
| 10 ★ | Citește deciziile rămase în docs/PERFORMANTA.md («Ce rămâne sub 90») și… | **NU SE POATE DE PE PC** | E o citire cu decizie, a ta: «Ce rămâne sub 90» din docs/PERFORMANTA.md și docs/DEPENDENTE-AUDIT.md. |

## MINI-FAZA ACTUALIZARE-NEXT — NEXT 15.5.28 → 15.5.31

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | În terminal: node apps\web\node_modules\next\dist\bin\next --version. | **TRECUT** | Rulat: `next --version` → «Next.js v15.5.31». |
| 2 ★ | Deschide acasă (/) și o pagină de produs. | **TRECUT** | În aplicația de probă construită cu versiunea actuală: prima pagină și pagina de produs răspund 200, fără imagini stricate și fără erori în consolă. |
| 3 ★ | Pune un produs în coș, deschide /cos și /checkout, completează datele și ajungi până la… | **TRECUT** | În aplicația de probă: adăugare în coș, apoi finalizarea până la pasul de plată: card, ramburs și transfer, total afișat. |
| 4 ★ | Intră în /admin cu contul proprietarului. | **TRECUT** | E2E dashboard «Owner: carduri cu variație și legături spre rapoarte, grafic cu descriere text…» E2E reports ««Rapoarte» duce la Vânzări; grupul din meniu are ecranele permise și se…» |
| 5 | «Setări» → «Aspect»: | **TRECUT** | E2E appearance-editor «culoarea modificată: previzualizarea o urmează, salvarea ajunge în /theme.css…» |
| 6 | F12 → «Network» → reîncarcă acasă → antetele răspunsului documentului. | **TRECUT** | În aplicația de probă: fără antetul x-powered-by, cu Content-Security-Policy; coșul are «private, no-store». |
| 7 ★ | Citește docs/DEPENDENTE-AUDIT.md, secțiunea «Actualizarea next 15.5.31»: cele 11 avize,… | **NU SE POATE DE PE PC** | E o citire a ta: docs/DEPENDENTE-AUDIT.md, «Actualizarea next 15.5.31». |
| 8 | Dublu-click pe local-data\perf-20b\next-31\acasa-1.html (sau produs-1.html, cos-1.html;… | **TRECUT** | Deschise în browser cele 9 rapoarte din next-31: medianele (acasă 98/100/100/92, produs 99/100/100/100, coș 89/100/100/58) sunt cele din docs/PERFORMANTA.md. |

## FAZA 20C — 2FA PENTRU ADMINISTRATORI, JURNALUL DE AUDIT ȘI PANOUL DE COZI

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Ca proprietar: meniul contului (dreapta sus) → «Securitatea contului». Scrie parola →… | **TRECUT** | E2E two-factor «activarea cere parola și un cod corect; codurile de rezervă apar o singură dată» Codul e calculat de test din secret; scanarea QR cu telefonul rămâne la tine. |
| 2 ★ | Deconectează-te și intră din nou. | **TRECUT** | E2E two-factor «conectarea cere codul: fără el nu există sesiune, un cod greșit e refuzat» |
| 3 ★ | Deconectează-te, intră cu parola, alege «Folosește un cod de rezervă» și folosește unul.… | **TRECUT** | E2E two-factor «un cod de rezervă intră o singură dată» |
| 4 | La conectare bifează «Ține minte dispozitivul 30 de zile», apoi deconectează-te și intră… | **TRECUT** | În aplicația de probă: cu «Ține minte dispozitivul», după deconectare nu se mai cere codul; după «Închide toate sesiunile» se cere iar. |
| 5 ★ | «Setări» → «Utilizatori» → «Invită un coleg» cu rolul Manager. Deschide linkul din email… | **TRECUT** | E2E users-roles «Owner invită un email, destinatarul își face contul și vede doar ce permite…» |
| 6 ★ | Ca proprietar: «Setări» → «Securitate» → bifează «Obligatorie pentru toți… | **TRECUT** | E2E two-factor «comutatorul «obligatorie»: administratorul fără 2FA doar o poate configura» |
| 7 ★ | Cu comutatorul încă pornit, într-o altă fereastră privată, intră cu un cont de client al… | **TRECUT** | Clienții magazinului intră doar cu parola cât e obligatorie pentru administratori E2E two-factor «comutatorul «obligatorie»: administratorul fără 2FA doar o poate configura». |
| 8 ★ | Ca proprietar: «Setări» → «Utilizatori» → rândul Managerului («2FA activă») → «Resetează… | **TRECUT** | E2E two-factor «Owner resetează 2FA altui cont: sesiunile se închid, intră doar cu parola» |
| 9 ★ | Recuperarea de pe server: activează din nou 2FA pe contul de Manager, apoi rulează… | **TRECUT** | În aplicația de probă, npm admin:reset-2fa (scriptul) a răspuns «Contul intră acum doar cu parola», iar conectarea nu a mai cerut cod. |
| 10 ★ | Ca proprietar: meniu → «Jurnal de audit». | **TRECUT** | Jurnalul de audit arată auth.two_factor.enabled, backup_code_used și reset; în datele lor nu apare niciun cod de rezervă și niciun secret. |
| 11 ★ | Ca Manager. | **TRECUT** | E2E system-screens «Manager: nici jurnal, nici cozi (meniu și adresă directă)» |
| 12 ★ | Ca proprietar: «Sistem» → «Cozi de lucru». Apoi, într-un al doilea terminal, npm.cmd run… | **TRECUT** | După lucrarea de probă care nu poate reuși, «Reîncarcă» arată media-proba-… la «Imagini din bibliotecă», motiv UNEXPECTED. |
| 13 ★ | La lucrarea de probă apasă «Reîncearcă» → «Reîncearcă acum», apoi «Reîncarcă». | **TRECUT** | E2E system-screens «Owner: panoul arată jobul eșuat fără conținut și îl reia o singură dată» |
| 14 | Fereastră îngustă (ca un telefon) și tema închisă: «Securitatea contului», «Jurnal de… | **TRECUT** | La 390 px, tema închisă: «Contul meu», «Jurnal de audit» și «Cozi de lucru», fără derulare laterală (capturi privite). |

## MINI-FAZA WOOT — WOOTPRO SINGURUL CURIER INTEGRAT

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | «Setări» → «Curieri» (ca proprietar). | **TRECUT** | E2E shipping «wootPRO e singurul curier real, «încă netestat cu un cont real»; LIVE e…» |
| 2 | Checkout cu produs fizic: adresă din București, Sectorul 2, apoi din alt județ. | **TRECUT** | În aplicația de probă (curierul DEMO; wootPRO cere cont real): adresă în București, Sectorul 2, și în Cluj-Napoca: apar variantele de transport, fără erori. |
| 3 ★ | În contul wootPRO: curieri porniți, adresă de ridicare, credit, chei API. Fără facturare… | **NU SE POATE DE PE PC** | Cere contul tău wootPRO (curieri porniți, adresă de ridicare, credit, chei API). |
| 4 ★ | «Setări» → «Curieri»: completezi cele trei câmpuri, activezi, «Mod test», salvezi,… | **NU SE POATE DE PE PC** | Cere cheile contului wootPRO real. |
| 5 ★ | Alegi wootPRO la «Curier», «Salvează alegerea», faci un checkout. | **NU SE POATE DE PE PC** | Cere cheile contului wootPRO real. |
| 6 ★ | Comandă de probă: «Creează AWB», «Etichetă PDF», «Anulează AWB». | **NU SE POATE DE PE PC** | Cere contul wootPRO real (AWB-ul se creează și se anulează acolo). |
| 7 | Urmărești orele și stările (predat curierului, livrat, returnat). | **NU SE POATE DE PE PC** | Cere expedieri reale în contul wootPRO. |
| 8 | Compari costul real al AWB-ului cu prețul din checkout. | **NU SE POATE DE PE PC** | Cere un AWB real, cu costul lui. |

## MINI-FAZA OBLIO — FACTURI, STORNO ȘI STOC PRIN OBLIO

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 | Ca proprietar: «Setări» → «Facturare». | **TRECUT** | În aplicația de probă: cardurile «Oblio» («Încă netestat cu un cont real») și «DEMO»; «SmartBill» nu apare nicăieri în pagină. |
| 2 ★ | La cardul Oblio completează un email și o cheie inventate, salvează, apoi «Treci în LIVE». | **TRECUT** | Cu date inventate salvate, «Treci în LIVE» e refuzat («adaptorul nu a fost încă testat cu un cont real»), rămâne «Mod test», cheia nu se mai afișează. |
| 3 | La cardul DEMO bifează «Furnizor activ», salvează, apoi alege-l la «Furnizor». Plasează… | **TRECUT** | E2E invoicing «panoul «Facturare» al comenzii: în coadă, apoi emis (SIMULAT), cu PDF marcat» |
| 4 ★ | În aceeași comandă stornează factura din panoul «Facturare». | **TRECUT** | E2E invoicing «storno total din panou: dialog de confirmare, apoi stornoul intră în coadă» test storno-total «două cereri consecutive nu creează două documente» |
| 5 | «Stoc» → «Stoc din Oblio» → «Pornește stocul DEMO» → «Sincronizează acum». | **TRECUT** | E2E oblio-stock «stocul DEMO: citire manuală, produs fără stoc, Oblio care nu răspunde, apoi…» |
| 6 ★ | La produsul din lista «Fără stoc din Oblio», uită-te în pagina «Stoc». | **TRECUT** | E2E oblio-stock «stocul DEMO: citire manuală, produs fără stoc, Oblio care nu răspunde, apoi…» |
| 7 ★ | «Imită: Oblio nu răspunde» → «Sincronizează acum». | **TRECUT** | «Imită: Oblio nu răspunde» apoi «Sincronizează acum»: «Citirea … a eșuat… Stocul a rămas cel dinainte»; cantitățile neschimbate, produsul se adaugă în coș. |
| 8 | «Imită: au trecut orele fără citire». | **TRECUT** | test stock-maintenance «o alertă «never», o singură dată» |
| 9 | «Oprește DEMO». | **TRECUT** | E2E oblio-stock «stocul DEMO: citire manuală, produs fără stoc, Oblio care nu răspunde, apoi…» |
| 10 | «Catalog» → «Produse» → «Export» în CSV; deschide fișierul cu dublu-click în Excel. | **TRECUT** | Exportul CSV de produse deschis în Excel 16: coloane separate, diacritice corecte, «Mod conversie Oblio», «Unitate Oblio», «Raport Oblio». |
| 15 ★ | Cu DEMO activ la facturare: plasează o comandă cu cardul DEMO (plata reușită), așteaptă… | **TRECUT** | test storno-total «calea 1» test storno-total «suma rambursată, TVA din brut» |
| 16 ★ | În aceeași comandă stornează factura din panoul «Facturare». | **TRECUT** | test storno-total «apoi restul banilor» |
| 17 ★ | La o altă comandă facturată, rambursează toată suma dintr-o singură dată. | **TRECUT** | test storno-total «rambursare totală după stornarea întregii mărfi» test storno-total «același document» |
| 18 | «Setări» → «Facturare» → «Texte și unități pe factură». | **TRECUT** | «Denumirea rambursării parțiale» și «Denumirea sumei deja rambursate» există; textul schimbat rămâne după salvare (apoi pus la loc). |
| 11 ★ | «Setări» → «Facturare»: pune emailul, cheia API (din contul Oblio → Setări → Date cont),… | **NU SE POATE DE PE PC** | Cere contul tău Oblio (email, cheie API, CIF, serii). |
| 12 ★ | Rulează verificarea rotunjirii, cu proforme, după docs/FACTURARE-VERIFICARE-ROTUNJIRE.md. | **NU SE POATE DE PE PC** | Cere contul tău Oblio de test, pentru proforme. |
| 13 ★ | «Stoc» → «Stoc din Oblio» → citește și bifează gestiunile; rulează npm.cmd run… | **NU SE POATE DE PE PC** | Cere contul tău Oblio cu gestiuni. |
| 14 ★ | Emite o factură reală de probă pentru o comandă mică, verifică în Oblio totalul, TVA-ul,… | **NU SE POATE DE PE PC** | Cere contul Oblio real și SPV (document fiscal). |
| 19 ★ | Pe o factură de probă care a descărcat stocul: rambursează o parte, apoi anulează… | **NU SE POATE DE PE PC** | Cere contul Oblio cu gestiune (se verifică în Oblio că marfa revine). |

## Faza 22 — reparațiile

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| S1 ★ | În magazin, cu un cont de client de probă: «Contul meu», la schimbarea parolei scrie de… | **TRECUT** | În aplicația de probă: după 5 parole actuale greșite, a 6-a (corectă) e refuzată cu «Prea multe încercări… peste 15 minute»; conectarea cu parola bună merge. |
| S2 ★ | Cu două ferestre: într-una ești Proprietar, în alta (privată) un coleg de probă cu rolul… | **TRECUT** | test rights-hold «acces retras după verificarea» E2E users-roles «accesul retras taie sesiunea deschisă în altă fereastră» |
| S3 | La un produs, la «Documente», încarcă un PDF care conține un link (de exemplu un… | **DEPĂȘIT** | Înlocuit de F21.P4: un PDF cu o adresă web se acceptă acum; rămân refuzate formularele și scripturile. |
| S4 | Deconectează-te și intră din nou ca Proprietar, apoi meniu → «Jurnal de audit». | **TRECUT** | Jurnalul de audit are auth.signed_in, auth.password.changed, auth.password.reset și auth.session_password_locked; fără parole în date și fără emailul clientului. |
| S5 | În coș, scrie un cupon care nu există. | **TRECUT** | E2E discounts «limită de o folosire: a doua e refuzată, iar codul inexistent și cel expirat…» |
| V1 | Uită-te la un produs, în coș, la finalizare și în emailul comenzii. | **TRECUT** | Pagina produsului, coșul, finalizarea și emailul de confirmare arată «lei», nu «RON». |
| V2 ★ | La finalizarea comenzii, la «Județ» scrie timis (fără diacritice) și alege «Timiș», apoi… | **TRECUT** | E2E checkout «se caută fără diacritice, se alege din tastatură, iar un text care nu e în…» |
| V3 | Același lucru la «Contul meu», la adresele salvate, și pe telefon sau într-o fereastră… | **TRECUT** | La 390 px, la adresele din cont: listele de județ și localitate se deschid, rândurile au 44 px, fără derulare laterală (captură privită). |
| V4 | Treci prin magazin: conectare, adăugare în coș, finalizare. | **TRECUT** | E2E checkout «de la coș la confirmare, cu totaluri corecte, comandă confirmată, stoc…» E2E cart «sertarul se deschide cu produsul, insigna arată 1, totalul e prețul cu TVA;…» E2E faza2 «Faza 2 cap-coadă: înregistrare → email → login → fără admin → rol Suport →…» |
| L1 | Deschide un produs fără stoc urmărit, la fila «Stoc» alege starea «La comandă» și scrie… | **TRECUT** | Produs fără stoc urmărit pus «La comandă» cu 9 zile: pagina produsului arată «La comandă», «livrare în aproximativ 9 zile». |
| L2 ★ | Pune produsul în coș și mergi la plată. | **TRECUT** | E2E checkout «rambursul e dezactivat cu explicație; transferul merge; comanda păstrează…» |
| G1 ★ | «Setări» → «Curieri», la «Asigurarea coletului»: bifa e goală. De acum, AWB-urile create… | **TRECUT** | E2E shipping «asigurarea coletului: implicit nebifată; bifa se salvează și se păstrează» |
| G2 | La primul AWB real (cu wootPRO), verifică în contul curierului că asigurarea apare sau… | **NU SE POATE DE PE PC** | Cere un AWB real în contul wootPRO. |
| N1 ★ | «Setări» → «Firmă»: debifează «Firmă plătitoare de TVA» și salvează. În magazin, pe… | **TRECUT** | Cu firma neplătitoare: fără «TVA inclus» pe produs, fără «din care TVA» în coș și la sumar; totalul e același (475,50 cu transport). |
| N2 ★ | Plasează o comandă de probă: în email și pe pagina comenzii nu scrie nimic despre TVA. O… | **TRECUT** | Comandă plasată ca neplătitor: nimic despre TVA pe pagina de confirmare și în email; linia are TVA 0, comanda veche păstrează 21%. |
| N3 | «Setări» → «Facturare»: completează «Numele cotei 0% din cont» exact ca în Oblio (de… | **TRECUT** | Câmpul «Numele cotei 0% din cont» există și păstrează «SFDD»; fără el documentele așteaptă test oblio «fără numele cotei 0% nu se trimite nimic». |
| N4 | La un produs, fila «Prețuri»: prețul de achiziție cere «suma plătită» (cu TVA-ul… | **TRECUT** | Fila «Prețuri» cere «suma plătită»; șablonul NIR deschis în Excel 16: 12 coloane separate, «Produs de exemplu», «înlocuiește» corecte. |
| N5 ★ | La final, bifează la loc «Firmă plătitoare de TVA», dacă firma e plătitoare. | **TRECUT** | Bifa pusă la loc: «TVA inclus» și «din care TVA» reapar, totalul e același. |
| O1 | Reducerile sunt oprite implicit: în magazin nu se schimbă nimic. Pornește-le doar după… | **TRECUT** | E2E cart «cu o promoție activă, dar «reducerile» oprite, vitrina și coșul arată ACELAȘI…» |
| O2 | Dacă le pornești: la un produs cu preț redus, sub preț scrie «Cel mai mic preț din… | **TRECUT** | test price-history «cel mai mic preț din cele 30 de zile DINAINTE» test price-history «fără istoric» |
| O3 | Istoricul de preț se scrie singur: la fiecare salvare de preț și zilnic, de procesul de… | **TRECUT** | test price-snapshot «» test price-points «promoție programată care a început între rulări» |
| T1 ★ | «Catalog» → «Stoc»: pe rândul unui produs cu stoc apasă butonul «Tampon» (scutul), scrie… | **TRECUT** | test safety-buffer «scade disponibilul» test stock-overview «tamponul de siguranță scade din vandabil» |
| T2 ★ | În magazin, produsul nu se mai poate cumpăra peste cantitatea rămasă. | **TRECUT** | test safety-buffer «nu se poate vinde din el» test stock-concurrency «tamponul de siguranță nu se vinde» |
| T3 | Deschide din nou, șterge numărul și salvează: disponibilul revine. | **TRECUT** | test safety-buffer «golit, îl dă înapoi» |
| T4 | Citește docs/PROCEDURA-SUPRAVANZARE.md (ce faci dacă ai vândut ceva ce nu mai ai) și… | **NU SE POATE DE PE PC** | E o citire cu părerea ta: docs/PROCEDURA-SUPRAVANZARE.md. |
| P1 ★ | «Setări» → «Securitate», jos la «Poze din linkuri»: scrie pe o linie domeniul de pe care… | **TRECUT** | E2E security-settings «domeniile permise pentru poze se editează aici: cel greșit e numit, cele bune…» |
| P2 ★ | «Catalog» → «Produse» → «Import»: descarcă șablonul XLSX. | **TRECUT** | Șablonul XLSX descărcat: ultimele coloane «Poza principală (link)», «Poza 2 (link)», «Poza 3 (link)», explicate în foaia «Instrucțiuni». |
| P3 ★ | Fă un fișier cu 3 produse noi (SKU, titlu, preț): primul cu două linkuri de poze de pe… | **TRECUT** | test import-images «un link respins nu oprește rândul» test woo-images «verificare fără rețea» |
| P4 ★ | Aplică importul și așteaptă un minut. | **TRECUT** | test woo-images «pozele ajung pe produs în ordinea coloanelor» Descărcare simulată, fără internet. |
| P5 | Descarcă șablonul CSV și deschide-l cu dublu-click în Excel. | **TRECUT** | Șablonul CSV de import deschis în Excel 16: 30 de coloane separate, diacritice corecte («Preț», «Adresă»). |

## FAZA 21 — PACHETUL DE INSTALARE

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| P1 ★ | Deschide folderul local-data\pachet\website-LUMBRA-2027 și dă dublu-clic pe… | **TRECUT** | Verificat pe fișierul din pachet: e marcat «doar citire», are BOM UTF-8 și rânduri CRLF, deci Notepad arată diacriticele și refuză salvarea. |
| P2 | În administrare: «Setări» → «Securitate», partea «Adresa vizitatorului». | **TRECUT** | «Setări» → «Securitate», «Adresa vizitatorului»: bifa «Site-ul e în spatele Cloudflare» există, cu explicație, nebifată. |
| P3 | La «Setări» → «Datele firmei», trece firma ca neplătitoare de TVA, apoi deschide un… | **TRECUT** | Cu firma neplătitoare: niciun «cu TVA» pe editorul de produs, lista de produse, «Coș», «Livrare» și «Paleți»; apoi firma pusă la loc. |
| P4 | La un produs, la «Documente», încarcă un PDF salvat din Word care conține o adresă web. | **TRECUT** | test product-documents «un link obișnuit trece» test product-documents «un link nu deschide ușa» |
| S1 ★ | Urmează instrucțiunile până la asistentul /install. | **NU SE POATE DE PE PC** | Cere serverul și domeniul. Instalarea e probată pe o stivă Docker locală (Faza 18b). |
| S2 ★ | Pe PC, dublu-clic pe pc\descarca-copia.cmd. | **NU SE POATE DE PE PC** | Cere serverul (descarcă de pe el prin SSH). |
| S3 ★ | Pune în magazin un produs de probă cu poză, fă o copie, șterge produsul, apoi dublu-clic… | **NU SE POATE DE PE PC** | Cere serverul. Copia și restaurarea sunt probate pe stiva Docker locală. |
| S4 ★ | A doua zi după instalare, pe server: ls ~/magazin/backups/zilnice. | **NU SE POATE DE PE PC** | Cere serverul (copia de noapte din crontab). |
| S5 | Intră în «Setări» → «Securitate». | **NU SE POATE DE PE PC** | Cere serverul, Cloudflare și un telefon pe date mobile. |
| S6 | Trimite un email de probă din «Setări» → «Email» către o adresă Gmail și verifică în… | **NU SE POATE DE PE PC** | Cere domeniul cu SPF/DKIM/DMARC și un cont Gmail. |
| S7 | La prima versiune nouă, urmează capitolul «Actualizarea magazinului». | **NU SE POATE DE PE PC** | Cere serverul și o versiune nouă. Actualizarea e probată pe stiva Docker locală (Faza 19). |
| S8 | Repornește serverul (sudo reboot) și așteaptă câteva minute. | **NU SE POATE DE PE PC** | Cere serverul. |

## Mini-faza ghid-instalare (din docs/VERIFICARI.md)

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| S1 ★ | Citește capitolele 0–3 din instrucțiuni înainte să cumperi serverul. | **NU SE POATE DE PE PC** | E citirea ta, înainte să cumperi serverul. |
| S2 ★ | La capitolul 6, dacă ai primit serverul cu parolă: scriptul cere cheia publică; după el,… | **NU SE POATE DE PE PC** | Cere serverul real (cheie SSH). |
| S3 ★ | La capitolul 9, după «Gata», copiază `APP_KEY` și codul de instalare în managerul de… | **NU SE POATE DE PE PC** | E pasul tău: păstrezi APP_KEY și codul de instalare în alt loc. |
| S4 ★ | Deschide `https://www.domeniul-tău/produse?x=1`. | **NU SE POATE DE PE PC** | Cere domeniul și certificatul real. |
| S5 | La finalul asistentului apasă butonul de autentificare și intră cu contul creat. | **TRECUT** | E2E install «parcurgere completă cu pașii opționali, reluare după reîncărcare, apoi 404» |
| S6 ★ | «Setări» → «Email (SMTP)»: bifează «Trimite emailuri prin acest server», salvează,… | **NU SE POATE DE PE PC** | Cere serverul de email real. |
| S7 ★ | A doua zi, «Panou»: cardul «Copia de siguranță zilnică» spune «La zi». Pe calculator,… | **NU SE POATE DE PE PC** | Cere serverul (copia de noapte) și calculatorul tău. |
| S8 | Repornește serverul ca «root» (`ssh root@IP`, apoi `reboot`; «magazin» nu are drept). | **NU SE POATE DE PE PC** | Cere serverul (acces root). |

## Mini-faza alerta-copie (din docs/VERIFICARI.md)

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| P1 | Deschide administrarea, pagina «Panou». | **TRECUT** | test backup-card «fără nicio programare anunțată nu se arată nimic» |
| S1 ★ | După instalare, deschide «Panou». | **NU SE POATE DE PE PC** | Cere serverul (programarea din crontab și copia de noapte). |
| S2 ★ | Strică intenționat o copie (nu atinge copiile existente): `bash scripts/backup-daily.sh… | **TRECUT** | Pe stiva de probă: copia programată spre /proc/proba eșuează; cardul «Eșuată» primul în «Panou», clopoțelul și un singur email după trecerea lucrătorului. |
| S3 ★ | Fă apoi o copie bună: `bash scripts/backup-daily.sh --scheduled`. | **TRECUT** | Copia bună se termină cu «ARHIVA=…»; cardul devine «La zi» și notificarea din clopoțel dispare, fără email nou. |
| S4 | `bash scripts/schedule-backups.sh --remove`. | **TRECUT** | Cu un crontab fals (Windows nu are cron): --remove duce cardul la «Oprită», reprogramarea la «La zi»; linia străină rămâne. Crontab-ul real se probează pe server. |
| S5 | Fă un cont la un serviciu de monitorizare din afară și dă-i adresa… | **NU SE POATE DE PE PC** | Cere domeniul public și un cont la un serviciu de monitorizare. |
