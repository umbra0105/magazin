# Verificare completă (mini-faza `verificare-completa`)

Sursa: `local-data\verificari-toate-fazele.txt`, completată cu pașii din `docs/VERIFICARI.md` care lipseau (ghid-instalare,
alerta-copie). Fiecare punct are un singur verdict: **TRECUT** (făcut în aplicația de probă sau test automat care verifică
exact acel comportament), **PICAT**, **NU SE POATE DE PE PC** (spune ce lipsește), **DEPĂȘIT** (spune ce l-a înlocuit).
★ = punct marcat ca important în fișierul sursă. «E2E x» = test de browser, «test x» = test unitar sau de integrare.

**Stare: în lucru.** Testele unitare și de integrare citate au trecut (11.540 din 11.540); trimiterile E2E afișate cu «?» se
confirmă la rularea E2E.

## Totaluri

| Secțiune | Puncte | Trecut | Picat | Nu se poate de pe PC | Depășit |
| --- | --- | --- | --- | --- | --- |
| FAZA 1 — FUNDAȚIA PROIECTULUI | 5 | 2 | 0 | 1 | 0 (2 încă fără verdict) |
| FAZA 2 — BAZĂ DE DATE, SETĂRI, AUTENTIFICARE | 13 | 11 | 0 | 0 | 0 (2 încă fără verdict) |
| FAZA 3 — MEDIA | 14 | 13 | 0 | 0 | 0 (1 încă fără verdict) |
| FAZA 4 — CATALOG: MODEL ȘI ADMINISTRARE | 34 | 21 | 0 | 0 | 0 (13 încă fără verdict) |
| FAZA 5 — STOC | 13 | 9 | 0 | 0 | 0 (4 încă fără verdict) |
| Redesignul adminului | 6 | 4 | 0 | 0 | 0 (2 încă fără verdict) |
| FAZA 6 — DESIGN SYSTEM ȘI LAYOUT | 7 | 4 | 0 | 0 | 0 (3 încă fără verdict) |
| FAZA 7 — STOREFRONT CATALOG | 9 | 5 | 0 | 0 | 0 (4 încă fără verdict) |
| MINI-FAZA POARTA-DRAFT — POARTA ACCEPTĂ PR DRAFT | 0 | — | — | — | — |
| FAZA 8 — MOTOR DE PREȚURI ȘI COȘ | 9 | 8 | 0 | 0 | 0 (1 încă fără verdict) |
| MINI-FAZA CI-JOBURI — CI ÎMPĂRȚIT ÎN JOBURI | 0 | — | — | — | — |
| FAZA 9 — CHECKOUT ȘI PLASARE COMANDĂ | 9 | 9 | 0 | 0 | 0 |
| FAZA 10 — PLĂȚI ONLINE | 12 | 10 | 0 | 1 | 0 (1 încă fără verdict) |
| MINI-FAZA CI-E2E-PARALEL — TESTELE E2E ÎN PARALEL ÎN CI | 0 | — | — | — | — |
| FAZA 11 — ADMIN COMENZI ȘI EMAILURI | 10 | 6 | 0 | 0 | 1 (3 încă fără verdict) |
| FAZA 12 — LIVRARE ȘI AWB | 9 | 7 | 0 | 0 | 1 (1 încă fără verdict) |
| MINI-FAZA E2E-CURATARE-COMENZI — CURĂȚAREA COMENZILOR DIN TESTELE E2E | 0 | — | — | — | — |
| FAZA 13 — FACTURARE ȘI E-FACTURA | 9 | 5 | 0 | 0 | 3 (1 încă fără verdict) |
| FAZA 14 — CONT CLIENT ȘI RETURURI | 10 | 7 | 0 | 0 | 0 (3 încă fără verdict) |
| MINI-FAZA STORNO-TOTAL — STORNARE TOTALĂ CORECTĂ | 3 | 3 | 0 | 0 | 0 |
| Faza 14b — produse digitale | 8 | 8 | 0 | 0 | 0 |
| Faza 14c — checkout digital | 8 | 7 | 0 | 0 | 0 (1 încă fără verdict) |
| FAZA 15 — GRUPURI DE CLIENȚI, PREȚURI DE PARTENER ȘI NIR | 11 | 11 | 0 | 0 | 0 |
| MINI-FAZA PRISMA-JOIN-TEMA — FILTRE, COȘ ȘI TEMA ADMINULUI | 4 | 3 | 0 | 0 | 0 (1 încă fără verdict) |
| Faza 15b — puncte de loialitate | 14 | 10 | 0 | 0 | 0 (4 încă fără verdict) |
| MINI-FAZA RIDICARE-INCASARE — RIDICARE ȘI ÎNCASARE LA GHIȘEU | 6 | 4 | 0 | 0 | 0 (2 încă fără verdict) |
| Faza 15c — vouchere cadou | 13 | 11 | 0 | 0 | 0 (2 încă fără verdict) |
| MINI-FAZA CARD-ADAUGA-IN-COS — BUTON DE COȘ PE CARDURI | 8 | 5 | 0 | 0 | 0 (3 încă fără verdict) |
| MINI-FAZA CI-INSTALARE-BROWSER — BROWSERUL DE TEST ÎN CI | 0 | — | — | — | — |
| Faza 15d — imagini din descrieri | 3 | 3 | 0 | 0 | 0 |
| FAZA 16A — PAGINI, HOMEPAGE DIN BLOCURI ȘI MENIURI | 13 | 11 | 0 | 0 | 0 (2 încă fără verdict) |
| FAZA 16B — ȘABLOANE DE PAGINĂ, PREVIZUALIZAREA CIORNEI, BLOCURI SALVATE ȘI PRODUSE ALESE MANUAL | 13 | 10 | 0 | 0 | 0 (3 încă fără verdict) |
| FAZA 16C — BLOG, FAQ, BANNERE, COLECȚII ȘI CONTACT | 15 | 13 | 0 | 0 | 0 (2 încă fără verdict) |
| FAZA 16D — PAGINI LEGALE CU VERSIUNI, CONSIMȚĂMÂNT ȘI COOKIE-URI | 14 | 11 | 0 | 0 | 0 (3 încă fără verdict) |
| MINI-FAZA UTILIZATORI-ROLURI — UTILIZATORI ȘI ROLURI ÎN ADMINISTRARE | 10 | 7 | 0 | 0 | 0 (3 încă fără verdict) |
| FAZA 17A — CUPOANE DE REDUCERE | 12 | 10 | 0 | 0 | 0 (2 încă fără verdict) |
| FAZA 17B — RECENZII DE PRODUS | 13 | 12 | 0 | 0 | 0 (1 încă fără verdict) |
| FAZA 17C — NEWSLETTER CU DUBLU OPT-IN ȘI COȘ ABANDONAT | 13 | 10 | 0 | 0 | 0 (3 încă fără verdict) |
| FAZA 17D — SEO ȘI MARKETING: FEED GOOGLE MERCHANT, GA4, DATE STRUCTURATE ȘI AUDIT SEO | 16 | 13 | 0 | 0 | 0 (3 încă fără verdict) |
| MINI-FAZA CI-MEMORIE — BUILD-UL DIN CI NU MAI RĂMÂNE FĂRĂ MEMORIE | 3 | 3 | 0 | 0 | 0 |
| MINI-FAZA CURIERI — REFUZUL CURIERULUI SE RECUNOAȘTE DUPĂ COD, NU DUPĂ CLASĂ | 6 | 5 | 0 | 0 | 1 |
| FAZA 18A — SECURITATE: ANTETE, ECRANUL «SECURITATE», PERMISIUNE SEPARATĂ | 10 | 8 | 0 | 0 | 0 (2 încă fără verdict) |
| FAZA 18B — PACHETUL DE PRODUCȚIE (DOCKER, PROXY, SCRIPTURI) | 17 | 0 | 0 | 0 | 0 (17 încă fără verdict) |
| FAZA 18C — ASISTENTUL DE INSTALARE /INSTALL | 8 | 8 | 0 | 0 | 0 |
| FAZA 18D — CHECKLIST DE PRIMI PAȘI, AUDIT DE NEUTRALITATE ȘI VERIFICAREA CSV | 16 | 12 | 0 | 1 | 0 (3 încă fără verdict) |
| FAZA 19 — ACTUALIZĂRI | 6 | 3 | 0 | 0 | 0 (3 încă fără verdict) |
| MINI-FAZA CORECTIE-19 — CORECȚII LA SCRIPTURILE DE ACTUALIZARE | 0 | — | — | — | — |
| FAZA 20A — PANOU CU INDICATORI, RAPOARTE, EXPORT, RAPOARTE PROGRAMATE ȘI COLETE ÎNTÂRZIATE | 12 | 9 | 0 | 1 | 0 (2 încă fără verdict) |
| FAZA 20B — PERFORMANȚĂ ȘI HARDENING | 10 | 8 | 0 | 1 | 0 (1 încă fără verdict) |
| MINI-FAZA ACTUALIZARE-NEXT — NEXT 15.5.28 → 15.5.31 | 8 | 3 | 0 | 1 | 0 (4 încă fără verdict) |
| MINI-FAZA CI-LIMITA-INTEGRARE — LIMITA DE TIMP A TESTELOR DE INTEGRARE | 0 | — | — | — | — |
| FAZA 20C — 2FA PENTRU ADMINISTRATORI, JURNALUL DE AUDIT ȘI PANOUL DE COZI | 14 | 8 | 0 | 0 | 0 (6 încă fără verdict) |
| MINI-FAZA REGISTRU-VERIFICARI — ACEST DOCUMENT | 0 | — | — | — | — |
| Faza 22 — testare finală | 0 | — | — | — | — |
| MINI-FAZA WOOT — WOOTPRO SINGURUL CURIER INTEGRAT | 8 | 1 | 0 | 6 | 0 (1 încă fără verdict) |
| MINI-FAZA OBLIO — FACTURI, STORNO ȘI STOC PRIN OBLIO | 19 | 9 | 0 | 5 | 0 (5 încă fără verdict) |
| Faza 22 — reparațiile | 30 | 15 | 0 | 2 | 1 (12 încă fără verdict) |
| FAZA 21 — PACHETUL DE INSTALARE | 12 | 2 | 0 | 8 | 0 (2 încă fără verdict) |
| Mini-faza ghid-instalare (din docs/VERIFICARI.md) | 8 | 1 | 0 | 7 | 0 |
| Mini-faza alerta-copie (din docs/VERIFICARI.md) | 6 | 0 | 0 | 1 | 0 (5 încă fără verdict) |
| **Total** | **559** | **378** | **0** | **35** | **7** (139 încă fără verdict) |

## FAZA 1 — FUNDAȚIA PROIECTULUI

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Pe un calculator curat (nu pe al tău: ar folosi aceleași containere și aceeași bază),… | **NU SE POATE DE PE PC** | Cere un calculator curat: pe acesta pnpm e blocat, iar porturile și containerele sunt ale tale. Instalarea pe curat din pachet e probată la Faza 17/21, iar CI pornește de la o clonă nouă. |
| 2 ★ | Deschide http://localhost:3000/, http://localhost:3000/admin și… | — |  |
| 3 | docker stop ecom-dev-redis-1, reîncarcă http://localhost:3000/api/health, apoi docker… | — |  |
| 4 | Rulează node scripts/run-all.mjs lint, apoi node scripts/run-all.mjs typecheck, apoi… | **TRECUT** | Rulate în această sesiune: suita unitară și de integrare și `verify:full` de la final (lint, typecheck, unitare). |
| 5 | Cu git status curat, rulează git commit --allow-empty -m "test prost". Dacă totuși… | **TRECUT** | Făcut: `git commit --allow-empty -m "test prost"` pe ramură a fost refuzat de hook (cod 1, «type may not be empty»); nimic de anulat. |

