# Registrul verificărilor manuale

Toți pașii de verificare manuală ai fazelor, ca să poată fi reluați în luna de probă. O secțiune pe fază, cu cea mai nouă prima.
La finalul fiecărei faze, pașii din raportul 🏁 se trec aici, înainte de `verify:full`.

- **Importanță:** `Esențial` = cel mult 5 pași pe fază, care pot ascunde o problemă gravă (bani, date personale, conținut
  nepublicat, drepturi); `Dacă ai timp` = restul.
- **Stare:** `de verificat în luna de probă` | `verificat` | `problemă: <referință în FINISAJE>`.
- Pașii se fac în ordine: unii folosesc ce au creat cei dinainte.

## De completat retroactiv înainte de lansare

Fazele de mai jos nu au pași de verificare păstrați în forma de mai sus; se reconstruiesc din secțiunea indicată (și din
sesiunea fazei din `docs/PROGRESS.md`).

- Faza 6 (design system și layout): [docs/06, «FAZA 6»](06-todo-master.md#faza-6--design-system-și-layout)
- Faza 7 (storefront catalog): [docs/06, «FAZA 7»](06-todo-master.md#faza-7--storefront-catalog)
- Faza 8 (motor de prețuri și coș): [docs/06, «FAZA 8»](06-todo-master.md#faza-8--motor-de-prețuri-și-coș-️)
- Faza 9 (checkout și plasare comandă): [docs/06, «FAZA 9»](06-todo-master.md#faza-9--checkout-și-plasare-comandă-️-partea-critică)
- Faza 10 (plăți online): [docs/06, «FAZA 10»](06-todo-master.md#faza-10--plăți-online-netopia--euplătesc)
- Faza 11 (admin comenzi și emailuri): [docs/06, «FAZA 11»](06-todo-master.md#faza-11--admin-comenzi--emailuri)
- Faza 12 (livrare și AWB): [docs/06, «FAZA 12»](06-todo-master.md#faza-12--livrare-și-awb-agregator--sameday)
- Faza 13 (facturare, SmartBill): [docs/06, «FAZA 13»](06-todo-master.md#faza-13--facturare-și-e-factura-smartbill)
- Faza 14 (cont client și retururi): [docs/06, «FAZA 14»](06-todo-master.md#faza-14--cont-client-și-retururi)
- Faza 14b (produse digitale): [docs/06, «FAZA 14b»](06-todo-master.md#faza-14b--produse-digitale-modul-b-ramura-faza-14b)
- Faza 14c (checkout pentru produse digitale): [docs/06, «FAZA 14c»](06-todo-master.md#faza-14c--checkout-pentru-produse-digitale-mod-b)
- Faza 15 (grupuri de clienți și prețuri NIR): [docs/06, «FAZA 15»](06-todo-master.md#faza-15--grupuri-de-clienți-prețuri-de-partener-și-prețuri-nir-mod-b-ramura-faza-15)
- Faza 15b (puncte de loialitate): [docs/06, «FAZA 15b»](06-todo-master.md#faza-15b--puncte-de-loialitate-mod-b-ramura-faza-15b)
- Faza 15c (vouchere cadou): [docs/06, «FAZA 15c»](06-todo-master.md#faza-15c--vouchere-cadou-mod-b-ramura-faza-15c-după-15b-decizia-utilizatorului-2026-11-25)
- Faza 15d (imagini din descrierile importate; punctul «(15d)» din Faza 4): [docs/06, «FAZA 4»](06-todo-master.md#faza-4--catalog-model-și-admin)
- Redesignul adminului: [docs/06, «REDESIGN ADMIN»](06-todo-master.md#redesign-admin--între-faza-5-și-faza-6-punct-dat-de-utilizator-2026-11-06-plan-aprobat-2026-11-09)
- Mini-faza `poarta-draft`: [docs/06, «Mini-fază `poarta-draft`»](06-todo-master.md#mini-fază-poarta-draft-modul-a-ramura-faza-poarta-draft-cerută-de-utilizator-2026-11-17)
- Mini-faza `ci-joburi`: [docs/06, «Mini-fază `ci-joburi`»](06-todo-master.md#mini-fază-ci-joburi-modul-a-ramura-faza-ci-joburi-cerută-de-utilizator-2026-11-18)
- Mini-faza `ci-e2e-paralel`: [docs/06, «Mini-fază `ci-e2e-paralel`»](06-todo-master.md#mini-fază-ci-e2e-paralel-modul-a-ramura-faza-ci-e2e-paralel-cerută-de-utilizator-2026-11-20-înainte-de-faza-12)
- Mini-faza `e2e-curatare-comenzi`: [docs/06, «Mini-fază `e2e-curatare-comenzi`»](06-todo-master.md#mini-fază-e2e-curatare-comenzi-modul-a-ramura-faza-e2e-curatare-comenzi-cerută-de-utilizator-2026-11-21-înainte-de-faza-12)
- Mini-faza `storno-total`: [docs/06, «Mini-fază `storno-total`»](06-todo-master.md#mini-fază-storno-total-modul-a-ramura-faza-storno-total-cerută-de-utilizator-2026-11-23-imediat-după-faza-14)
- Mini-faza `prisma-join-tema`: [docs/06, «Mini-fază `prisma-join-tema`»](06-todo-master.md#mini-fază-prisma-join-tema-modul-a-ramura-faza-prisma-join-tema-cerută-de-utilizator-2026-11-25-imediat-după-faza-15)
- Mini-faza `ridicare-incasare`: [docs/06, «Mini-fază `ridicare-incasare`»](06-todo-master.md#mini-fază-ridicare-incasare-modul-a-ramura-faza-ridicare-incasare-cerută-de-utilizator-2026-11-26-înainte-de-faza-15c)
- Mini-faza `card-adauga-in-cos`: [docs/06, «Mini-fază `card-adauga-in-cos`»](06-todo-master.md#mini-fază-card-adauga-in-cos-modul-a-ramura-faza-card-adauga-in-cos-cerută-de-utilizator-2026-12-01-după-faza-15c)
- Mini-faza `ci-instalare-browser`: [docs/06, «Mini-fază `ci-instalare-browser`»](06-todo-master.md#mini-fază-ci-instalare-browser-modul-a-ramura-faza-ci-instalare-browser-cerută-de-utilizator-2026-12-01-după-card-adauga-in-cos)

## Faza 17b — Recenzii de produs

**Schelet (2026-12-09):** pașii se completează la finalul fazei, înainte de `verify:full`, din raportul 🏁. Esențiali (cel mult 5): clientul cu o comandă livrată scrie o recenzie (apare «În așteptare», nu se vede pe pagina produsului); aprobarea din «Marketing» → «Recenzii» (apare cu «Achiziție verificată», cu media și numărul, iar pe card stelele); o recenzie de 1 stea corectă se aprobă la fel, una cu insultă se respinge cu motiv văzut de client; un client care nu a cumpărat apare FĂRĂ insignă; cu flag-ul `reviews` oprit dispare tot.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| — | De completat la finalul fazei. | — | — |

## Faza 17a — Cupoane de reducere

**Pornire:** oprește serverul de dezvoltare (Ctrl+C); `npm.cmd run db:backup`; `cd X:\360\magazin\packages\db`; `npm.cmd run db:deploy` (migrația nouă `20261208120000_discounts`: trei tabele noi și două coloane pe liniile comenzilor, fără să atingă date); `cd X:\360\magazin`; `npm.cmd run db:seed`; `npm.cmd run dev:web`. Adresa: `http://localhost:3000`. Conturi: proprietarul magazinului (administrare) și un cont de client cu emailul verificat (pentru retur).

Varianta cu build de producție (în locul serverului de dezvoltare), din `X:\360\magazin`: `$env:NEXT_DIST_DIR=".next-verificare"`, `npm.cmd run build:web`, `node scripts/in.mjs apps/web node_modules/next/dist/bin/next start --port 3000`; într-o a doua fereastră `npm.cmd run worker`. La final: Ctrl+C în ambele, `Remove-Item -Recurse -Force apps\web\.next-verificare`, apoi `git restore apps/web/tsconfig.json apps/web/next-env.d.ts`.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | Administrare → «Marketing» → «Reduceri» → «Cupon nou»: nume «Probă 10%», cod `PROBA10`, «Procent (%)» `10`, «Valoarea minimă a produselor (lei)» `100`, «Creează cuponul». Rezultat: pagina cuponului, cu starea «Activ». Apoi în magazin pune în coș produse de peste 100 de lei, deschide `/cos`, la «Ai un cupon?» scrie `proba10` și apasă «Aplică». Rezultat: «Cuponul PROBA10 este aplicat.», rând «Reducere cupon PROBA10» cu 10% din produse, totalul mai mic exact cu atât. | Esențial | de verificat în luna de probă |
| 2 | Continuă comanda cu ramburs până la capăt. Rezultat: pagina de confirmare arată «Reducere cupon PROBA10»; în administrare, la «Comenzi», comanda are rândul «Cupon PROBA10» cu aceeași sumă, iar totalul = produse − reducere + transport + taxa de ramburs. Verifică și emailul de confirmare (`http://localhost:8025`). | Esențial | de verificat în luna de probă |
| 3 | Creează un cupon cu «Folosiri în total» `1` și unul cu «Valabil până la» o dată de ieri. Folosește primul într-o comandă, apoi, într-o fereastră privată, încearcă pe rând: același cod, cel expirat și unul inventat. Rezultat: de trei ori exact același mesaj, «Codul nu poate fi folosit.». | Esențial | de verificat în luna de probă |
| 4 | Creează un cupon cu o singură folosire și plasează o comandă cu el prin «Transfer bancar», fără să o marchezi plătită. În administrare deschide comanda → «Anulează comanda…». Rezultat: în alt coș, același cod se aplică din nou. | Esențial | de verificat în luna de probă |
| 5 | Ca un client cu cont, comandă 2 bucăți dintr-un produs, cu cuponul `PROBA10`, prin «Transfer bancar», cu emailul contului. În administrare: «Marchează plătit…», apoi la expediere «Marchează expediată» și «Marchează livrată». În cont: comanda → «Solicită retur» pentru 1 bucată. În administrare, la retur: aprobă, trece AWB-ul, recepție, inspecție, rambursare. Rezultat: suma de rambursat = prețul unei bucăți minus 10%, nu prețul întreg. | Esențial | de verificat în luna de probă |
| 6 | «Cupon nou» cu «Tipul reducerii» «Transport gratuit». La comandă, cu un produs obișnuit și livrare prin curier: transportul devine «Gratuit», cu mesajul «Cuponul acoperă … din transport.». Cu un produs paletizat: transportul rămâne de plată și scrie «Cuponul nu acoperă transportul ales.». | Dacă ai timp | de verificat în luna de probă |
| 7 | La un cupon bifează «Nu se aplică grupurilor care au deja preț redus sau de partener» și încearcă-l din contul unui client din grupul «Partener». Rezultat: «Codul nu este valabil pentru tipul tău de cont.». | Dacă ai timp | de verificat în luna de probă |
| 8 | «Reduceri» → «Generează coduri»: nume «Lot de probă», prefix `PROBA`, «Număr de coduri» `5`, «Procent (%)» `5`, «Generează», apoi «Descarcă lista (CSV)». Deschide fișierul cu dublu-click în Excel. Rezultat: coloanele «Cod», «Nume», «Folosiri permise», «Valabil de la», «Valabil până la» sunt separate, iar diacriticele sunt corecte («Valabil până la», nu «pÃ¢nÄƒ»). | Dacă ai timp | de verificat în luna de probă |
| 9 | Cu facturarea de probă pornită, emite factura unei comenzi cu cupon. Rezultat: sub fiecare produs un rând «Reducere cupon: …» cu minus, iar totalul facturii = totalul comenzii. Cu puncte folosite pe aceeași comandă, rândul se numește «Reducere cupon și puncte: …». | Dacă ai timp | de verificat în luna de probă |
| 10 | Intră cu un cont de Depozit. Rezultat: meniul nu are «Marketing», iar adresa `/admin/marketing/reduceri` dă «Acces interzis». | Dacă ai timp | de verificat în luna de probă |
| 11 | Pe telefon (sau o fereastră îngustă) deschide coșul cu cupon, finalizarea comenzii și «Reduceri». Rezultat: fără derulare laterală, butoanele se apasă ușor. | Dacă ai timp | de verificat în luna de probă |
| 12 | La un cupon bifează «Doar la prima comandă a clientului». Într-o fereastră privată, pune un produs în coș, aplică codul și finalizează cu emailul unei comenzi mai vechi. Rezultat: reducerea apare până la capăt, dar «Plasează comanda» nu plasează comanda: apare «Totalul comenzii s-a schimbat față de cel afișat. L-am actualizat; verifică-l și plasează din nou. Dacă aveai un cupon, l-am scos din coș.», fără să spună de ce. Confirmi din nou și comanda se plasează la preț întreg. | Dacă ai timp | de verificat în luna de probă |

## Mini-faza `utilizatori-roluri` — Utilizatori și roluri în administrare

**Pornire:** oprește serverul de dezvoltare (Ctrl+C); `npm.cmd run db:backup`; `cd X:\360\magazin\packages\db`; `npm.cmd run db:deploy` (migrația nouă `20261207160000_admin_invitations`, doar un tabel nou); `cd X:\360\magazin`; `npm.cmd run db:seed` (dă `media.write` Managerului și `media.delete` rolurilor Admin și Editor; până atunci acestea două nu pot șterge fișiere); `npm.cmd run dev:web`. Adresa: `http://localhost:3000`. Contul: proprietarul magazinului.

Varianta cu build de producție (în locul serverului de dezvoltare), din `X:\360\magazin`: `$env:NEXT_DIST_DIR=".next-verificare"`, `npm.cmd run build:web`, `node scripts/in.mjs apps/web node_modules/next/dist/bin/next start --port 3000`; într-o a doua fereastră `npm.cmd run worker`. La final: Ctrl+C în ambele, șterge `apps\web\.next-verificare`, apoi `git restore apps/web/tsconfig.json apps/web/next-env.d.ts`.

**Emailurile:** Docker trebuie pornit (Mailpit); le citești la `http://localhost:8025`. Dacă «Invită» spune că serverul de email nu e configurat: «Setări» → «Email (SMTP)»: server `localhost`, port `1025`, o adresă de expeditor (de exemplu `magazin@exemplu.test`), bifa de activare, «Salvează». Mailpit primește orice adresă, deci poți inventa emailuri ca `depozit-proba@exemplu.test`.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | «Setări» → «Utilizatori» → «Invită»: emailul `depozit-proba@exemplu.test`, rolul «Depozit». Deschide `http://localhost:8025`, emailul «Invitație în administrarea magazinului …», apasă «Creează contul» (într-o fereastră privată), scrie un nume și o parolă de cel puțin 12 caractere, apoi conectează-te cu ele. Rezultat: vezi Panou, Comenzi, Catalog și Media; nu există «Setări», deci nici «Utilizatori»; adresa `/admin/setari/utilizatori` dă «Acces interzis». | Esențial | de verificat în luna de probă |
| 2 | Deschide a doua oară același link din email. Rezultat: «Invitația nu mai poate fi folosită. Cere o invitație nouă celui care te-a invitat.», fără formular. | Esențial | de verificat în luna de probă |
| 3 | Invită `admin-proba@exemplu.test` cu rolul «Admin», creează-i contul și conectează-te cu el într-o fereastră privată → «Setări» → «Utilizatori». Rezultat: pe rândul proprietarului și pe rândul tău nu există niciun buton; la «Schimbă rolurile» pe contul de Depozit nu apare rolul «Owner», iar la «Invită» nu apare «Owner» în lista de roluri. | Esențial | de verificat în luna de probă |
| 4 | Lasă contul de Depozit conectat într-o fereastră privată. În fereastra proprietarului: «Utilizatori» → pe rândul lui «Retrage accesul» → confirmă. În fereastra de Depozit apasă orice din meniu sau reîncarcă. Rezultat: e trimis la autentificare; după ce se conectează din nou, nu mai are administrarea. | Esențial | de verificat în luna de probă |
| 5 | Invită `manager-proba@exemplu.test` cu rolul «Manager», creează contul, conectează-te → «Media» → încarcă o imagine. Rezultat: imaginea apare; deschisă, are «Salvează» și «Regenerează variantele», dar nu are «Șterge…». Ca proprietar, «Șterge…» există. | Esențial | de verificat în luna de probă |
| 6 | Ca proprietar: «Setări» → «Roluri» → «Rol nou»: nume «Sezonier», bifează «Vede comenzile», «Salvează rolul». Rezultat: rolul apare la «Roluri proprii»; în selector, permisiunile «Doar Owner» și «Gestionează utilizatorii și rolurile» sunt dezactivate, cu motivul scris. Rolurile de sistem se pot doar citi. | Dacă ai timp | de verificat în luna de probă |
| 7 | «Invită» un email și apoi, în «Invitații în așteptare», «Retrimite». Rezultat: în Mailpit apar două emailuri; linkul din primul spune că invitația nu mai poate fi folosită, al doilea merge. Apoi «Revocă»: nici al doilea nu mai merge. | Dacă ai timp | de verificat în luna de probă |
| 8 | «Invită» cu emailul unui client care are deja cont. Rezultat: «Există deja un cont cu acest email. Invitația creează numai conturi noi.» | Dacă ai timp | de verificat în luna de probă |
| 9 | «Comenzi» → «Șabloane email» → «Invitație în administrare». Rezultat: previzualizarea există, iar în loc de câmpurile de text scrie că textul e fix. | Dacă ai timp | de verificat în luna de probă |
| 10 | Pe telefon (sau o fereastră îngustă) deschide «Utilizatori» și «Roluri». Rezultat: fără derulare laterală, butoanele se apasă ușor. | Dacă ai timp | de verificat în luna de probă |

## Faza 16d — Pagini legale cu versiuni, consimțământ și cookie-uri

**Pornire:** oprește serverul de dezvoltare (Ctrl+C); `npm.cmd run db:backup`; `cd X:\360\magazin\packages\db`; `npm.cmd run db:deploy` (migrația nouă `20261204090000_legal_pages`, doar două tabele noi); `cd X:\360\magazin`; `npm.cmd run db:seed` (cele șase documente și permisiunile `legal.*`); `npm.cmd run dev:web`. Adresa: `http://localhost:3000`. Contul: proprietarul magazinului.

Varianta cu build de producție (în locul serverului de dezvoltare), din `X:\360\magazin`: `$env:NEXT_DIST_DIR=".next-verificare"`, `npm.cmd run build:web`, `node scripts/in.mjs apps/web node_modules/next/dist/bin/next start --port 3000`; într-o a doua fereastră `npm.cmd run worker`. La final: Ctrl+C în ambele, șterge `apps\web\.next-verificare`, apoi `git restore apps/web/tsconfig.json apps/web/next-env.d.ts`.

**⚠️ Înainte de pași:** o versiune publicată **nu se poate șterge sau edita**, nici pe baza de dezvoltare; se poate doar înlocui cu una nouă. După pașii de mai jos, baza ta va avea pagini legale de probă publicate, iar comenzile noi vor salva acordul pe versiunile lor. Dacă vrei să revii, ai copia făcută de `db:backup` de la pornire.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | «Conținut» → «Pagini legale» → «Termeni și condiții» → «Generează ciornă». Rezultat: apare ciorna cu «Text template. Consultă un avocat înainte de lansare.», iar «Publică versiunea» e dezactivat cu «Publicarea cere «revizuit juridic» pe textul salvat.» Șterge tot textul (Ctrl+A), scrie „Termeni de probă, prima formă.”, «Salvează ciorna», «Marchează ca revizuit juridic» (scrie un nume) → «Marchează revizuită», «Publică versiunea» (scrie ce s-a schimbat) → «Publică versiunea 1». Deschide `/termeni-si-conditii`: textul tău, cu «Versiunea 1, în vigoare din …». | Esențial | de verificat în luna de probă |
| 2 | Fă la fel pentru «Politica de confidențialitate». Apoi, într-o fereastră privată, comandă un produs cu ramburs: lângă bifă scrie «… Termenii și condițiile (versiunea 1) și … Politica de confidențialitate (versiunea 1)». În administrare deschide comanda, secțiunea «Client» → «Vezi textul acceptat» → «Termeni și condiții, versiunea 1». Rezultat: textul exact publicat de tine. | Esențial | de verificat în luna de probă |
| 3 | Într-o fereastră privată pune alt produs în coș și mergi până la ultimul pas al comenzii, fără să plasezi. În administrare publică versiunea 2 a Termenilor («Ciornă nouă», alt text, salvează, revizuiește, publică). Apoi bifează și plasează în fereastra privată. Rezultat: comanda NU se plasează, apare «Termenii și condițiile sau Politica de confidențialitate s-au actualizat. Reîncarcă pagina…», bifa cade, iar lângă ea scrie «(versiunea 2)». Comanda de la pasul 2 arată în continuare versiunea 1. | Esențial | de verificat în luna de probă |
| 4 | Într-o fereastră privată îngustă cât un telefon (sau pe telefon) deschide pagina de start. Rezultat: bannerul de cookie-uri e scund, cu «Refuz», «Acceptă tot» și «Preferințe» pe un rând; «Refuz» are aceeași mărime și culoare ca «Acceptă tot». | Esențial | de verificat în luna de probă |
| 5 | Într-o fereastră privată, conectat cu un cont de client obișnuit, deschide `http://localhost:3000/admin/continut/pagini-legale`. Rezultat: ajungi la contul de client, nu la paginile legale. (Rolul «Administrator», care vede și scrie ciorne dar nu publică, e acoperit de testele automate.) | Esențial | de verificat în luna de probă |
| 6 | Cu varianta cu build de producție: pune un produs în coș, mergi până la ultimul pas, schimbă-i prețul în administrare, apoi plasează. Rezultat: «Coșul are produse care cer o decizie. Revino în coș și verifică-le.», nu «Nu am putut plasa comanda». | Dacă ai timp | de verificat în luna de probă |
| 7 | «Pagini legale» → «Politica de cookie-uri»: generează, scrie un text scurt, revizuiește, publică. Rezultat: în fereastră privată bannerul are legătura «Politica de cookie-uri», iar subsolul o arată; înainte de publicare legătura lipsea. | Dacă ai timp | de verificat în luna de probă |
| 8 | «Politica de retur»: generează; în text înlocuiește locurile «[de completat: …]» sau șterge rândurile lor, dar păstrează titlul «Formular de retragere»; revizuiește, publică, deschide `/politica-de-retur`, apasă «Imprimă». Rezultat: în previzualizarea de tipărire apare doar formularul. | Dacă ai timp | de verificat în luna de probă |
| 9 | Într-o ciornă lasă un loc «[de completat: …]», revizuiește și încearcă să publici. Rezultat: refuz cu numele locului necompletat. Schimbă apoi o literă și salvează: marcajul «revizuit juridic» dispare. | Dacă ai timp | de verificat în luna de probă |
| 10 | Pe o ciornă apasă «Previzualizează», apoi copiază adresa filei noi într-o fereastră privată. Rezultat: pagina de autentificare, fără text. | Dacă ai timp | de verificat în luna de probă |
| 11 | Deschide `/anpc-sal-sol` înainte să publici pagina, apoi `/sitemap.xml`. Rezultat: «În curs de redactare»; în sitemap apar doar paginile legale publicate. | Dacă ai timp | de verificat în luna de probă |
| 12 | După publicarea politicii de confidențialitate: deschide `/contact` și un produs epuizat. Rezultat: sub bifa de la contact apare «Citește Politica de confidențialitate», iar la «Anunță-mă când revine» legătura «Politica de confidențialitate». | Dacă ai timp | de verificat în luna de probă |
| 13 | «Setări» → «Firmă»: schimbă telefonul și salvează; deschide «Pagini legale» → o pagină cu ciornă generată sau publicată din generator. Rezultat: «Datele firmei s-au schimbat după ultima generare: …». | Dacă ai timp | de verificat în luna de probă |
| 14 | Deschide pe rând «Pagini legale», o pagină cu ciornă și dialogul de publicare pe o fereastră îngustă cât un telefon, în tema deschisă și închisă. Rezultat: fără derulare laterală, butoanele ușor de apăsat. | Dacă ai timp | de verificat în luna de probă |

## Faza 16c — Blog, FAQ, bannere, colecții și contact

**Pornire:** oprește serverul de dezvoltare (Ctrl+C); `npm.cmd run db:backup`; `cd X:\360\magazin\packages\db`; `npm.cmd run db:deploy` (patru migrații: `20261202180000_cms_banners`, `20261202210000_blog`, `20261202220000_faq`, `20261202230000_contact_messages`); `cd X:\360\magazin`; `npm.cmd run db:seed` (permisiunile noi pentru mesajele de contact); `npm.cmd run dev:web`. Adresa: `http://localhost:3000`. Contul: proprietarul magazinului.

Varianta cu build de producție (în locul serverului de dezvoltare), din `X:\360\magazin`: `$env:NEXT_DIST_DIR=".next-verificare"`, `npm.cmd run build:web`, `node scripts/in.mjs apps/web node_modules/next/dist/bin/next start --port 3000`; într-o a doua fereastră `npm.cmd run worker`. La final: Ctrl+C în ambele, șterge `apps\web\.next-verificare`, apoi `git restore apps/web/tsconfig.json apps/web/next-env.d.ts`.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | «Conținut» → «Bannere» → «Banner nou»: nume „Anunț de probă”, loc «Bara de anunț», text „Livrare gratuită azi”, «Începe la» = ora de acum plus 3 minute, «Se termină la» = ora de acum plus 6 minute, «Creează bannerul». Într-o fereastră privată deschide `http://localhost:3000`, apoi reîncarcă după fiecare prag (cel mult un minut întârziere). Rezultat: înainte de start anunțul nu se vede; în interval se vede sus; după sfârșit dispare. | Esențial | de verificat în luna de probă |
| 2 | Cu blogul pornit (`npm.cmd run dev:flag -- blog on`): «Conținut» → «Blog» → «Articol nou», titlu „Articol de probă”, «Creează ciorna», scrie un text, «Programează» pentru ora de acum plus 3 minute. În fereastra privată deschide `/blog` și `/blog/articol-de-proba`. Rezultat: înainte de oră articolul lipsește din listă și adresa lui dă «pagină de negăsit»; după oră (cel mult un minut) apare în ambele. | Esențial | de verificat în luna de probă |
| 3 | `npm.cmd run dev:flag -- blog off`, apoi reîncarcă `/blog` și adresa articolului. Rezultat: «pagină de negăsit», iar «Blog» dispare din meniul «Conținut» din administrare. (Repornește-l cu `on` pentru pașii care urmează.) | Esențial | de verificat în luna de probă |
| 4 | În fereastra privată deschide `/contact`, completează numele, emailul și mesajul, bifează acordul, așteaptă câteva secunde, «Trimite mesajul». În administrare: «Conținut» → «Mesaje de contact». Apoi, în altă fereastră privată, conectat cu un cont de client obișnuit, deschide `http://localhost:3000/admin/continut/mesaje`. Rezultat: formularul spune «Mesajul a fost trimis. Mulțumim!»; mesajul apare «Nou» în căsuță; contul de client nu ajunge la căsuță. (Rolul «Editor de conținut», care vede conținutul dar nu mesajele, e acoperit de testele automate.) | Esențial | de verificat în luna de probă |
| 5 | Robotul: în fereastra privată, pe `/contact`, deschide consola browserului (F12) și rulează `document.querySelector('[data-contact-form] input[name=website]').value = 'robot'`, completează formularul și trimite-l. Rezultat: formularul spune că mesajul a fost trimis, dar în căsuță nu apare în nicio vedere, nici la «Spam». | Esențial | de verificat în luna de probă |
| 6 | «Catalog» → «Colecții» → «Colecție nouă», atașează 3 produse, schimbă ordinea cu săgețile, «Salvează», «Vezi în magazin». Rezultat: pagina colecției arată produsele în ordinea aleasă (la sortarea «Recomandate»). | Dacă ai timp | de verificat în luna de probă |
| 7 | «Bannere» → «Banner nou» pe «Deasupra paginii de start», cu o imagine din «Media» și un titlu. Pagina de start îl arată. În «Media» încearcă să ștergi imaginea. Rezultat: refuz «Fișierul este folosit» cu legătura spre banner; la fel pentru coperta sau o imagine dintr-un articol. | Dacă ai timp | de verificat în luna de probă |
| 8 | Două bannere active pe același loc, cu priorități 10 și 20. Rezultat: se vede doar cel cu 20; după ce îl dezactivezi din listă, apare celălalt. | Dacă ai timp | de verificat în luna de probă |
| 9 | `npm.cmd run dev:flag -- faq on`. «Conținut» → «Întrebări frecvente»: o categorie „Livrare”, trei întrebări (una lăsată «Ciornă»). Deschide `/intrebari-frecvente` și umblă cu Tab și Enter. Rezultat: doar cele publicate, grupate, cu răspunsul închis până îl deschizi. Apoi `npm.cmd run dev:flag -- faq off`: pagina dă «de negăsit». | Dacă ai timp | de verificat în luna de probă |
| 10 | Trimite din `/contact` un mesaj cu trei adrese web în text. Rezultat: formularul arată la fel ca de obicei, mesajul apare doar la vederea «Spam». | Dacă ai timp | de verificat în luna de probă |
| 11 | Deschide un mesaj, «Marchează rezolvat», apoi «Mută la spam». Trimite două mesaje de pe aceeași adresă, deschide unul și apasă «Șterge toate mesajele acestui email». Rezultat: dispar doar mesajele de pe acea adresă, după confirmare. | Dacă ai timp | de verificat în luna de probă |
| 12 | «Setări» → «Firmă»: completează telefonul, adresa și «Programul de contact», pune păstrarea 400 de zile, «Salvează», deschide `/contact`. Rezultat: datele completate (ce e gol lipsește), legătura «Deschide în Google Maps», iar textul de lângă bifă spune «400 de zile». Pune la loc 365. | Dacă ai timp | de verificat în luna de probă |
| 13 | Dacă ai destinatari interni și SMTP configurate («Setări» → «Email», în dezvoltare Mailpit): trimite un mesaj din `/contact`. Rezultat: în cel mult jumătate de minut sosește «Mesaj nou din formularul de contact» cu numele, emailul și textul; cine a scris nu primește nimic. | Dacă ai timp | de verificat în luna de probă |
| 14 | Îngustează fereastra cât un telefon și deschide «Bannere», «Blog», «Întrebări frecvente», «Mesaje de contact», `/blog`, `/intrebari-frecvente` și `/contact`. Rezultat: fără derulare laterală. | Dacă ai timp | de verificat în luna de probă |
| 15 | «Catalog» → «Produse» → un produs → «Variante» → «Editează varianta …»: la «Greutate (grame)» scrie 1500, «Salvează varianta», redeschide varianta. Rezultat: greutatea 1500 rămâne. Cu „1500,5” apare eroare la câmp; cu câmpul gol se salvează fără greutate. | Dacă ai timp | de verificat în luna de probă |

## Faza 16b — Șabloane de pagină, previzualizarea ciornei, blocuri salvate și produse alese manual

**Pornire:** oprește serverul de dezvoltare (Ctrl+C); `npm.cmd run db:backup`; `cd X:\360\magazin\packages\db`; `npm.cmd run db:deploy` (migrația nouă `20261202150000_cms_block_presets`, doar două tabele noi); `cd X:\360\magazin`; `npm.cmd run dev:web`. Adresa: `http://localhost:3000`. Contul: proprietarul magazinului.

Varianta cu build de producție (în locul serverului de dezvoltare), din `X:\360\magazin`: `$env:NEXT_DIST_DIR=".next-verificare"`, `npm.cmd run build:web`, `node scripts/in.mjs apps/web node_modules/next/dist/bin/next start --port 3000`; într-o a doua fereastră `npm.cmd run worker`. La final: Ctrl+C în ambele, șterge `apps\web\.next-verificare`, apoi `git restore apps/web/tsconfig.json apps/web/next-env.d.ts`.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | «Conținut» → «Pagini» → «Pagină nouă»: titlu „Catalogul nostru”, adresă „catalogul-nostru”, alege «Catalog», «Creează ciorna». Rezultat: editorul cu 5 blocuri: Produse, Produse, Categorii evidențiate, Bandă de beneficii, Mărci. | Dacă ai timp | de verificat în luna de probă |
| 2 | Deschide `http://localhost:3000` într-o fereastră privată. În editorul «Pagina de start» (dacă ai pus text sau imagine în blocul Hero și vrei să le păstrezi, apasă întâi «Salvează ca bloc salvat» pe el) apasă «Aplică un șablon», alege «Accent pe imagine», apoi «Înlocuiește blocurile». Rezultat: dialogul spune câte blocuri se înlocuiesc; apare «Șablonul «Accent pe imagine» a fost aplicat în ciornă. Publicul nu s-a schimbat.»; fereastra privată, reîncărcată, arată pagina veche. | Esențial | de verificat în luna de probă |
| 3 | Apasă «Publică». Rezultat: fereastra privată arată «Campanie de sezon». (Ca să revii la compoziția de la instalare: «Aplică un șablon» → «Clasic» → «Publică».) | Dacă ai timp | de verificat în luna de probă |
| 4 | În editorul «Catalogul nostru» apasă «Previzualizează ciorna». Rezultat: filă nouă cu pagina și banda «Previzualizare — conținut nepublicat», fără bannerul de cookie-uri. | Dacă ai timp | de verificat în luna de probă |
| 5 | Copiază adresa acelei file într-o fereastră privată nouă. Rezultat: pagina de autentificare, fără conținutul ciornei. | Esențial | de verificat în luna de probă |
| 6 | În editor schimbă «Titlu» (sus, în «Setările paginii») fără să salvezi. Rezultat: «Previzualizează ciorna» e dezactivat și scrie «Salvează ciorna ca să vezi modificările.» | Dacă ai timp | de verificat în luna de probă |
| 7 | «Salvează ciorna», apoi «Previzualizează ciorna». Rezultat: fila nouă arată titlul nou. | Dacă ai timp | de verificat în luna de probă |
| 8 | Adaugă un bloc «Text liber», scrie „Livrăm în toată țara.”, apasă «Salvează ca bloc salvat», numele „Livrare”. Pe pagina «Despre noi» (sau o pagină nouă): «Inserează bloc salvat» → «Inserează» lângă „Livrare”, schimbă textul copiei, «Salvează ciorna». «Conținut» → «Blocuri salvate». Rezultat: „Livrare” arată textul vechi. | Dacă ai timp | de verificat în luna de probă |
| 9 | Încarcă o fotografie nouă în «Media». Pe o pagină adaugă «Text cu imagine», alege fotografia, completează titlul și textul alternativ, «Salvează ca bloc salvat» cu numele „Poză”, apoi șterge blocul din pagină. În «Media» încearcă să ștergi fotografia. Rezultat: refuz «Fișierul este folosit» cu legătura «Bloc salvat: Poză». După ce ștergi „Poză” din «Blocuri salvate», fotografia se poate șterge. | Esențial | de verificat în luna de probă |
| 10 | Pe «Despre noi» adaugă blocul «Produse», «Sursa produselor» → «Alese manual», caută un cuvânt din numele produselor, «Adaugă» la 3 produse care în magazin apar «În stoc» sau «La comandă», schimbă ordinea cu săgețile (sau prin tragere), «Publică», deschide pagina. Rezultat: cele 3 produse, în ordinea aleasă. | Dacă ai timp | de verificat în luna de probă |
| 11 | Trece unul dintre ele în ciornă din «Catalog» → «Produse», apoi reîncarcă pagina publică. Rezultat: produsul lipsește, celelalte rămân; în editor apare la el «Nu se vede în magazin». | Esențial | de verificat în luna de probă |
| 12 | Îngustează fereastra cât un telefon și deschide «Blocuri salvate», «Pagină nouă» și editorul unei pagini. Rezultat: fără derulare laterală; pe cardul unui bloc ștergerea stă în colțul din dreapta-sus. | Dacă ai timp | de verificat în luna de probă |
| 13 | Într-o fereastră privată, conectat cu un cont de client obișnuit, deschide `http://localhost:3000/admin/continut/pagini` și adresa previzualizării. Rezultat: ajungi la contul de client, nu la pagini și nu la previzualizare. | Esențial | de verificat în luna de probă |

## Faza 16a — Pagini, homepage din blocuri și meniuri

**Pornire:** oprește și repornește serverul de dezvoltare (nucleul s-a schimbat), apoi din `packages\db` `npm.cmd run db:deploy` (migrația nouă `20261202120000_cms_pages_menus`), apoi din rădăcina proiectului `npm.cmd run db:seed`. Adresa: `http://localhost:3000`. Contul: proprietarul magazinului.

Varianta cu build de producție (în locul serverului de dezvoltare), din `X:\360\magazin`: `$env:NEXT_DIST_DIR=".next-verificare"`, `npm.cmd run build:web`, `node scripts/in.mjs apps/web node_modules/next/dist/bin/next start --port 3000`; într-o a doua fereastră `npm.cmd run worker`. La final: Ctrl+C în ambele, șterge `apps\web\.next-verificare`, apoi `git restore apps/web/tsconfig.json apps/web/next-env.d.ts`.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | Deschide `http://localhost:3000` într-o fereastră privată. Rezultat: pagina de start arată ca înainte (titlul mare, banda cu 4 beneficii, categorii, produse recomandate, mărci). În subsol rămân doar «Termeni și condiții» și «Politica de confidențialitate»; coloana «Informații» lipsește (e goală). | Dacă ai timp | de verificat în luna de probă |
| 2 | În fereastra obișnuită, conectat ca proprietar: meniul din stânga «Conținut» → «Pagini» → «Pagina de start». În blocul «1. Hero» scrie în «Titlu» „Piscine pentru acasă” și apasă «Salvează ciorna». Rezultat: «Ciorna a fost salvată.» și «Ciornă cu modificări nepublicate»; fereastra privată, reîncărcată, arată titlul vechi. | Esențial | de verificat în luna de probă |
| 3 | Apasă «Publică». Rezultat: «Pagina a fost publicată.»; fereastra privată arată titlul nou. | Dacă ai timp | de verificat în luna de probă |
| 4 | Meniul «Media» → «Alege fișiere» → `local-data\foto-hero\piscina-exterior.webp`, așteaptă «Gata». Înapoi în «Pagina de start», blocul Hero → «Alege imaginea» → alege fotografia → «Alege 1 imagine», completează «Text alternativ (obligatoriu)», apasă «Publică». Rezultat: pe calculator imaginea apare în dreapta titlului; pe telefon (sau fereastră îngustă), sub titlu și buton. | Dacă ai timp | de verificat în luna de probă |
| 5 | La blocul «1. Hero» apasă «Mută jos», apoi «Publică». Rezultat: pe pagina de start banda de beneficii e deasupra titlului. Revino cu «Mută sus» și «Publică». | Dacă ai timp | de verificat în luna de probă |
| 6 | «Conținut» → «Pagini» → «Pagină nouă»: «Titlu» „Despre noi” (adresa se propune `despre-noi`) → «Creează ciorna». La «Tip de bloc» alege «Text liber» → «Adaugă bloc», scrie o frază → «Salvează ciorna». Deschide `http://localhost:3000/despre-noi`. Rezultat: pagina nu e găsită. | Esențial | de verificat în luna de probă |
| 7 | Apasă «Publică» și reîncarcă `/despre-noi`. Rezultat: se văd titlul și fraza. | Dacă ai timp | de verificat în luna de probă |
| 8 | «Conținut» → «Meniuri», la «Subsol: Informații» → «Adaugă element», «Tip de legătură» «Pagină» → «Alege ținta» → «Despre noi» → «Salvează meniurile». Rezultat: «Meniurile au fost salvate.»; în subsolul magazinului apare coloana «Informații» cu «Despre noi». | Dacă ai timp | de verificat în luna de probă |
| 9 | «Pagină nouă» cu «Adresă» `cos` → «Creează ciorna». Rezultat: refuz, «Adresa «/cos» este folosită de magazin…». | Dacă ai timp | de verificat în luna de probă |
| 10 | «Media» → deschide fotografia → «Șterge…» → «Șterge definitiv». Rezultat: «Fișierul este folosit», cu legătură spre «Pagina de start»; fotografia rămâne. | Esențial | de verificat în luna de probă |
| 11 | Deschide `http://localhost:3000/sitemap.xml` (Ctrl+F5). Rezultat: conține `/despre-noi`. | Dacă ai timp | de verificat în luna de probă |
| 12 | În «Despre noi» apasă «Retrage din publicare» și confirmă. Rezultat: `/despre-noi` nu mai e găsită, legătura dispare din subsol, în «Meniuri» apare «țintă lipsă», iar `/sitemap.xml` (Ctrl+F5) nu o mai conține. | Esențial | de verificat în luna de probă |
| 13 | Într-o altă fereastră privată creează un cont nou de client la `/inregistrare`, apoi deschide `/admin/continut/pagini`. Rezultat: ești trimis în afara administrării; ecranul «Pagini» nu se vede. | Esențial | de verificat în luna de probă |
