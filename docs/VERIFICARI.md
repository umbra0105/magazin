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

## Faza 16c — Blog, FAQ, bannere, colecții și contact

**Pornire:** se completează la finalul fazei, odată cu pașii.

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