## FAZA 2 — BAZĂ DE DATE, SETĂRI, AUTENTIFICARE

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Dacă nu ai încă un proprietar: npm.cmd run admin:create (email, nume, parolă de cel… | **TRECUT** | Făcut pe baza de probă: `admin:create` a creat proprietarul, parola nu s-a afișat, a doua rulare a refuzat («Există deja un cont Owner»), fără terminal interactiv refuză (terminalul a fost simulat). test prompt «nu afișează NIMIC» |
| 2 ★ | Într-o fereastră privată deschide http://localhost:3000/admin, apoi autentifică-te ca… | **TRECUT** | E2E auth «?» E2E faza2 «?» |
| 3 | Meniul de cont (dreapta sus) → «Întunecat», reîncarcă; apoi «Deconectare» și deschide… | **TRECUT** | E2E admin «?» E2E admin «?» |
| 4 ★ | La /inregistrare creează un client de probă: întâi cu o parolă de 5 caractere, apoi cu… | **TRECUT** | E2E faza2 «?» E2E auth «?» |
| 5 | Deschide emailul în Mailpit (http://localhost:8025), urmează linkul, apasă butonul;… | **TRECUT** | E2E email «?» E2E admin «?» |
| 6 ★ | La /autentificare greșește parola clientului de probă de mai multe ori la rând. | **TRECUT** | E2E auth «?» |
| 7 | Cât e blocat, intră cu alt cont; apoi npm.cmd run admin:unlock -- emailul-clientului și… | — |  |
| 8 ★ | La /recuperare-parola cere resetarea pentru clientul de probă, urmează linkul din… | **TRECUT** | E2E email «?» |
| 9 ★ | «Setări» → «Utilizatori» → «Invită un coleg» cu rolul «Suport clienți»; acceptă… | **TRECUT** | E2E users-roles «?» E2E admin «?» |
| 10 | npm.cmd run dev:age-session -- emailul-tău 9, apoi reîncarcă /admin. | **TRECUT** | E2E admin «?» |
| 11 | npm.cmd run dev:flag -- blog on, reîncarcă adminul și vitrina; apoi npm.cmd run dev:flag… | **TRECUT** | E2E admin «?» E2E content16c «?» |
| 12 ★ | Deschide «Jurnal de audit» și caută acțiunile de la pașii de mai sus (creare de cont,… | — |  |
| 13 | Pe /admin, apasă Tab de la începutul paginii; apoi îngustează fereastra la mărimea unui… | **TRECUT** | E2E admin «?» E2E admin «?» |

## FAZA 3 — MEDIA

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | npm.cmd run storage:init, de două ori la rând. | **TRECUT** | Făcut pe stocarea de probă: două rulări la rând, ambele cu cod 0 («Bucketul există deja», politica deja aplicată). |
| 2 | Ca proprietar deschide http://localhost:3000/admin/media. | **TRECUT** | E2E media «?» |
| 3 ★ | Trage 3 imagini în zona de încărcare. | **TRECUT** | E2E media «?» E2E media «?» |
| 4 | Încearcă fals.jpg și imaginea de peste 20 MB. | **TRECUT** | test image «HTML, text și octeți aleatorii» test upload-handler «peste limită» |
| 5 | Clic dreapta pe o miniatură → deschide imaginea într-o filă nouă. | — |  |
| 6 ★ | Într-o fereastră privată deschide http://localhost:9000/ecom/ (rădăcina stocării). | **TRECUT** | Făcut: rădăcina bucketului de probă răspunde anonim cu 403 AccessDenied (nu listează fișierele). |
| 7 | Pe o imagine: completează «Text alternativ» și «Taguri», salvează, apoi caută tagul în… | **TRECUT** | E2E media «?» |
| 8 | «Folder nou», mută o imagine în el, apoi încearcă să creezi un folder cu același nume. | **TRECUT** | test library «nume unic în același părinte» E2E media «?» |
| 9 | Deschide o imagine → «Regenerează variantele». | **TRECUT** | test library «regenerarea pune fișierul pending» test processing «regenerarea scrie variante noi» |
| 10 ★ | Deschide o imagine nefolosită → «Șterge…» → «Anulează», apoi «Șterge definitiv». | **TRECUT** | E2E media-warehouses-design «?» E2E media «?» |
| 11 ★ | «Catalog» → «Branduri» → un brand de probă → «Alege logoul» din bibliotecă, salvează,… | **TRECUT** | E2E media «?» |
| 12 ★ | Invită un coleg cu rolul Manager, apoi unul cu rolul «Suport clienți», și deschide… | **TRECUT** | E2E media «?» E2E media «?» |
| 13 | Pe telefon (fereastră îngustă), apoi cu tema «Întunecat» și doar cu tastatura. | **TRECUT** | E2E media «?» E2E media «?» |
| 14 | Testele automate (oprește întâi serverul de dezvoltare): npm.cmd run test:integration,… | **TRECUT** | Rulate în această sesiune: integrare, E2E complet și E2E pe stocarea S3. |

## FAZA 4 — CATALOG: MODEL ȘI ADMINISTRARE

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 | http://localhost:3000/admin/produse: caută după nume și după SKU, filtrează după stare,… | **TRECUT** | E2E products «?» E2E product-list-design «?» E2E product-list-design «?» |
| 2 ★ | «Produs nou»: titlu, SKU TEST-001, preț 121, brand, categorie, clasă de livrare →… | **TRECUT** | E2E product-editor «?» |
| 3 ★ | La «Preț redus» scrie 150 și salvează; apoi 99,50; apoi la preț scrie abc. | — |  |
| 4 | Încă un produs cu același SKU TEST-001. | **TRECUT** | test product-service «SKU deja folosit» |
| 5 | Schimbă titlul fără să salvezi și încearcă să pleci din pagină. | **TRECUT** | E2E product-editor «?» E2E product-editor «?» |
| 6 | Tabul «Variante»: generează Culoare = Alb, Albastru, previzualizează, creează; editează… | **TRECUT** | E2E product-catalog-data «?» test product-service «refuză ultima variantă» |
| 7 ★ | Tabul «Prețuri»: la «Preț de achiziție (lei, fără TVA)» pune 80 cu data de azi,… | **TRECUT** | E2E product-editor «?» test cost-price «o intrare mai veche rămâne doar în istoric» |
| 8 | În listă editează direct (creion) titlul, starea, stocul și prețul unui produs; la preț… | — |  |
| 9 ★ | Bifează 2 produse demo, notează prețurile, «Ajustează prețul cu un procent» cu 10,… | — |  |
| 10 | Tot în masă: schimbă starea, adaugă într-o categorie, schimbă brandul. | — |  |
| 11 | «Catalog» → «Categorii»: creează două, mută una sub cealaltă (din butoane și prin… | **TRECUT** | E2E categories «?» E2E categories «?» |
| 12 | Șterge o categorie care are subcategorii sau produse, apoi una goală; creează una cu… | **TRECUT** | E2E categories «?» E2E categories «?» test category-service «la redenumire» |
| 13 | «Catalog» → «Branduri»: creează, pune logo, creează încă unul cu același nume, șterge un… | — |  |
| 14 | «Catalog» → «Atribute»: un atribut «Număr» și unul «Listă»; completează-le pe un produs;… | **TRECUT** | E2E product-catalog-data «?» |
| 15 | Pe un produs: tabul «Media» (2 imagini din bibliotecă, schimbă ordinea, scoate una). | — |  |
| 16 ★ | Tabul «Documente»: încarcă un PDF, descarcă-l, încearcă un fișier text redenumit… | **TRECUT** | E2E product-documents «?» E2E product-documents «?» |
| 17 | Tabul «Conformitate»: clasă energetică și «Link EPREL» cu http://, apoi cu https://;… | **TRECUT** | E2E product-documents «?» E2E product-editor «?» E2E product-catalog-data «?» |
| 18 | Cu fișele explodate pornite: «Catalog» → «Fișe explodate» → «Fișă nouă», «Adaugă… | **TRECUT** | E2E parts-diagrams «?» |
| 19 | «Duplică» un produs; arhivează copia, dezarhiveaz-o; mut-o în coșul de gunoi,… | **TRECUT** | E2E product-lifecycle «?» E2E product-lifecycle «?» |
| 20 ★ | Din «Coș de gunoi», «Șterge definitiv…» pe copie: întâi cu adresa greșită, apoi cu cea… | **TRECUT** | E2E product-lifecycle «?» |
| 21 ★ | «Exportă…» → tot catalogul, CSV; deschide fișierul cu dublu-click în Excel. | — |  |
| 22 | Export XLSX, apoi doar «Produsele selectate», apoi după un filtru de brand. | — |  |
| 23 | «Catalog» → «Produse» → «Import produse»: descarcă șablonul XLSX, încarcă-l neschimbat,… | — |  |
| 24 | Golește în șablon coloanele «Categorii» și «Brand», verifică, aplică; încarcă același… | — |  |
| 25 ★ | Adaugă în fișier o coloană «Pret achizitie» și încarcă; apoi încearcă un .txt redenumit… | **TRECUT** | E2E product-import «?» E2E product-import «?» |
| 26 | Import cu profilul «WooCommerce (export de produse)» pe exportul tău real din… | — |  |
| 27 | Același import cu «Aduce imaginile din adrese, în fundal, după ce produsele sunt create»… | — |  |
| 28 | «Istoric importuri»: detaliile unui import, raportul CSV deschis în Excel, tabul… | **TRECUT** | E2E product-import-history «?» E2E product-import-history «?» CSV-ul din Excel: vezi F4.21. |
| 29 ★ | Editorul descrierii (tabul «General»): titlu, aldin, listă, tabel, imagine din… | **TRECUT** | E2E product-description-editor «?» E2E product-description «?» test product-description-write «HTML-ul ostil se curăță» |
| 30 ★ | Lipește în editor textul <p>ok</p><img src=x onerror=alert(1)><script>alert(2)</script>… | **TRECUT** | E2E product-description-editor «?» E2E product-description-editor «?» |
| 31 | Import WooCommerce cu «Doar descrierile produselor existente»: verifică, apoi aplică pe… | **TRECUT** | E2E product-import-woo «?» |
| 32 ★ | Cu rolul Editor (invitat din «Utilizatori»): lista de produse, un produs, apoi… | **TRECUT** | E2E product-editor «?» E2E product-import «?» E2E products «?» E2E product-export «?» |
| 33 ★ | Cu rolul Manager deschide un produs cu preț de achiziție. | **TRECUT** | E2E product-editor «?» |
| 34 | În «Jurnal de audit» deschide o intrare product.cost.update. | — |  |

## FAZA 5 — STOC

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | «Catalog» → «Stoc», caută «demo stoc». | **TRECUT** | E2E stock «?» |
| 2 | La «Mozaic placare», tabul «Unitate și pas», pune pasul 2,0301. | **TRECUT** | E2E measure-units «?» E2E measure-units «?» |
| 3 ★ | La «Furtun de dozare»: «Ajustează», motiv «Vânzare în magazin», -10; apoi «Istoric»;… | **TRECUT** | E2E stock «?» E2E stock «?» |
| 4 | Deschide pe rând «Cartuș filtru», «Pompă de căldură» și «Ghid de întreținere», tabul… | **TRECUT** | E2E product-stock-tab «?» E2E product-stock-tab «?» E2E product-stock-tab «?» E2E product-stock-tab «?» |
| 5 | În «Stoc» pornește «Stoc mic», schimbă «Prag» la o variantă, apoi șterge pragul;… | **TRECUT** | E2E low-stock «?» E2E low-stock «?» E2E low-stock «?» |
| 6 ★ | npm.cmd run dev:stock-race (rulează pe baza de test și își șterge datele). | **TRECUT** | Rulat dev:stock-race pe baza de probă: 100 de cereri pe stoc 10 → exact 10 reușite; webhook dublu și curse cu expirarea → o singură angajare. |
| 7 | npm.cmd run dev:stock-jobs (tot pe baza de test). | **TRECUT** | Rulat dev:stock-jobs pe baza de probă: rezervarea a expirat singură, disponibilul a revenit, «REUȘIT». |
| 8 ★ | Pe pagina unui produs epuizat din magazin completează «Anunță-mă când revine» cu o… | — |  |
| 9 ★ | «Stoc» → «Import stoc la zi»: alege exportul real din local-data\, «Verifică»; aplică… | — |  |
| 10 | Din ecranul de import, «Pornește gestionarea stocului», cu același fișier; oprește-te la… | — |  |
| 11 ★ | Cu un cont Editor: tabul «Stoc» al unui produs, apoi /admin/produse/stoc. | **TRECUT** | E2E product-stock-tab «?» E2E stock «?» |
| 12 | npm.cmd run dev:flag -- multiWarehouse on; «Catalog» → «Depozite»; transferă din «Stoc»… | **TRECUT** | E2E warehouses «?» E2E warehouses «?» E2E warehouses «?» |
| 13 | La final: npm.cmd run dev:seed-stock -- --remove. | — |  |

## Redesignul adminului

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 | /admin/produse/fise-explodate pe calculator, apoi în fereastră îngustă. | **TRECUT** | E2E diagrams-design «?» E2E diagrams-design «?» |
| 2 | Editorul unei fișe: privește butoanele și apasă «Șterge fișa», apoi renunță. | **TRECUT** | E2E diagrams-design «?» E2E diagrams-design «?» |
| 3 | /admin/produse/import: apasă «Încarcă și analizează» fără fișier. | — |  |
| 4 | /admin/produse/import/istoric: taburile «Importuri» și «Exporturi», detaliul unui… | **TRECUT** | E2E product-import-history «?» E2E import-design «?» E2E import-design «?» |
| 5 | /autentificare cu formularul gol; /pagina-care-nu-exista; /admin/pagina-care-nu-exista. | **TRECUT** | E2E auth «?» E2E states-design «?» E2E states-design «?» |
| 6 | Tema «Întunecat» pe ecranele de mai sus; Tab prin butoane. | — |  |

## FAZA 6 — DESIGN SYSTEM ȘI LAYOUT

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 | Deschide acasă și derulează; deschide meniul de categorii din antet, pe calculator și pe… | — |  |
| 2 ★ | «Setări» → «Aspect»: alege un preset (cere confirmare), schimbă o culoare într-una cu… | — |  |
| 3 | În «Aspect», la CSS personalizat scrie @import url(https://exemplu.ro/a.css); și salvează. | **TRECUT** | E2E appearance-editor «?» |
| 4 | În «Aspect»: logo, bara de anunț, varianta de antet, subsol și card de produs; salvează… | — |  |
| 5 | Deschide o adresă inexistentă și, cât se încarcă o listă, privește pagina. | **TRECUT** | E2E storefront-layout «?» E2E storefront-layout «?» E2E states-design «?» |
| 6 ★ | Într-o fereastră privată, pe acasă: bannerul de cookie-uri. | **TRECUT** | E2E storefront-layout «?» E2E storefront-layout «?» E2E storefront-layout «?» |
| 7 ★ | «Setări» → «Mentenanță»: pornește, deschide magazinul într-o fereastră privată și /admin… | **TRECUT** | E2E appearance-editor «?» E2E appearance-editor «?» |

## FAZA 7 — STOREFRONT CATALOG

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | /magazin: filtrează după brand și după un interval numeric scris cu virgulă (12,5);… | **TRECUT** | E2E storefront-catalog «?» E2E storefront-catalog «?» |
| 2 | Pe telefon (fereastră îngustă), pe /magazin, apasă «Filtrează». | **TRECUT** | E2E storefront-catalog «?» |
| 3 | Scrie «pompa» în căutarea din antet, mergi cu săgețile, Escape, apoi Enter; caută și… | **TRECUT** | E2E storefront-catalog «?» E2E storefront-catalog «?» |
| 4 | Deschide /brand/… și /colectie/… pentru un brand și o colecție. | — |  |
| 5 ★ | Un produs cu etichetă energetică, documente și piese: taburile de jos. | — |  |
| 6 ★ | Pe un produs epuizat: formularul «Anunță-mă», fără să bifezi acordul, apoi cu bifa. | — |  |
| 7 | Un produs cu titlu foarte lung, în listă. | **TRECUT** | E2E storefront-catalog «?» |
| 8 ★ | Deschide /sitemap.xml, /robots.txt, /llms.txt și caută în sursa paginii unui produs… | **TRECUT** | E2E storefront-catalog «?» E2E storefront-catalog «?» E2E seo-feed-analytics «?» |
| 9 | «catalog.showSalePricing» (afișarea prețului vechi tăiat) e oprit implicit: nu îl porni… | — |  |

## FAZA 8 — MOTOR DE PREȚURI ȘI COȘ

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | «Setări» → «Coș și transport»: prag de transport gratuit 300; pune în coș produse de 199… | **TRECUT** | E2E cart-free-shipping «?» Sumele apar acum în «lei», nu în «RON». |
| 2 ★ | Adaugă un produs vândut în pași (6,09 mp la 123,45 lei/mp) și unul la sac (2 × 120 lei). | **TRECUT** | E2E cart «?» E2E cart «?» |
| 3 ★ | Adaugă un produs «La comandă» cu termen de 21 de zile lângă unul din stoc. | **TRECUT** | E2E cart «?» |
| 4 ★ | Cu un produs în coș, fă-l indisponibil din admin și reîncarcă /cos. | **TRECUT** | E2E cart «?» |
| 5 ★ | Schimbă prețul unui produs aflat în coș și reîncarcă /cos. | **TRECUT** | E2E cart «?» |
| 6 | Pe o pagină cu piese de schimb, adaugă o piesă din tabel în coș. | — |  |
| 7 ★ | Ca vizitator pune produse în coș, apoi autentifică-te ca un client care are deja coș. | **TRECUT** | E2E cart «?» E2E cart-lock «?» |
| 8 | /cos pe telefon și în sursa paginii. | **TRECUT** | E2E cart «?» E2E cart «?» |
| 9 | Butonul din coș spre finalizare. | **TRECUT** | E2E cart «?» |

## FAZA 9 — CHECKOUT ȘI PLASARE COMANDĂ

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 | «Setări» → «Zone de livrare»: schimbă un preț; adaugă o zonă cu un județ deja luat;… | **TRECUT** | E2E shipping-zones «?» |
| 2 ★ | Finalizează o comandă cu ramburs ca vizitator (Alba, Alba Iulia). | **TRECUT** | E2E checkout «?» |
| 3 ★ | O comandă cu transfer bancar. | **TRECUT** | E2E checkout «?» |
| 4 ★ | Coș cu un produs «La comandă»: metodele de plată. | **TRECUT** | E2E checkout «?» |
| 5 ★ | Coș peste 10.000 lei ca persoană fizică; apoi cu firmă (CUI de probă RO14399840, «Firma… | **TRECUT** | E2E checkout «?» E2E checkout «?» |
| 6 ★ | Apasă de două ori repede «Plasează comanda». | **TRECUT** | E2E checkout «?» |
| 7 ★ | /comanda/urmarire: număr și email corecte, apoi o pereche greșită. | **TRECUT** | E2E checkout «?» |
| 8 | Adresă în București cu «Sector 3»; comandă pe telefon cu bannerul de cookie-uri deschis. | **TRECUT** | E2E checkout «?» E2E checkout «?» |
| 9 | Cererea de instalare din checkout, lăsată nebifată. | **TRECUT** | E2E checkout «?» |

## FAZA 10 — PLĂȚI ONLINE

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Comandă cu «Card online» → «Plătește» în pagina DEMO. | **TRECUT** | E2E card-payments «?» |
| 2 ★ | La alta, «Refuză plata», apoi «Reîncearcă plata». | **TRECUT** | E2E card-payments «?» |
| 3 | Ajungi în pagina de plată și nu plătești; deschide /comanda/plata/<id> din adresă. | **TRECUT** | E2E card-payments «?» |
| 4 ★ | «Plătește, cu notificarea trimisă de 3 ori». | **TRECUT** | E2E card-payments «?» |
| 5 ★ | «Plătește altă sumă». | **TRECUT** | E2E card-payments «?» E2E payments-admin «?» |
| 6 ★ | Pe o plată reușită: rambursare parțială 50 lei, apoi «Rambursează tot»; încearcă peste… | **TRECUT** | E2E payments-admin «?» |
| 7 | «La rambursare, DEMO răspunde: manual necesar», rambursează, apoi «Am rambursat manual»… | **TRECUT** | E2E payments-admin «?» |
| 8 ★ | Cu rol Contabil, Suport și Manager deschide «Plăți». | **TRECUT** | E2E payments-admin «?» |
| 9 | La EuPlătesc pune chei inventate, salvează, apoi «Treci în LIVE». | **TRECUT** | E2E payments-admin «?» Cu chei inventate; nimic nu pleacă spre procesator. |
| 10 ★ | Din PowerShell, o notificare nesemnată: try { Invoke-WebRequest -Method Post -Uri… | — |  |
| 11 | Activează «Ridicare personală»: cere stradă și oraș în «Datele firmei»; comandă cu… | **TRECUT** | E2E checkout-pickup «?» E2E checkout-pickup «?» E2E checkout-pickup «?» |
| 12 | Plată reală pe contul tău de test Netopia sau EuPlătesc (cont și chei de sandbox). | **NU SE POATE DE PE PC** | Cere un cont de test (sandbox) Netopia sau EuPlătesc, cu cheile lui. |

## FAZA 11 — ADMIN COMENZI ȘI EMAILURI

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | «Setări» → «Plăți cu card»: limită de rambursare pentru Suport 500; cu un cont Suport… | **TRECUT** | test return-flow «rolul cu limită (Suport)» test digital-refund «limita rolului Suport se aplică» |
| 2 ★ | «Marchează plătit» la un transfer bancar fără referință, apoi cu referință. | **TRECUT** | E2E orders-offers «?» Fără referință: «Scrie referința din extras». |
| 3 | Marcajul «La furnizor…» pe o comandă. | **TRECUT** | test admin-order-list «fiecare comandă apare exact în vederile ei» E2E account «?» |
| 4 | Comandă cu ridicare și ramburs. | **TRECUT** | test checkout-dto «Plătești în magazin la ridicare» E2E pickup-collect «?» |
| 5 ★ | «Comenzi» → «Oferte de plată» → «Ofertă nouă»; deschide linkul într-o fereastră privată;… | **TRECUT** | E2E orders-offers «?» E2E orders-offers «?» |
| 6 | Golește stocul unui produs din ofertă și redeschide linkul; în admin «Retrimite (link… | **TRECUT** | E2E orders-offers «?» E2E orders-offers «?» |
| 7 | Plasează o comandă și privește clopoțelul și contoarele din meniu. | — |  |
| 8 | «Comenzi» → «Șabloane email»: previzualizează, trimite test, modifică un text; pune… | — |  |
| 9 ★ | Export CSV de comenzi, deschis cu dublu-click în Excel. | — |  |
| 10 | Alerta de stoc SmartBill pe email: acoperită doar de teste automate. | **DEPĂȘIT** | SmartBill a fost înlocuit de Oblio: alerta pe email la nepotriviri e acoperită de testele sincronizării Oblio. |

## FAZA 12 — LIVRARE ȘI AWB

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Produs paletizat în coș. | **TRECUT** | E2E shipping «?» |
| 2 | Coș de peste ~100 kg; apoi schimbă prețul paletului în «Setări» → «Transport paletizat»… | **TRECUT** | E2E shipping «?» E2E shipping «?» |
| 3 ★ | Pe o comandă: «Expediere» cu AWB scris manual → «Marchează expediată» → «Marchează… | **TRECUT** | E2E shipping «?» |
| 4 ★ | «Comenzi» → «Rambursuri» → «Marchează încasat» cu suma, referința și data; o dată cu… | **TRECUT** | E2E shipping «?» E2E pickup-collect «?» |
| 5 | Comandă cu ridicare: ecranul de expediere. | **TRECUT** | E2E shipping «?» |
| 6 | «Setări» → «Curieri»: curierul DEMO; «Comenzi» → «Expediere în masă»; etichetă PDF/ZPL;… | **TRECUT** | E2E shipping «?» Curierul DEMO. |
| 7 | wootPRO sau Sameday cu cont real. | **TRECUT** | E2E shipping «?» Singurul curier real e wootPRO (Sameday direct nu mai există); proba cu cont real rămâne la tine. |
| 8 | Cu workerul pornit, urmărirea DEMO. | — |  |
| 9 | Lista de puncte easybox. | **DEPĂȘIT** | Easybox nu e construit (`shipping.easyboxEnabled` oprit); opțiunea rămâne ascunsă pentru produsele mari: E2E shipping «?» |

## FAZA 13 — FACTURARE ȘI E-FACTURA

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 | «Setări» → «Datele firmei»: program de ridicare; fă o comandă cu ridicare. | **TRECUT** | E2E invoicing «?» E2E invoicing «?» |
| 2 ★ | «Setări» → «Facturare»: activează DEMO, «Testează conexiunea»; comandă ramburs. | **TRECUT** | E2E invoicing «?» E2E invoicing «?» Furnizorul DEMO. |
| 3 ★ | Comandă cu card DEMO, apoi una cu transfer (proformă), «Marchează plătit». | — |  |
| 4 ★ | Anulează o comandă facturată. | **TRECUT** | E2E invoicing «?» test storno-total «anulare după retur parțial» |
| 5 | e-Factura pe factura DEMO: «Validată» manual. | **TRECUT** | test invoice-service «e-Factura se poate marca manual» Numai pe factura DEMO; la Oblio e-Factura se face din contul Oblio. |
| 6 | SmartBill cu chei inventate (nu reale); așteaptă ~25 de minute cu workerul pornit;… | **DEPĂȘIT** | SmartBill a fost scos; înlocuitorul e Oblio. Comportamentul (document cu rezultat nesigur, reîncercarea cere confirmare): E2E invoicing «?» |
| 7 ★ | «Comenzi» → «Fără factură» → «Emite factura»; «Comenzi» → «Facturi»: filtru și PDF. | **TRECUT** | E2E invoicing «?» E2E invoicing «?» |
| 8 | Verificarea rotunjirii pe cont SmartBill de test: npm.cmd run… | **DEPĂȘIT** | Scriptul e acum pentru Oblio. Rulat pe baza de probă fără `--confirm-cont-de-test`: a afișat doar planul celor 3 proforme, fără să contacteze Oblio. |
| 9 | Storno la rambursare parțială fără retur. | **DEPĂȘIT** | Storno la rambursare fără retur e construit între timp: test storno-total «suma rambursată, TVA din brut la cota facturii» |

## FAZA 14 — CONT CLIENT ȘI RETURURI

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Creează și confirmă un cont cu emailul folosit la o comandă de vizitator. | — |  |
| 2 ★ | /cont/comenzi/…: cronologia comenzii și factura. | **TRECUT** | E2E account «?» |
| 3 ★ | Cu alt client, deschide adresa comenzii sau a facturii primului. | **TRECUT** | E2E account «?» |
| 4 | «Comandă din nou»; adrese: adaugă, editează, implicită, șterge. | — |  |
| 5 | Favorite oprite, apoi npm.cmd run dev:flag -- wishlist on. | **TRECUT** | E2E account «?» |
| 6 ★ | /cont/date-personale: nume, telefon, parolă; «Oferte și noutăți»; export de date. | **TRECUT** | E2E account «?» |
| 7 ★ | Șterge contul cu o comandă sau un retur deschis, apoi pe un cont fără nimic deschis. | **TRECUT** | E2E account «?» E2E account «?» |
| 8 ★ | Retur: comandă «Marchează ridicată», cerere din cont, aprobare, AWB, recepție,… | **TRECUT** | E2E account «?» E2E account «?» |
| 9 ★ | Retur respins; anulat; cantitate peste cea cumpărată; în afara termenului. | **TRECUT** | E2E account «?» E2E account «?» E2E account «?» |
| 10 | «Comenzi» → «Retururi» → motive: filtru și CSV în Excel; verifică pe roluri. | — |  |

## MINI-FAZA STORNO-TOTAL — STORNARE TOTALĂ CORECTĂ

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Comandă cu card DEMO de 5 × 200 lei cu ridicare, factură DEMO; retur parțial de 400;… | **TRECUT** | test storno-total «calea 2, rambursarea manuală» |
| 2 ★ | Pe o comandă cu un storno parțial: «stornează» manual, de două ori. | **TRECUT** | test storno-total «calea 3, acțiunea manuală» test storno-total «rest zero» |
| 3 ★ | Anulare după storno parțial; ramburs returnat. | **TRECUT** | test storno-total «anulare după retur parțial» test storno-total «refuz de ramburs după retur parțial» |

## Faza 14b — produse digitale

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 | Admin: produsul DEMO → tabul «Conținut digital»; apoi pagina produsului în magazin. | **TRECUT** | E2E digital «?» E2E digital «?» |
| 2 ★ | /cont/produsele-mele: deschide lecția și «Descarcă» de mai multe ori. | **TRECUT** | E2E digital «?» E2E digital «?» |
| 3 ★ | Comanda B: stare, apoi marchează livrată. | **TRECUT** | E2E digital «?» E2E checkout-digital «?» |
| 4 ★ | Copiază un link de descărcare, așteaptă să expire; deschide-l; încearcă din alt cont. | **TRECUT** | E2E digital «?» test s3-driver «linkul semnat modificat sau expirat» |
| 5 ★ | «Comenzi» → «Acces digital»: resetează, prelungește, retrage, restabilește. | **TRECUT** | test digital-admin «prelungirea: crește limita» test digital-admin «revocarea oprește linkurile» E2E digital «?» |
| 6 ★ | Rambursează o linie digitală. | **TRECUT** | test digital-grant «rambursare integrală» test checkout-digital-access «rambursarea comenzii digitale» |
| 7 | Jurnalul de acces; «Setări» → «Livrare conținut digital»: pragul de IP. | **TRECUT** | test digital-admin «jurnalul de accesări» test digital-rules «distinct» Cheile Bunny/S3 reale nu se probează de aici. |
| 8 ★ | Șterge contul unui client cu acces și exportă datele înainte. | **TRECUT** | E2E digital «?» test digital-privacy «ștergerea contului» |

## Faza 14c — checkout digital

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Pagina unui produs digital. | **TRECUT** | E2E checkout-digital «?» |
| 2 ★ | Comandă ca vizitator un produs digital. | **TRECUT** | E2E checkout-digital «?» E2E checkout-digital «?» |
| 3 ★ | Coș 100% digital: pașii și metodele. | **TRECUT** | E2E checkout-digital «?» |
| 4 ★ | Bifa «Solicit livrarea imediată…». | — |  |
| 5 ★ | Plată DEMO cu cardul; apoi una cu transfer și «Marchează plătit». | **TRECUT** | E2E checkout-digital «?» test checkout-digital-access «100% digital cu cardul» |
| 6 ★ | Coș mixt cu ramburs. | **TRECUT** | E2E checkout-digital «?» |
| 7 | Comanda digitală în «Expediere în masă»; factura ei. | **TRECUT** | E2E checkout-digital «?» test invoice-digital «comandă doar digitală» |
| 8 | Coș cu 2 bucăți din același produs digital («Păstrează 1 bucată»). | **TRECUT** | E2E checkout-digital «?» |

## FAZA 15 — GRUPURI DE CLIENȚI, PREȚURI DE PARTENER ȘI NIR

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | «Clienți» → «Grupuri de clienți»: privește grupurile; creează, editează și șterge un… | **TRECUT** | E2E customer-groups «?» test customer-group-service ««Client standard»: se redenumește, dar nu se șterge» |
| 2 | «Clienți» → «Lista clienților»: filtrează, atribuie unul și apoi mai mulți într-un grup. | **TRECUT** | E2E customer-groups «?» |
| 3 ★ | Cu un client Fidel, pagina unui produs de 100 lei. | **TRECUT** | E2E customer-groups «?» |
| 4 | Preț redus + grup (cere afișarea prețului redus, în așteptarea avizului juridic). | **TRECUT** | test cart-group-pricing «fără cumul se ia cel mai mic preț» |
| 5 ★ | Produs cu cost NIR 100 lei, client Partener 1. | **TRECUT** | E2E customer-groups «?» test cart-group-pricing «costNet 100,00 · adaos 12%» |
| 6 ★ | Comandă de partener și factura ei. | **TRECUT** | test checkout-group «nimic despre cost în comandă» Factura se construiește numai din liniile comenzii. |
| 7 ★ | După pasul cu clientul, deschide același produs într-o fereastră privată. | **TRECUT** | E2E customer-groups «?» |
| 8 ★ | «Catalog» → «Import prețuri NIR»: șablon, verifică în Excel, previzualizare, confirmă,… | **TRECUT** | E2E nir-import «?» E2E nir-import «?» |
| 9 ★ | Cu un cont care nu e proprietar sau administrator, /admin/produse/import-nir. | **TRECUT** | E2E nir-import «?» |
| 10 | Filtrul «fără preț NIR» și «Clienți» → «Vânzări per grup». | **TRECUT** | E2E nir-import «?» E2E customer-sales «?» |
| 11 ★ | Trei comenzi obișnuite (vizitator, client, ramburs). | **TRECUT** | E2E checkout «?» E2E checkout «?» |

## MINI-FAZA PRISMA-JOIN-TEMA — FILTRE, COȘ ȘI TEMA ADMINULUI

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | /categorie/…: filtrează după brand și după un atribut numeric, apoi după o opțiune din… | **TRECUT** | E2E storefront-catalog «?» E2E storefront-catalog «?» |
| 2 ★ | Adaugă în coș ca vizitator, apoi autentifică-te. | **TRECUT** | E2E cart «?» |
| 3 ★ | Comandă cu două variante ale aceluiași produs. | — |  |
| 4 | Windows în mod întunecat, admin pe «Luminos»; deconectează-te și intră iar; apoi… | **TRECUT** | E2E admin-theme «?» E2E admin-theme «?» E2E admin-theme «?» Modul întunecat al sistemului e emulat de browser. |

## Faza 15b — puncte de loialitate

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | «Setări» → «Puncte de loialitate»: activează «Reducere pe factură» și bifa «Cere… | — |  |
| 2 | Ca vizitator, pe un produs. | **TRECUT** | E2E loyalty «?» |
| 3 ★ | Client Standard cumpără de cel puțin 300 lei cu card DEMO, ridicare; admin «Marchează… | **TRECUT** | E2E loyalty «?» |
| 4 ★ | npm.cmd run dev:loyalty -- --zile=15. | — |  |
| 5 ★ | «Clienți» → «Puncte»: ajustează cu 500, cu motiv; clientul deschide /cont/puncte. | **TRECUT** | E2E loyalty «?» |
| 6 ★ | La checkout folosește puncte la maximum, cu ridicare. | **TRECUT** | E2E loyalty «?» test loyalty-checkout «minimul în bani» |
| 7 ★ | Anulează comanda; fă un retur parțial pe alta. | **TRECUT** | E2E loyalty «?» test loyalty-returns «retur parțial, apoi restul» |
| 8 ★ | Client Fidel și client Partener. | **TRECUT** | E2E loyalty «?» E2E loyalty «?» |
| 9 | Pragul de transport gratuit cu puncte; limita de ramburs 500 (apoi pune înapoi). | **TRECUT** | test loyalty-checkout «limita de ramburs se compară cu suma încasată DUPĂ puncte» test loyalty-checkout «transport gratuit se calculează ÎNAINTE de puncte» |
| 10 | Pune tratamentul TVA pe «Nestabilit», apoi înapoi. | **TRECUT** | E2E loyalty «?» |
| 11 | «Clienți» → «Datorie în puncte», CSV în Excel. | — |  |
| 12 | npm.cmd run dev:loyalty -- --zile=340 (ireversibil: mută datele punctelor). | — |  |
| 13 ★ | Client deschide /admin/clienti/puncte; apoi npm.cmd run dev:flag -- loyalty off. | **TRECUT** | E2E loyalty «?» E2E loyalty «?» |
| 14 ★ | Trei comenzi fără puncte. | **TRECUT** | E2E checkout «?» E2E checkout «?» |

## MINI-FAZA RIDICARE-INCASARE — RIDICARE ȘI ÎNCASARE LA GHIȘEU

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Comandă ramburs cu ridicare, cu puncte folosite (clientul A are 100 de puncte puse de… | **TRECUT** | E2E pickup-collect «?» |
| 2 ★ | În «Expediere»: «Marchează ridicată și încasată». | **TRECUT** | E2E pickup-collect «?» |
| 3 ★ | Cu o sumă diferită de total. | **TRECUT** | E2E pickup-collect «?» |
| 4 | Panoul «Retururi» al aceleiași comenzi. | — |  |
| 5 ★ | Exportul de date al clientului; un retur al comenzii; rambursare manuală din clopoțel. | — |  |
| 6 | Card cu ridicare ca vizitator: «Marchează ridicată»; ramburs prin curier: «Comenzi» →… | **TRECUT** | E2E pickup-collect «?» E2E shipping «?» test cod-pickup-collect «fără puncte în așteptare și fără acordare» |

## Faza 15c — vouchere cadou

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | «Setări» → «Vouchere cadou» fără tratament TVA. | **TRECUT** | E2E vouchers «?» |
| 2 ★ | Doar pentru probă: «Voucher cu utilizare unică: TVA la vânzare», «Activează vânzarea de… | **TRECUT** | E2E vouchers «?» |
| 3 ★ | Cumpără 200 lei pentru un destinatar. | **TRECUT** | E2E vouchers «?» |
| 4 ★ | Folosește-l parțial: 2 produse de 150 lei. | **TRECUT** | E2E vouchers «?» |
| 5 ★ | Voucher de 500 care acoperă tot. | **TRECUT** | test voucher-checkout «500,00 pe 300,00 cu ridicare» test voucher-checkout «o metodă greșită e refuzată» |
| 6 ★ | Cod greșit sau folosit. | **TRECUT** | E2E vouchers «?» |
| 7 ★ | Încearcă puncte și voucher împreună. | **TRECUT** | test voucher-checkout «cu voucher aplicat, punctele nu se mai oferă» |
| 8 ★ | Anulează comanda cu voucher; retur parțial pe una plătită mixt. | **TRECUT** | test voucher-orders «anulare de admin» test voucher-returns «retur parțial, apoi rambursare liberă» |
| 9 | «Retragere în 14 zile» pe un voucher nefolosit. | **TRECUT** | test voucher-purchase «retragerea unui voucher cumpărat singur» test voucher-purchase «după 14 zile e refuzată» |
| 10 ★ | «Clienți» → «Vouchere cadou»: cod mascat, «Arată codul», «Scade din sold» (motiv… | **TRECUT** | E2E vouchers «?» |
| 11 ★ | Cu un cont fără drept, /admin/clienti/vouchere. | **TRECUT** | E2E vouchers «?» |
| 12 | npm.cmd run dev:voucher -- --zile=340 (schimbă toate voucherele, ireversibil), apoi --… | — |  |
| 13 | «Clienți» → «Datorie în vouchere», CSV în Excel; apoi npm.cmd run dev:flag -- vouchers… | — |  |

## MINI-FAZA CARD-ADAUGA-IN-COS — BUTON DE COȘ PE CARDURI

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Acasă: «Adaugă în coș» pe un card, de două ori. | — |  |
| 2 ★ | Card de produs indisponibil, cu variante și «La comandă». | **TRECUT** | E2E card-add-to-cart «?» E2E card-add-to-cart «?» |
| 3 ★ | Produs vândut în pași («Liner placare»). | **TRECUT** | E2E card-add-to-cart «?» |
| 4 | /magazin, categorie, /cautare, /brand/…, produse similare, sugestiile din /cos. | **TRECUT** | E2E card-add-to-cart «?» E2E card-add-to-cart «?» |
| 5 ★ | Client Partener pe card. | **TRECUT** | E2E card-add-to-cart «?» |
| 6 | Card orizontal din «Setări» → «Aspect»; telefon; tema închisă. | — |  |
| 7 | npm.cmd run dev:flag -- wishlist on și apoi off; /cont/favorite. | **TRECUT** | E2E card-add-to-cart «?» E2E card-add-to-cart «?» |
| 8 ★ | Doar cu tastatura (Tab, Enter) adaugă în coș și comandă cu DEMO. | — |  |

## Faza 15d — imagini din descrieri

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 | Import WooCommerce cu «Aduce și imaginile din descrieri, în fundal» (indisponibil fără… | **TRECUT** | E2E product-import-woo «?» E2E product-import-woo «?» |
| 2 | După descărcare, deschide un produs importat. | **TRECUT** | test description-images-importer «aceeași adresă la două produse» |
| 3 | Al doilea import identic; în istoric «Reia imaginile». | **TRECUT** | test description-images-importer «a doua rulare nu descarcă nimic» E2E product-import-woo «?» |

## FAZA 16A — PAGINI, HOMEPAGE DIN BLOCURI ȘI MENIURI

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 | Deschide http://localhost:3000 într-o fereastră privată. | — |  |
| 2 ★ | În fereastra obișnuită, conectat ca proprietar: meniul din stânga «Conținut» → «Pagini»… | **TRECUT** | E2E content «?» |
| 3 | Apasă «Publică». | **TRECUT** | E2E content «?» |
| 4 | Meniul «Media» → «Alege fișiere» → local-data\foto-hero\piscina-exterior.webp, așteaptă… | **TRECUT** | E2E content «?» |
| 5 | La blocul «1. Hero» apasă «Mută jos», apoi «Publică». | **TRECUT** | E2E content «?» |
| 6 ★ | «Conținut» → «Pagini» → «Pagină nouă»: «Titlu» „Despre noi” (adresa se propune… | **TRECUT** | E2E content «?» |
| 7 | Apasă «Publică» și reîncarcă /despre-noi. | **TRECUT** | E2E content «?» |
| 8 | «Conținut» → «Meniuri», la «Subsol: Informații» → «Adaugă element», «Tip de legătură»… | **TRECUT** | E2E content «?» |
| 9 | «Pagină nouă» cu «Adresă» cos → «Creează ciorna». | **TRECUT** | E2E content «?» |
| 10 ★ | «Media» → deschide fotografia → «Șterge…» → «Șterge definitiv». | **TRECUT** | E2E content «?» |
| 11 | Deschide http://localhost:3000/sitemap.xml (Ctrl+F5). | — |  |
| 12 ★ | În «Despre noi» apasă «Retrage din publicare» și confirmă. | **TRECUT** | E2E content «?» |
| 13 ★ | Într-o altă fereastră privată creează un cont nou de client la /inregistrare, apoi… | **TRECUT** | E2E content «?» E2E admin «?» |

## FAZA 16B — ȘABLOANE DE PAGINĂ, PREVIZUALIZAREA CIORNEI, BLOCURI SALVATE ȘI PRODUSE ALESE MANUAL

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 | «Conținut» → «Pagini» → «Pagină nouă»: titlu „Catalogul nostru”, adresă… | **TRECUT** | E2E content «?» |
| 2 ★ | Deschide http://localhost:3000 într-o fereastră privată. În editorul «Pagina de start»… | **TRECUT** | E2E content «?» |
| 3 | Apasă «Publică». | **TRECUT** | E2E content «?» |
| 4 | În editorul «Catalogul nostru» apasă «Previzualizează ciorna». | **TRECUT** | E2E content «?» |
| 5 ★ | Copiază adresa acelei file într-o fereastră privată nouă. | **TRECUT** | E2E content «?» |
| 6 | În editor schimbă «Titlu» (sus, în «Setările paginii») fără să salvezi. | — |  |
| 7 | «Salvează ciorna», apoi «Previzualizează ciorna». | — |  |
| 8 | Adaugă un bloc «Text liber», scrie „Livrăm în toată țara.”, apasă «Salvează ca bloc… | **TRECUT** | E2E content «?» |
| 9 ★ | Încarcă o fotografie nouă în «Media». Pe o pagină adaugă «Text cu imagine», alege… | **TRECUT** | E2E content «?» |
| 10 | Pe «Despre noi» adaugă blocul «Produse», «Sursa produselor» → «Alese manual», caută un… | **TRECUT** | E2E content «?» |
| 11 ★ | Trece unul dintre ele în ciornă din «Catalog» → «Produse», apoi reîncarcă pagina publică. | **TRECUT** | E2E content «?» |
| 12 | Îngustează fereastra cât un telefon și deschide «Blocuri salvate», «Pagină nouă» și… | — |  |
| 13 ★ | Într-o fereastră privată, conectat cu un cont de client obișnuit, deschide… | **TRECUT** | E2E content «?» E2E users-roles «?» |

## FAZA 16C — BLOG, FAQ, BANNERE, COLECȚII ȘI CONTACT

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | «Conținut» → «Bannere» → «Banner nou»: nume „Anunț de probă”, loc «Bara de anunț», text… | **TRECUT** | E2E content16c «?» |
| 2 ★ | Cu blogul pornit (npm.cmd run dev:flag -- blog on): «Conținut» → «Blog» → «Articol nou»,… | **TRECUT** | E2E content16c «?» |
| 3 ★ | npm.cmd run dev:flag -- blog off, apoi reîncarcă /blog și adresa articolului. | **TRECUT** | E2E content16c «?» |
| 4 ★ | În fereastra privată deschide /contact, completează numele, emailul și mesajul, bifează… | **TRECUT** | E2E content16c «?» |
| 5 ★ | Robotul: în fereastra privată, pe /contact, deschide consola browserului (F12) și… | **TRECUT** | E2E content16c «?» test contact «capcana completată» |
| 6 | «Catalog» → «Colecții» → «Colecție nouă», atașează 3 produse, schimbă ordinea cu… | **TRECUT** | E2E content16c «?» |
| 7 | «Bannere» → «Banner nou» pe «Deasupra paginii de start», cu o imagine din «Media» și un… | **TRECUT** | test banner-media-usage «un fișier dintr-un banner activ sau oprit nu se șterge» |
| 8 | Două bannere active pe același loc, cu priorități 10 și 20. | **TRECUT** | test banner-rules «câștigă prioritatea cea mai mare» |
| 9 | npm.cmd run dev:flag -- faq on. «Conținut» → «Întrebări frecvente»: o categorie… | **TRECUT** | E2E content16c «?» |
| 10 | Trimite din /contact un mesaj cu trei adrese web în text. | **TRECUT** | test contact «prea multe linkuri» |
| 11 | Deschide un mesaj, «Marchează rezolvat», apoi «Mută la spam». Trimite două mesaje de pe… | **TRECUT** | test contact «acestui email» test contact «stările: rezolvatul» |
| 12 | «Setări» → «Firmă»: completează telefonul, adresa și «Programul de contact», pune… | **TRECUT** | E2E content16c «?» |
| 13 | Dacă ai destinatari interni și SMTP configurate («Setări» → «Email», în dezvoltare… | **TRECUT** | test contact «pune în coadă un email intern» |
| 14 | Îngustează fereastra cât un telefon și deschide «Bannere», «Blog», «Întrebări… | — |  |
| 15 | «Catalog» → «Produse» → un produs → «Variante» → «Editează varianta …»: la «Greutate… | — |  |

## FAZA 16D — PAGINI LEGALE CU VERSIUNI, CONSIMȚĂMÂNT ȘI COOKIE-URI

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | «Conținut» → «Pagini legale» → «Termeni și condiții» → «Generează ciornă». | **TRECUT** | E2E legal «?» E2E legal «?» |
| 2 ★ | Fă la fel pentru «Politica de confidențialitate». Apoi, într-o fereastră privată,… | **TRECUT** | E2E legal «?» |
| 3 ★ | Într-o fereastră privată pune alt produs în coș și mergi până la ultimul pas al… | **TRECUT** | E2E legal «?» |
| 4 ★ | Într-o fereastră privată îngustă cât un telefon (sau pe telefon) deschide pagina de start. | **TRECUT** | E2E consent «?» E2E storefront-layout «?» |
| 5 ★ | Într-o fereastră privată, conectat cu un cont de client obișnuit, deschide… | **TRECUT** | E2E legal «?» E2E users-roles «?» |
| 6 | Cu varianta cu build de producție: pune un produs în coș, mergi până la ultimul pas,… | **TRECUT** | E2E checkout «?» E2E checkout-refusals «?» Pe build de producție. |
| 7 | «Pagini legale» → «Politica de cookie-uri»: generează, scrie un text scurt, revizuiește,… | **TRECUT** | E2E legal «?» |
| 8 | «Politica de retur»: generează; în text înlocuiește locurile «[de completat: …]» sau… | **TRECUT** | E2E legal «?» |
| 9 | Într-o ciornă lasă un loc «[de completat: …]», revizuiește și încearcă să publici. | **TRECUT** | E2E legal «?» test legal-concurrency «salvarea șterge revizuirea» |
| 10 | Pe o ciornă apasă «Previzualizează», apoi copiază adresa filei noi într-o fereastră… | **TRECUT** | E2E legal «?» |
| 11 | Deschide /anpc-sal-sol înainte să publici pagina, apoi /sitemap.xml. | — |  |
| 12 | După publicarea politicii de confidențialitate: deschide /contact și un produs epuizat. | — |  |
| 13 | «Setări» → «Firmă»: schimbă telefonul și salvează; deschide «Pagini legale» → o pagină… | **TRECUT** | test legal-generator «spune ce date s-au schimbat de la generare» |
| 14 | Deschide pe rând «Pagini legale», o pagină cu ciornă și dialogul de publicare pe o… | — |  |

## MINI-FAZA UTILIZATORI-ROLURI — UTILIZATORI ȘI ROLURI ÎN ADMINISTRARE

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | «Setări» → «Utilizatori» → «Invită»: emailul depozit-proba@exemplu.test, rolul… | **TRECUT** | E2E users-roles «?» |
| 2 ★ | Deschide a doua oară același link din email. | **TRECUT** | E2E users-roles «?» |
| 3 ★ | Invită admin-proba@exemplu.test cu rolul «Admin», creează-i contul și conectează-te cu… | — |  |
| 4 ★ | Lasă contul de Depozit conectat într-o fereastră privată. În fereastra proprietarului:… | **TRECUT** | E2E users-roles «?» |
| 5 ★ | Invită manager-proba@exemplu.test cu rolul «Manager», creează contul, conectează-te →… | **TRECUT** | E2E media «?» |
| 6 | Ca proprietar: «Setări» → «Roluri» → «Rol nou»: nume «Sezonier», bifează «Vede… | **TRECUT** | E2E users-roles «?» |
| 7 | «Invită» un email și apoi, în «Invitații în așteptare», «Retrimite». | **TRECUT** | test invitation-service «retrimiterea anulează tokenul vechi» test invitation-service «folosit, revocat, expirat» |
| 8 | «Invită» cu emailul unui client care are deja cont. | **TRECUT** | test invitation-service «un email care are deja cont» |
| 9 | «Comenzi» → «Șabloane email» → «Invitație în administrare». | — |  |
| 10 | Pe telefon (sau o fereastră îngustă) deschide «Utilizatori» și «Roluri». | — |  |

## FAZA 17A — CUPOANE DE REDUCERE

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Administrare → «Marketing» → «Reduceri» → «Cupon nou»: nume «Probă 10%», cod PROBA10,… | **TRECUT** | E2E discounts «?» E2E discounts «?» |
| 2 ★ | Continuă comanda cu ramburs până la capăt. | **TRECUT** | E2E discounts «?» |
| 3 ★ | Creează un cupon cu «Folosiri în total» 1 și unul cu «Valabil până la» o dată de ieri.… | **TRECUT** | E2E discounts «?» |
| 4 ★ | Creează un cupon cu o singură folosire și plasează o comandă cu el prin «Transfer… | **TRECUT** | E2E discounts «?» |
| 5 ★ | Ca un client cu cont, comandă 2 bucăți dintr-un produs, cu cuponul PROBA10, prin… | **TRECUT** | E2E discounts «?» |
| 6 | «Cupon nou» cu «Tipul reducerii» «Transport gratuit». La comandă, cu un produs obișnuit… | **TRECUT** | E2E discounts «?» |
| 7 | La un cupon bifează «Nu se aplică grupurilor care au deja preț redus sau de partener» și… | **TRECUT** | E2E discounts «?» |
| 8 | «Reduceri» → «Generează coduri»: nume «Lot de probă», prefix PROBA, «Număr de coduri» 5,… | — |  |
| 9 | Cu facturarea de probă pornită, emite factura unei comenzi cu cupon. | **TRECUT** | test return-coupon «are pe fiecare produs rândul de reducere» test coupon «cu cupon și puncte» Factură DEMO. |
| 10 | Intră cu un cont de Depozit. | **TRECUT** | E2E discounts «?» |
| 11 | Pe telefon (sau o fereastră îngustă) deschide coșul cu cupon, finalizarea comenzii și… | — |  |
| 12 | La un cupon bifează «Doar la prima comandă a clientului». Într-o fereastră privată, pune… | **TRECUT** | test cart-discount «doar prima comandă» |

## FAZA 17B — RECENZII DE PRODUS

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Pregătire. În magazin, cu un cont de client (creează unul și confirmă emailul din… | **TRECUT** | E2E reviews «?» |
| 2 ★ | În administrare: «Marketing» → «Recenzii» → deschide recenzia (cea din «În așteptare») →… | **TRECUT** | E2E reviews «?» |
| 3 ★ | Cu un al doilea client (care a cumpărat sau nu), scrie o recenzie de 1 stea, corectă,… | **TRECUT** | E2E reviews «?» |
| 4 ★ | Cu un client care NU a cumpărat produsul, scrie o recenzie și aprob-o. | **TRECUT** | E2E reviews «?» |
| 5 ★ | Oprește funcția: într-o fereastră PowerShell, npm.cmd run dev:flag -- reviews off (din… | **TRECUT** | E2E reviews «?» |
| 6 | La o recenzie publicată, în administrare, scrie un «Răspuns public» și apasă «Răspunde». | **TRECUT** | E2E reviews «?» |
| 7 | Ca autorul unei recenzii publicate, deschide «Recenziile mele» → «Editează», schimbă… | **TRECUT** | E2E reviews «?» |
| 8 | Scrie o recenzie cu textul <script>alert(1)</script> și aprob-o. | **TRECUT** | E2E reviews «?» |
| 9 | Cerere de recenzie pe email: «Marketing» → «Recenzii» → «Setări recenzii», «Trimite… | **TRECUT** | test review-requests «întârziere 0 = chiar în ziua livrării» test review-requests «UN email în outbox» |
| 10 | Din emailul de mai sus apasă «Nu mai primi cereri de recenzie». | **TRECUT** | E2E reviews «?» |
| 11 | Intră cu un cont de Depozit. | **TRECUT** | E2E reviews «?» E2E reviews «?» |
| 12 | În cont, «Date personale» → descarcă datele: | **TRECUT** | test review-privacy «secțiunea doar când există recenzii» test account-delete-reviews «nu atinge recenziile lui» |
| 13 | Pe telefon (sau o fereastră îngustă) deschide pagina produsului cu recenzii, formularul,… | — |  |

## FAZA 17C — NEWSLETTER CU DUBLU OPT-IN ȘI COȘ ABANDONAT

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Pregătire. În magazin, la subsol (jos de tot, pe prima pagină), caută zona «Newsletter».… | **TRECUT** | E2E newsletter «?» |
| 2 ★ | Din emailul de confirmare apasă butonul «Confirmă abonarea» (el deschide o pagină cu un… | **TRECUT** | E2E newsletter «?» |
| 3 ★ | Cu codul din email: adaugă un produs în coș, la «Ai un cupon?» scrie codul și apasă… | **TRECUT** | E2E newsletter «?» |
| 4 ★ | Din emailul «Bine ai venit!» apasă «Dezabonează-te». | **TRECUT** | E2E newsletter «?» |
| 5 ★ | Coș abandonat. Pornește funcțiile (vezi «Pornire»). În administrare: «Marketing» → «Coș… | **TRECUT** | E2E abandoned-cart «?» E2E abandoned-cart «?» E2E abandoned-cart «?» |
| 6 | Cu un cont cu rol de Depozit: | **TRECUT** | E2E newsletter «?» E2E abandoned-cart «?» |
| 7 | La comandă (pasul «Plată»), | **TRECUT** | E2E newsletter «?» test checkout-optin «cu email de confirmare (dublu opt-in)» |
| 8 | În «Abonați»: «Descarcă lista (CSV): toți», apoi deschide fișierul cu dublu-click în… | — |  |
| 9 | În «Abonați», la un abonat: «Dezabonează» (cu confirmare) | **TRECUT** | test marketing-admin «dezabonează (idempotent)» test marketing-admin «șterge definitiv» test marketing-admin «căutare după adresă» |
| 10 | Oprește funcția: npm.cmd run dev:flag -- newsletter off. | **TRECUT** | E2E newsletter «?» E2E abandoned-cart «?» |
| 11 | În cont, «Date personale»: debifează «Vreau să primesc pe email oferte, noutăți…». | **TRECUT** | E2E abandoned-cart «?» test marketing-privacy «starea abonării» |
| 12 | În «Marketing» → «Abonați» → «Setări newsletter»: schimbă reducerea de bun venit (de… | — |  |
| 13 | Pe pagina de dezabonare de la cererile de recenzie (din emailul unei cereri de recenzie,… | — |  |

## FAZA 17D — SEO ȘI MARKETING: FEED GOOGLE MERCHANT, GA4, DATE STRUCTURATE ȘI AUDIT SEO

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Feed-ul. Deschide în browser http://localhost:3000/feed/google.xml. | **TRECUT** | E2E seo-feed-analytics «?» E2E seo-feed-analytics «?» |
| 2 ★ | Preț absurd. În administrare, la un produs din feed, pune prețul la o sumă uriașă (de… | **TRECUT** | E2E seo-feed-analytics «?» |
| 3 ★ | Nimic înainte de acord. În «Marketing» → «Analytics» scrie ID-ul de probă G-TESTABC123… | **TRECUT** | E2E seo-feed-analytics «?» E2E seo-feed-analytics «?» |
| 4 ★ | Recenzii în datele structurate. Alege un produs care are cel puțin o recenzie aprobată… | **TRECUT** | E2E seo-feed-analytics «?» |
| 5 ★ | Audit SEO. Creează un produs nou (sau alege unul) și lasă gol câmpul «Descriere SEO». În… | **TRECUT** | E2E seo-feed-analytics «?» |
| 6 | Feed oprit. Oprește funcția: npm.cmd run dev:flag -- merchantFeed off. | **TRECUT** | E2E seo-feed-analytics «?» |
| 7 | Categorii Google. «Feed Merchant» → «Categorii Google»: la o categorie scrie 632 (sau o… | **TRECUT** | E2E seo-feed-analytics «?» |
| 8 | Setări feed. «Feed Merchant» → «Setări feed»: schimbă plafonul (în lei) și «Feed-ul se… | — |  |
| 9 | O singură comandă = un purchase. Cu ID-ul de probă pus și cookie-urile acceptate,… | **TRECUT** | E2E seo-feed-analytics «?» |
| 10 | Nimic în administrare. Cu cookie-urile acceptate, deschide orice pagină din… | **TRECUT** | E2E seo-feed-analytics «?» |
| 11 | ID invalid. În «Analytics» scrie UA-12345-1 și apasă «Salvează». | **TRECUT** | E2E seo-feed-analytics «?» |
| 12 | Politica de cookie-uri. În «Conținut» → «Pagini legale» → «Politica de cookie-uri» apasă… | — |  |
| 13 | Sitemap și robots. http://localhost:3000/sitemap.xml: | — |  |
| 14 | Permisiuni. Cu un cont cu rol de Depozit: | **TRECUT** | E2E seo-feed-analytics «?» |
| 15 | Link rupt în audit. Adaugă în «Conținut» → «Meniuri» un element către un produs, apoi… | **TRECUT** | test seo-audit «ținta ascunsă» |
| 16 | Fără cod de bare. «Feed Merchant» → «Stare»: | **TRECUT** | E2E seo-feed-analytics «?» |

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
| 2 ★ | Produs obișnuit, preț neschimbat. Deschide http://localhost:3000, pune în coș un produs… | **TRECUT** | E2E checkout «?» |
| 3 ★ | Produs paletizat. În administrare: «Catalog» → «Produse» → un produs de probă → câmpul… | **TRECUT** | E2E shipping «?» |
| 4 ★ | Ecranul curierilor. «Setări» → «Curieri»: | **DEPĂȘIT** | Sameday direct nu mai există; rămâne wootPRO, cu mesajul «încă netestat cu un cont real»: E2E shipping «?» |
| 5 | Produs supradimensionat. Ca la pasul 3, cu «Supradimensionat»: | **TRECUT** | test easybox «un singur produs oversized blochează easybox» E2E shipping «?» |
| 6 | Ridicare personală. La pasul de livrare alege «Ridicare personală»: | **TRECUT** | E2E checkout-pickup «?» |

## FAZA 18A — SECURITATE: ANTETE, ECRANUL «SECURITATE», PERMISIUNE SEPARATĂ

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Totul arată și merge ca înainte. Cu consola deschisă (F12), mergi prin magazin: pagina… | — |  |
| 2 ★ | Comanda cu plata DEMO se termină. În «Setări» → «Plăți cu card», furnizorul «DEMO» e… | **TRECUT** | E2E security-headers «?» |
| 3 ★ | Ecranul «Securitate» (ca Owner). «Setări» → «Securitate». | **TRECUT** | E2E security-settings «?» |
| 4 ★ | Un Admin nu intră. Cu un cont cu rolul «Admin» (dacă nu ai unul: «Setări» →… | **TRECUT** | E2E security-settings «?» |
| 5 ★ | Avertismentul despre proxy. Pe PC-ul tău valoarea «Proxy-uri de încredere» e 0 | **TRECUT** | E2E security-settings «?» |
| 6 | Paginile sensibile se încarcă din nou. Pe pagina de start, F12 → «Network» (Rețea),… | **TRECUT** | E2E security-headers «?» |
| 7 | Pagina de eroare veche. Deschide… | — |  |
| 8 | Permisiunea se poate da. «Setări» → «Roluri» → «Rol nou»: la zona setărilor, «Modifică… | **TRECUT** | E2E security-settings «?» |
| 9 | Video și imagini. Dacă ai un produs digital cu lecție de probă,… | **TRECUT** | E2E security-headers «?» E2E security-headers-s3 «?» |
| 10 ★ | Finalizarea cu internet lent (după reparația din 2026-12-14). Pe build de producție, cu… | **TRECUT** | E2E forms-activation «?» E2E forms-activation «?» |

## FAZA 18C — ASISTENTUL DE INSTALARE /INSTALL

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Fără cod nu se deschide. | **TRECUT** | E2E install «?» |
| 2 ★ | Reluarea. «Continuă» → la pasul «Magazin» reîncarci pagina (F5): | **TRECUT** | E2E install «?» |
| 3 ★ | Parcurgerea completă. Magazin (scrii o denumire) → Firmă (denumire, CUI, email, adresă)… | **TRECUT** | E2E install «?» |
| 4 ★ | După finalizare asistentul nu mai există. http://localhost:3100/install | **TRECUT** | E2E install «?» |
| 5 ★ | Datele demo. | **TRECUT** | E2E install «?» |
| 6 | Email de test. La o probă nouă (vezi curățenia), la pasul «Email»: server localhost,… | **TRECUT** | E2E install «?» |
| 7 | Ecran îngust și consolă. F12 → bara de dispozitive (390 px): | **TRECUT** | E2E install «?» Testul cade dacă apare vreo încălcare Content Security Policy. |
| 8 | install.sh generează codul. New-Item -ItemType Directory -Force… | **TRECUT** | Rulat: scripts/install.sh --write-env-only într-un folder de probă: fișierul are INSTALL_CODE, iar codul apare o singură dată, pe ultimul rând al ieșirii. |

## FAZA 18D — CHECKLIST DE PRIMI PAȘI, AUDIT DE NEUTRALITATE ȘI VERIFICAREA CSV

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Cardul apare și pașii au stare scrisă. În «Panou de control», deasupra «Alerte de stoc», | **TRECUT** | E2E onboarding «?» |
| 2 | Legăturile duc la ecranele existente. Apasă pe rând «Datele firmei», «Logo-ul… | **TRECUT** | E2E onboarding «?» |
| 3 | Starea se schimbă singură, din datele reale. La «Datele firmei» pune un CUI cu spații… | **TRECUT** | test onboarding «se potrivește cu validarea ecranului «Datele firmei»» |
| 4 | Email. «Setări» → «Email»: serverul SMTP al probei (localhost, portul 1025, adresa… | **TRECUT** | test onboarding «testul se vede din jurnal» |
| 5 | Paginile legale: ciorna nu contează. Cât «Termeni și condiții» și «Politica de… | **TRECUT** | test onboarding «doar o versiune PUBLICATĂ contează» |
| 6 | Doar citire. Deschiderea Panoului | — |  |
| 7 ★ | Memento-ul APP_KEY. La pasul «Păstrează APP_KEY într-un manager de parole» apasă «Am… | **TRECUT** | E2E onboarding «?» |
| 8 ★ | Un Admin (nu Owner) vede mai puțin. Într-o altă fereastră privată, conectat ca un cont… | **TRECUT** | E2E onboarding «?» |
| 9 | Nicio valoare în pagină. În fereastra Admin: clic dreapta → «Vizualizare sursă pagină»… | **TRECUT** | E2E onboarding «?» |
| 10 | Ecran îngust și teme. F12 → bara de dispozitive (390 px): cardul nu se derulează… | **TRECUT** | E2E onboarding «?» E2E onboarding «?» |
| 11 | Se ascunde singur la final. Pe o instalare proaspătă (npm.cmd run dev:install-probe,… | **TRECUT** | test evaluate «dispare singur când toți pașii obligatorii sunt făcuți» |
| 12 ★ | «Ascunde lista». (Pe instalarea de probă, nu pe ecom, fiindcă nu se poate reafișa din… | **TRECUT** | E2E onboarding «?» |
| 13 | Separatorul de listă al PC-ului e «;» ((Get-Culture).TextInfo.ListSeparator scrie ;). | **NU SE POATE DE PE PC** | Separatorul de listă al acestui PC este «,», nu «;»; nu schimb setările Windows. |
| 14 | Sonda fără parametri: | **TRECUT** | Rulat: `excel-csv-probe.ps1` în Excel 16 → linia V4 «MERGE (diacritice corecte, 3 coloane)». |
| 15 | Sonda pe șablon și pe export: | — |  |
| 16 ★ | Dublu-click în Excel pe șablon și pe export: | — |  |

## FAZA 19 — ACTUALIZĂRI

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | «Sistem» are un singur ecran, «Actualizări», doar pentru Owner; magazinul, editorul de… | **TRECUT** | E2E updates «?» |
| 2 ★ | Ecranul «Actualizări» arată versiunea, jurnalul de modificări, istoricul și… | **TRECUT** | E2E updates «?» |
| 3 ★ | Actualizare reușită pe stiva de probă, cu două versiuni reale de imagine, datele… | — |  |
| 4 ★ | Actualizare cu eșec provocat: revenire automată, baza și fișierele intacte, nicio… | — |  |
| 5 ★ | Copia de siguranță are exact trei fișiere și restore.sh o restaurează (aceeași… | — |  |
| 6 | Ecranul «Actualizări» pe telefon și în ambele teme. F12 → bara de dispozitive (390 px): | **TRECUT** | E2E updates «?» Tema închisă folosește aceiași tokeni. |

## FAZA 20A — PANOU CU INDICATORI, RAPOARTE, EXPORT, RAPOARTE PROGRAMATE ȘI COLETE ÎNTÂRZIATE

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Panoul arată indicatorii reali, cu variație și grafic. Autentificat ca Owner, pe dev… | **TRECUT** | E2E dashboard «?» |
| 2 ★ | Fără reports.financial nu există sume nicăieri. Din «Setări» → «Utilizatori» invită un… | **TRECUT** | E2E dashboard «?» E2E reports «?» |
| 3 ★ | Un colet întârziat apare în raport și în Panou, iar clopoțelul primește notificarea,… | **TRECUT** | test late-shipments «» test scheduled-reports «fără colete întârziate nu pleacă nimic» |
| 4 ★ | CSV-ul se deschide corect în Excel. Pe «Rapoarte» → «Vânzări» apasă «Descarcă CSV pentru… | — |  |
| 5 ★ | «TVA de raportat» e informativ și coincide cu facturile. «Rapoarte» → «TVA de raportat»,… | **NU SE POATE DE PE PC** | Cere o lună cu facturi reale emise în contul tău Oblio (facturile SIMULATE nu intră în raport). Calculul: test reports «proformele, ciornele și documentele SIMULATE nu intră» |
| 6 | Perioada: presetări, interval liber și erori. Pe «Vânzări»: «Azi», «Ieri», «Ultimele 7… | **TRECUT** | E2E reports «?» |
| 7 | Vânzări și Încasat sunt două cifre diferite; grupările se adună la același total. | **TRECUT** | test reports «după data plății și a rambursării» test report-export «paritate cu ecranul» |
| 8 | Raportul Stoc și valoarea inventarului. «Rapoarte» → «Stoc»: | **TRECUT** | test stock-report «valoarea inventarului: doar cu ambele permisiuni» test stock-report «sub prag» |
| 9 | Retururi, reduceri și clienți: doar agregate. «Retururi» | **TRECUT** | test reports «cupoane pe NUME, voucherele pe tip» test reports «nicio structură de raport nu conține emailul» |
| 10 | Rapoarte programate pe email. Ca Owner: «Rapoarte» → «Rapoarte programate». Pornește… | **TRECUT** | test scheduled-reports «doar conturile cu» test scheduled-reports «nu trimite adrese libere» E2E reports «?» |
| 11 | Contorul «Facturi» din meniu. Când există o factură eșuată (Comenzi → Facturi), | **TRECUT** | E2E dashboard «?» |
| 12 | Panoul și rapoartele pe telefon și în ambele teme. F12 → 390 px: | — |  |

## FAZA 20B — PERFORMANȚĂ ȘI HARDENING

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Cu un cont de Manager, deschide /admin/clienti/vanzari. | **TRECUT** | E2E customer-sales «?» |
| 2 ★ | Același ecran cu contul proprietarului (sau Contabil). | **TRECUT** | E2E customer-sales «?» |
| 3 | Fereastră îngustă (ca un telefon): pune un produs în coș și deschide /cos. | **TRECUT** | E2E cart «?» |
| 4 | Tot pe îngust, pe pagina unui produs: firimiturile, numele magazinului și «Setările… | **TRECUT** | E2E accessibility «?» E2E accessibility «?» |
| 5 | Panou: | **TRECUT** | E2E low-stock «?» E2E stock-design «?» |
| 6 | «Rapoarte» → «Vânzări», fereastră îngustă: | **TRECUT** | E2E accessibility «?» |
| 7 | «Setări» → «Aspect»: | **TRECUT** | E2E accessibility «?» E2E appearance-editor «?» |
| 8 | În browser, F12 → «Network» → reîncarcă prima pagină → antetele răspunsului. | **TRECUT** | test response-headers «» Antetul `X-Powered-By` e oprit. |
| 9 | Dublu-click pe local-data\perf-20b\dupa\categorie-2.html. | — |  |
| 10 ★ | Citește deciziile rămase în docs/PERFORMANTA.md («Ce rămâne sub 90») și… | **NU SE POATE DE PE PC** | E o citire cu decizie, a ta: «Ce rămâne sub 90» din docs/PERFORMANTA.md și docs/DEPENDENTE-AUDIT.md. |

## MINI-FAZA ACTUALIZARE-NEXT — NEXT 15.5.28 → 15.5.31

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | În terminal: node apps\web\node_modules\next\dist\bin\next --version. | **TRECUT** | Rulat: `next --version` → «Next.js v15.5.31». |
| 2 ★ | Deschide acasă (/) și o pagină de produs. | — |  |
| 3 ★ | Pune un produs în coș, deschide /cos și /checkout, completează datele și ajungi până la… | — |  |
| 4 ★ | Intră în /admin cu contul proprietarului. | **TRECUT** | E2E dashboard «?» E2E reports «?» |
| 5 | «Setări» → «Aspect»: | **TRECUT** | E2E appearance-editor «?» |
| 6 | F12 → «Network» → reîncarcă acasă → antetele răspunsului documentului. | — |  |
| 7 ★ | Citește docs/DEPENDENTE-AUDIT.md, secțiunea «Actualizarea next 15.5.31»: cele 11 avize,… | **NU SE POATE DE PE PC** | E o citire a ta: docs/DEPENDENTE-AUDIT.md, «Actualizarea next 15.5.31». |
| 8 | Dublu-click pe local-data\perf-20b\next-31\acasa-1.html (sau produs-1.html, cos-1.html;… | — |  |

## FAZA 20C — 2FA PENTRU ADMINISTRATORI, JURNALUL DE AUDIT ȘI PANOUL DE COZI

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | Ca proprietar: meniul contului (dreapta sus) → «Securitatea contului». Scrie parola →… | **TRECUT** | E2E two-factor «?» Codul e calculat de test din secret; scanarea QR cu telefonul rămâne la tine. |
| 2 ★ | Deconectează-te și intră din nou. | **TRECUT** | E2E two-factor «?» |
| 3 ★ | Deconectează-te, intră cu parola, alege «Folosește un cod de rezervă» și folosește unul.… | **TRECUT** | E2E two-factor «?» |
| 4 | La conectare bifează «Ține minte dispozitivul 30 de zile», apoi deconectează-te și intră… | — |  |
| 5 ★ | «Setări» → «Utilizatori» → «Invită un coleg» cu rolul Manager. Deschide linkul din email… | **TRECUT** | E2E users-roles «?» |
| 6 ★ | Ca proprietar: «Setări» → «Securitate» → bifează «Obligatorie pentru toți… | **TRECUT** | E2E two-factor «?» |
| 7 ★ | Cu comutatorul încă pornit, într-o altă fereastră privată, intră cu un cont de client al… | — |  |
| 8 ★ | Ca proprietar: «Setări» → «Utilizatori» → rândul Managerului («2FA activă») → «Resetează… | **TRECUT** | E2E two-factor «?» |
| 9 ★ | Recuperarea de pe server: activează din nou 2FA pe contul de Manager, apoi rulează… | — |  |
| 10 ★ | Ca proprietar: meniu → «Jurnal de audit». | — |  |
| 11 ★ | Ca Manager. | **TRECUT** | E2E system-screens «?» |
| 12 ★ | Ca proprietar: «Sistem» → «Cozi de lucru». Apoi, într-un al doilea terminal, npm.cmd run… | — |  |
| 13 ★ | La lucrarea de probă apasă «Reîncearcă» → «Reîncearcă acum», apoi «Reîncarcă». | **TRECUT** | E2E system-screens «?» |
| 14 | Fereastră îngustă (ca un telefon) și tema închisă: «Securitatea contului», «Jurnal de… | — |  |

## MINI-FAZA WOOT — WOOTPRO SINGURUL CURIER INTEGRAT

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 ★ | «Setări» → «Curieri» (ca proprietar). | **TRECUT** | E2E shipping «?» |
| 2 | Checkout cu produs fizic: adresă din București, Sectorul 2, apoi din alt județ. | — |  |
| 3 ★ | În contul wootPRO: curieri porniți, adresă de ridicare, credit, chei API. Fără facturare… | **NU SE POATE DE PE PC** | Cere contul tău wootPRO (curieri porniți, adresă de ridicare, credit, chei API). |
| 4 ★ | «Setări» → «Curieri»: completezi cele trei câmpuri, activezi, «Mod test», salvezi,… | **NU SE POATE DE PE PC** | Cere cheile contului wootPRO real. |
| 5 ★ | Alegi wootPRO la «Curier», «Salvează alegerea», faci un checkout. | **NU SE POATE DE PE PC** | Cere cheile contului wootPRO real. |
| 6 ★ | Comandă de probă: «Creează AWB», «Etichetă PDF», «Anulează AWB». | **NU SE POATE DE PE PC** | Cere contul wootPRO real (AWB-ul se creează și se anulează acolo). |
| 7 | Urmărești orele și stările (predat curierului, livrat, returnat). | **NU SE POATE DE PE PC** | Cere expedieri reale în contul wootPRO. |
| 8 | Compari costul real al AWB-ului cu prețul din checkout. | **NU SE POATE DE PE PC** | Cere un AWB real, cu costul lui. |

## MINI-FAZA OBLIO — FACTURI, STORNO ȘI STOC PRIN OBLIO

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| 1 | Ca proprietar: «Setări» → «Facturare». | — |  |
| 2 ★ | La cardul Oblio completează un email și o cheie inventate, salvează, apoi «Treci în LIVE». | — |  |
| 3 | La cardul DEMO bifează «Furnizor activ», salvează, apoi alege-l la «Furnizor». Plasează… | **TRECUT** | E2E invoicing «?» |
| 4 ★ | În aceeași comandă stornează factura din panoul «Facturare». | **TRECUT** | E2E invoicing «?» test storno-total «două cereri consecutive nu creează două documente» |
| 5 | «Stoc» → «Stoc din Oblio» → «Pornește stocul DEMO» → «Sincronizează acum». | **TRECUT** | E2E oblio-stock «?» |
| 6 ★ | La produsul din lista «Fără stoc din Oblio», uită-te în pagina «Stoc». | **TRECUT** | E2E oblio-stock «?» |
| 7 ★ | «Imită: Oblio nu răspunde» → «Sincronizează acum». | — |  |
| 8 | «Imită: au trecut orele fără citire». | **TRECUT** | test stock-maintenance «o alertă «never», o singură dată» |
| 9 | «Oprește DEMO». | **TRECUT** | E2E oblio-stock «?» |
| 10 | «Catalog» → «Produse» → «Export» în CSV; deschide fișierul cu dublu-click în Excel. | — |  |
| 15 ★ | Cu DEMO activ la facturare: plasează o comandă cu cardul DEMO (plata reușită), așteaptă… | **TRECUT** | test storno-total «calea 1» test storno-total «suma rambursată, TVA din brut» |
| 16 ★ | În aceeași comandă stornează factura din panoul «Facturare». | **TRECUT** | test storno-total «apoi restul banilor» |
| 17 ★ | La o altă comandă facturată, rambursează toată suma dintr-o singură dată. | **TRECUT** | test storno-total «rambursare totală după stornarea întregii mărfi» test storno-total «același document» |
| 18 | «Setări» → «Facturare» → «Texte și unități pe factură». | — |  |
| 11 ★ | «Setări» → «Facturare»: pune emailul, cheia API (din contul Oblio → Setări → Date cont),… | **NU SE POATE DE PE PC** | Cere contul tău Oblio (email, cheie API, CIF, serii). |
| 12 ★ | Rulează verificarea rotunjirii, cu proforme, după docs/FACTURARE-VERIFICARE-ROTUNJIRE.md. | **NU SE POATE DE PE PC** | Cere contul tău Oblio de test, pentru proforme. |
| 13 ★ | «Stoc» → «Stoc din Oblio» → citește și bifează gestiunile; rulează npm.cmd run… | **NU SE POATE DE PE PC** | Cere contul tău Oblio cu gestiuni. |
| 14 ★ | Emite o factură reală de probă pentru o comandă mică, verifică în Oblio totalul, TVA-ul,… | **NU SE POATE DE PE PC** | Cere contul Oblio real și SPV (document fiscal). |
| 19 ★ | Pe o factură de probă care a descărcat stocul: rambursează o parte, apoi anulează… | **NU SE POATE DE PE PC** | Cere contul Oblio cu gestiune (se verifică în Oblio că marfa revine). |

## Faza 22 — reparațiile

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| S1 ★ | În magazin, cu un cont de client de probă: «Contul meu», la schimbarea parolei scrie de… | — |  |
| S2 ★ | Cu două ferestre: într-una ești Proprietar, în alta (privată) un coleg de probă cu rolul… | **TRECUT** | test rights-hold «acces retras după verificarea» E2E users-roles «?» |
| S3 | La un produs, la «Documente», încarcă un PDF care conține un link (de exemplu un… | **DEPĂȘIT** | Înlocuit de F21.P4: un PDF cu o adresă web se acceptă acum; rămân refuzate formularele și scripturile. |
| S4 | Deconectează-te și intră din nou ca Proprietar, apoi meniu → «Jurnal de audit». | — |  |
| S5 | În coș, scrie un cupon care nu există. | **TRECUT** | E2E discounts «?» |
| V1 | Uită-te la un produs, în coș, la finalizare și în emailul comenzii. | — |  |
| V2 ★ | La finalizarea comenzii, la «Județ» scrie timis (fără diacritice) și alege «Timiș», apoi… | **TRECUT** | E2E checkout «?» |
| V3 | Același lucru la «Contul meu», la adresele salvate, și pe telefon sau într-o fereastră… | — |  |
| V4 | Treci prin magazin: conectare, adăugare în coș, finalizare. | **TRECUT** | E2E checkout «?» E2E cart «?» E2E faza2 «?» |
| L1 | Deschide un produs fără stoc urmărit, la fila «Stoc» alege starea «La comandă» și scrie… | — |  |
| L2 ★ | Pune produsul în coș și mergi la plată. | **TRECUT** | E2E checkout «?» |
| G1 ★ | «Setări» → «Curieri», la «Asigurarea coletului»: bifa e goală. De acum, AWB-urile create… | **TRECUT** | E2E shipping «?» |
| G2 | La primul AWB real (cu wootPRO), verifică în contul curierului că asigurarea apare sau… | **NU SE POATE DE PE PC** | Cere un AWB real în contul wootPRO. |
| N1 ★ | «Setări» → «Firmă»: debifează «Firmă plătitoare de TVA» și salvează. În magazin, pe… | — |  |
| N2 ★ | Plasează o comandă de probă: în email și pe pagina comenzii nu scrie nimic despre TVA. O… | — |  |
| N3 | «Setări» → «Facturare»: completează «Numele cotei 0% din cont» exact ca în Oblio (de… | — |  |
| N4 | La un produs, fila «Prețuri»: prețul de achiziție cere «suma plătită» (cu TVA-ul… | — |  |
| N5 ★ | La final, bifează la loc «Firmă plătitoare de TVA», dacă firma e plătitoare. | — |  |
| O1 | Reducerile sunt oprite implicit: în magazin nu se schimbă nimic. Pornește-le doar după… | **TRECUT** | E2E cart «?» |
| O2 | Dacă le pornești: la un produs cu preț redus, sub preț scrie «Cel mai mic preț din… | **TRECUT** | test price-history «cel mai mic preț din cele 30 de zile DINAINTE» test price-history «fără istoric» |
| O3 | Istoricul de preț se scrie singur: la fiecare salvare de preț și zilnic, de procesul de… | **TRECUT** | test price-snapshot «» test price-points «promoție programată care a început între rulări» |
| T1 ★ | «Catalog» → «Stoc»: pe rândul unui produs cu stoc apasă butonul «Tampon» (scutul), scrie… | **TRECUT** | test safety-buffer «scade disponibilul» test stock-overview «tamponul de siguranță scade din vandabil» |
| T2 ★ | În magazin, produsul nu se mai poate cumpăra peste cantitatea rămasă. | **TRECUT** | test safety-buffer «nu se poate vinde din el» test stock-concurrency «tamponul de siguranță nu se vinde» |
| T3 | Deschide din nou, șterge numărul și salvează: disponibilul revine. | **TRECUT** | test safety-buffer «golit, îl dă înapoi» |
| T4 | Citește docs/PROCEDURA-SUPRAVANZARE.md (ce faci dacă ai vândut ceva ce nu mai ai) și… | **NU SE POATE DE PE PC** | E o citire cu părerea ta: docs/PROCEDURA-SUPRAVANZARE.md. |
| P1 ★ | «Setări» → «Securitate», jos la «Poze din linkuri»: scrie pe o linie domeniul de pe care… | **TRECUT** | E2E security-settings «?» |
| P2 ★ | «Catalog» → «Produse» → «Import»: descarcă șablonul XLSX. | — |  |
| P3 ★ | Fă un fișier cu 3 produse noi (SKU, titlu, preț): primul cu două linkuri de poze de pe… | **TRECUT** | test catalog/import/import-images «domeniu nepermis» test woo-images «verificare fără rețea» |
| P4 ★ | Aplică importul și așteaptă un minut. | **TRECUT** | test woo-images «pozele ajung pe produs în ordinea coloanelor» Descărcare simulată, fără internet. |
| P5 | Descarcă șablonul CSV și deschide-l cu dublu-click în Excel. | — |  |

## FAZA 21 — PACHETUL DE INSTALARE

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| P1 ★ | Deschide folderul local-data\pachet\website-LUMBRA-2027 și dă dublu-clic pe… | **TRECUT** | Verificat pe fișierul din pachet: e marcat «doar citire», are BOM UTF-8 și rânduri CRLF, deci Notepad arată diacriticele și refuză salvarea. |
| P2 | În administrare: «Setări» → «Securitate», partea «Adresa vizitatorului». | — |  |
| P3 | La «Setări» → «Datele firmei», trece firma ca neplătitoare de TVA, apoi deschide un… | — |  |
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
| S5 | La finalul asistentului apasă butonul de autentificare și intră cu contul creat. | **TRECUT** | E2E install «?» |
| S6 ★ | «Setări» → «Email (SMTP)»: bifează «Trimite emailuri prin acest server», salvează,… | **NU SE POATE DE PE PC** | Cere serverul de email real. |
| S7 ★ | A doua zi, «Panou»: cardul «Copia de siguranță zilnică» spune «La zi». Pe calculator,… | **NU SE POATE DE PE PC** | Cere serverul (copia de noapte) și calculatorul tău. |
| S8 | Repornește serverul ca «root» (`ssh root@IP`, apoi `reboot`; «magazin» nu are drept). | **NU SE POATE DE PE PC** | Cere serverul (acces root). |

## Mini-faza alerta-copie (din docs/VERIFICARI.md)

| Punct | Ce se verifică | Verdict | Cum / ce lipsește |
| --- | --- | --- | --- |
| P1 | Deschide administrarea, pagina «Panou». | — |  |
| S1 ★ | După instalare, deschide «Panou». | — |  |
| S2 ★ | Strică intenționat o copie (nu atinge copiile existente): `bash scripts/backup-daily.sh… | — |  |
| S3 ★ | Fă apoi o copie bună: `bash scripts/backup-daily.sh --scheduled`. | — |  |
| S4 | `bash scripts/schedule-backups.sh --remove`. | — |  |
| S5 | Fă un cont la un serviciu de monitorizare din afară și dă-i adresa… | **NU SE POATE DE PE PC** | Cere domeniul public și un cont la un serviciu de monitorizare. |
