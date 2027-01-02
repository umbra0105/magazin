# Registrul verificărilor manuale

Toți pașii de verificare manuală ai fazelor, ca să poată fi reluați în luna de probă. O secțiune pe fază, cu cea mai nouă prima.
La finalul fiecărei faze, pașii din raportul 🏁 se trec aici, înainte de `verify:full`.

- **Importanță:** `Esențial` = cel mult 5 pași pe fază, care pot ascunde o problemă gravă (bani, date personale, conținut
  nepublicat, drepturi); `Dacă ai timp` = restul.
- **Stare:** `de verificat în luna de probă` | `verificat` | `problemă: <referință în FINISAJE>`.
- Pașii se fac în ordine: unii folosesc ce au creat cei dinainte.

## Mini-faza `reparatii-proba` — Defectele găsite de proba cap-coadă

Pașii 1–3 se fac pe un magazin fără curier legat (la tine, serverul de dezvoltare pornit fără `ECOM_DEMO_SHIPPING`), cu un produs fizic activ.

| # | Pas | Importanță | Stare |
| - | --- | --- | --- |
| 1 | Fără tarife în «Setări» → «Zone de livrare»: pune produsul în coș, mergi la finalizare și completează adresa. Rezultat: «Livrarea nu e disponibilă momentan, contactează-ne.», cu legătura «Mergi la pagina de contact»; nicio livrare «DEMO»; comanda cu livrare nu se poate trimite (ridicarea de la sediu, dacă e pornită, rămâne). | Esențial | de verificat în luna de probă |
| 2 | «Acasă» în administrare. Rezultat: cardul «Tarife de livrare» spune «Lipsesc», cu legătură spre «Zone de livrare». | Esențial | de verificat în luna de probă |
| 3 | Adaugă tarifele pentru toate județele și reia pasul 1. Rezultat: apare livrarea cu prețul tău, iar cardul din «Acasă» dispare. | Esențial | de verificat în luna de probă |
| 4 | Trimite o comandă cu ramburs. Rezultat: pagina de confirmare nu spune că emailul nu se trimite. | Dacă ai timp | de verificat în luna de probă |
| 5 | În căutarea din antet scrie un cuvânt, apasă Escape, apoi Enter. Rezultat: textul rămâne în câmp și se deschid rezultatele pentru el. | Dacă ai timp | de verificat în luna de probă |
| 6 | Anulează din administrare comanda de la pasul 4, cu un motiv. Rezultat: în «Cronologie» apare «Motivul anulării: …»; în contul clientului nu apare motivul. | Dacă ai timp | de verificat în luna de probă |

## Mini-faza `proba-vps` — Proba automată pe magazinul instalat

Pe calculatorul tău, după instalarea pe server și după copia de siguranță. Pașii detaliați sunt și în raportul probei.

| # | Pas | Importanță | Stare |
| - | --- | --- | --- |
| 1 | `npm.cmd run proba:vps -- --init`, apoi completează `local-data\proba-vps\config.env` cu adresa de probă și contul de probă (rol «Admin», invitat din «Setări» → «Utilizatori») creat DUPĂ copia de siguranță. Rezultat: fișierul există și nu apare în `git status`. | Esențial | de verificat în luna de probă |
| 2 | `npm.cmd run proba:vps -- --server https://domeniul-tău --instalare-de-proba`. Rezultat: la final scrie câte probe au trecut, au picat și au fost sărite, și unde e raportul. | Esențial | de verificat în luna de probă |
| 3 | Deschide raportul (fișierul `.html` din `local-data\proba-vps`). Fă pașii manuali din listă; ce pică se notează. | Esențial | de verificat în luna de probă |
| 4 | Restaurează copia de siguranță făcută înainte de probă. Rezultat: produsele și comenzile probei au dispărut, contul de probă nu mai există. | Esențial | de verificat în luna de probă |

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

## Mini-faza `neutru-oferte` — Plata ofertelor și exemplele neutre

**Pornire:** oprește serverul de dezvoltare și workerul, apoi din rădăcină `npm.cmd run db:backup`, `npm.cmd run db:deploy` (faza asta nu are migrare; comanda aplică doar ce a mai rămas de la versiunile dinainte) și `npm.cmd run dev:web`; în alt terminal `npm.cmd run worker`. Contul: proprietarul magazinului.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | **Oferta al cărei preț se schimbă.** Alege un produs oarecare. «Comenzi» → «Oferte de plată» → «Ofertă nouă», cu o bucată din el, plata cu cardul; deschide linkul ofertei într-o fereastră privată și completează ce cere, fără să plătești încă. În administrare schimbă prețul produsului și salvează, apoi în fereastra privată apasă butonul de plată. Rezultat: clientul vede că oferta nu mai este disponibilă, nu o eroare generală; în administrare oferta nu mai poate fi plătită, iar la clopoțel apare «O ofertă nu mai poate fi plătită». Nu se creează nicio comandă. | Esențial | de verificat în luna de probă |
| 2 | «Magazinul meu» → «Aspect» (`/admin/setari/aspect`). Rezultat: în previzualizare, meniul «Produse» din antet și coloana «Magazin» din subsol au «Categoria A» … «Categoria E». | Dacă ai timp | de verificat în luna de probă |
| 3 | «Setări» → «Șabloane email», deschide previzualizarea unui șablon de comandă. Rezultat: produsele din probă se numesc «Produs exemplu 1» și «Produs exemplu 2». | Dacă ai timp | de verificat în luna de probă |
| 4 | «Produse» → «Import produse» → «Șablon CSV». Deschide fișierul cu dublu-click în Excel. Rezultat: coloanele sunt separate, diacriticele sunt corecte (de exemplu «Preț», nu «PreÈ›»), iar rândurile de exemplu au codurile «PRODUS-001», «PRODUS-002» și marca «Marca Exemplu». | Dacă ai timp | de verificat în luna de probă |

## Mini-faza `exemplu-neutru` — Exemplul din previzualizarea «Aspect»

**Pornire:** oprește serverul de dezvoltare și workerul, apoi din rădăcină `npm.cmd run db:backup`, `npm.cmd run db:deploy` (faza asta nu are migrare; comanda aplică doar ce a mai rămas de la versiunile dinainte) și `npm.cmd run dev:web`; în alt terminal `npm.cmd run worker`. Contul: proprietarul magazinului.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | «Magazinul meu» → «Aspect» (`/admin/setari/aspect`). Rezultat: în previzualizare titlul este «Magazinul tău, pregătit pentru fiecare client.», sub el «Produse alese cu grijă, livrate la tine acasă.», iar cardurile sunt «Produs de exemplu A» (129 lei) și «Produs de exemplu B» (89 lei). Magazinul văzut de clienți nu se schimbă. | Dacă ai timp | de verificat în luna de probă |

## Mini-faza `finisaje-e` — Erorile de la încărcarea paginilor

**Pornire:** oprește serverul de dezvoltare și workerul, apoi din rădăcină `npm.cmd run db:backup`, `npm.cmd run db:deploy` (faza asta nu are migrare; comanda aplică doar ce a mai rămas de la versiunile dinainte) și `npm.cmd run dev:web`; în alt terminal `npm.cmd run worker`. Contul: proprietarul magazinului. Pe PC-ul de dezvoltare serverul și browserul au același fus orar, deci eroarea veche nu se vede aici; pașii verifică doar că nimic nu s-a stricat.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | «Produse»: apasă F12 (fila «Console»), apoi F5. Rezultat: nicio eroare roșie, iar coloana «Actualizat» (pe ecran lat) arată datele. | Dacă ai timp | de verificat în luna de probă |
| 2 | La instalarea pe server, în asistent, la pasul «Aspect»: apasă F5, alege un aspect și apasă «Continuă». Rezultat: pasul se reîncarcă fără eroare în consolă, previzualizarea apare deasupra butonului, iar asistentul trece la «Email». | Esențial | de verificat la instalare |
| 3 | Pe server, după o actualizare: «Setări» → «Actualizări». Rezultat: orele din istoric sunt ora României. | Dacă ai timp | de verificat la instalare |

## Mini-faza `finisaje-d` — Formularele din asistentul de instalare și din administrare

**Pornire:** oprește serverul de dezvoltare și workerul, apoi din rădăcină `npm.cmd run db:backup`, `npm.cmd run db:deploy` (faza asta nu are migrare; comanda aplică doar ce a mai rămas de la versiunile dinainte) și `npm.cmd run dev:web`; în alt terminal `npm.cmd run worker`. Contul: proprietarul magazinului.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | «Produse» → «Produs nou»: apasă F5 și încearcă să scrii imediat în «Titlu». Rezultat: câmpurile stau estompate o clipă, apoi primesc textul; ce ai scris rămâne. | Esențial | de verificat în luna de probă |
| 2 | «Setări» → «Email»: apasă F5, apoi salvează formularul. Rezultat: se salvează ca până acum, iar în adresa paginii nu apare nimic. | Esențial | de verificat în luna de probă |
| 3 | La instalarea pe server, în asistent: la pasul cu parola proprietarului, în adresa paginii rămâne doar `/install`, fără parolă. | Esențial | de verificat la instalare |

## Mini-faza `finisaje-c` — Formularul de contact și construirea incompletă

**Pornire:** oprește serverul de dezvoltare și workerul, apoi din rădăcină `npm.cmd run db:backup`, `npm.cmd run db:deploy` (faza asta nu are migrare; comanda aplică doar ce a mai rămas de la versiunile dinainte) și `npm.cmd run dev:web`; în alt terminal `npm.cmd run worker`. Contul: proprietarul magazinului.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | Deschide `/contact` într-o filă nouă, completează și trimite. Rezultat: «mesajul a fost trimis», iar în adresa paginii nu apare nimic din ce ai scris. | Esențial | de verificat în luna de probă |
| 2 | «Produse» → «Import NIR» și «Stoc» → «Ajustează stoc» se deschid. Rezultat: fără eroare. | Dacă ai timp | de verificat în luna de probă |

## Mini-faza `finisaje-b` — Finisajele dinainte de LIVE

**Pornire:** oprește serverul de dezvoltare și workerul, apoi din rădăcină `npm.cmd run db:migrate` (o migrare: trei coloane pe conturi) și `npm.cmd run dev:web`; în alt terminal `npm.cmd run worker`. Contul: proprietarul magazinului și un client.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | Într-o fereastră privată: «Creează cont», fără bifă. Rezultat: mesaj sub bifă, contul nu se creează; legăturile deschid Termenii și Politica în filă nouă. Bifezi și creezi contul. | Esențial | de verificat în luna de probă |
| 2 | Parola uitată: cere linkul de două ori, deschide-l pe PRIMUL și pune o parolă nouă. Rezultat: link nevalid; al doilea merge, iar după el niciunul. | Esențial | de verificat în luna de probă |
| 3 | «Setări» → «Funcții»: «Cereri de instalare» oprită; comandă un produs fizic. Rezultat: la «Finalizare» nu apare bifa de instalare. Pornită: apare și se salvează pe comandă. | Esențial | de verificat în luna de probă |
| 4 | Autentificat ca un client, mergi la finalizare. Rezultat: emailul e completat și scrie cu ce cont comanzi, nu «Comanzi fără cont…». | Dacă ai timp | de verificat în luna de probă |
| 5 | Deschide o listă de produse, apoi în administrare pune un produs «Stoc epuizat»; în listă apasă «Adaugă în coș». Rezultat: motivul apare pe ecran, cu buton de închidere. | Dacă ai timp | de verificat în luna de probă |
| 6 | La un produs epuizat, «Anunță-mă când revine» merge ca înainte, iar adresa paginii nu primește emailul. | Dacă ai timp | de verificat în luna de probă |
| 7 | Din emailul de cerere de recenzie deschide linkul de dezabonare. Rezultat: un buton; abia după apăsare scrie «Gata». Merge și cu «Recenzii» oprită. | Esențial | de verificat în luna de probă |
| 8 | «Pagini legale» → pagina de retur: șterge titlul «Formular de retragere» din ciornă și «Publică». Rezultat: refuz cu mesaj; renunți la ciornă. | Dacă ai timp | de verificat în luna de probă |

## Mini-faza `finisaje-a` — Textele emailurilor și denumirile de pe factură

**Pornire:** oprește serverul de dezvoltare și workerul, apoi din rădăcină `npm.cmd run dev:web` (fără migrație). Contul: proprietarul magazinului.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | «Editor pe site» → «Antet, meniu, subsol și texte» → «Toate textele», «Zona»: «Emailuri: comenzi și plăți». Caută «Comanda ta», schimbă, «Publică». «Comenzi» → «Șabloane email» → confirmarea comenzii. Rezultat: previzualizarea arată textul tău. | Esențial | de verificat în luna de probă |
| 2 | În aceeași zonă caută «Formularul-model de retragere». Rezultat: niciun text (e cerut de lege și nu se schimbă). | Dacă ai timp | de verificat în luna de probă |
| 3 | Caută «Ridicare personală» în «Toate zonele», schimbă numele, «Publică», plasează o comandă de probă cu ridicare. Rezultat: numele nou apare la alegerea livrării, pe pagina comenzii și în emailul de confirmare. | Esențial | de verificat în luna de probă |
| 4 | Caută «Ramburs» în zona «Emailuri: comenzi și plăți», schimbă-l, «Publică», plasează o comandă cu ramburs. Rezultat: emailul are textul tău la «Metoda de plată». | Dacă ai timp | de verificat în luna de probă |
| 5 | «Setări» → «Facturare» → textele de pe factură: golește «Denumirea liniei de transport», «Salvează textele». Rezultat: câmpul revine la «Transport», fără mesaj de eroare. | Esențial | de verificat în luna de probă |

## Mini-faza `corectie-texte` — Textele rămase în cod și un contrast

**Pornire:** oprește serverul de dezvoltare și workerul, apoi din rădăcină `npm.cmd run dev:web` (fără migrație). Contul: proprietarul magazinului.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | «Editor pe site» → «Antet, meniu, subsol și texte» → «Toate textele»: caută «Cod invalid sau expirat», schimbă-l, «Publică». În magazin, la finalizarea comenzii, scrie un cod de voucher inventat. Rezultat: apare textul tău. | Esențial | de verificat în luna de probă |
| 2 | Caută «Transport paletizat», schimbă-l, «Publică». Rezultat: numele nou apare la alegerea livrării pentru un produs care pleacă pe palet și pe pagina comenzii plasate. | Esențial | de verificat în luna de probă |
| 3 | Cu tema «Piatră și apă» și politica de cookie-uri publicată, deschide magazinul într-o fereastră privată, pe telefon. Rezultat: legătura «Politica de cookie-uri» din bara de jos se citește clar. | Dacă ai timp | de verificat în luna de probă |
| 4 | Caută «punct»: textul «puncte» de fidelitate se poate schimba, cu formele lui (1 punct, 7 puncte, 37 de puncte). | Dacă ai timp | de verificat în luna de probă |

## Mini-faza `editor-magazin` — Meniul, antetul, subsolul, logo-ul și textele

**Pornire:** oprește serverul de dezvoltare și workerul; `npm.cmd run db:backup`; în `packages\db` rulează `npm.cmd run db:deploy` (migrația nouă `20261229200000_store_content`, doar o tabelă nouă); apoi, din rădăcină, `npm.cmd run dev:web`. Contul: proprietarul magazinului.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | «Magazinul meu» → «Editor pe site» → «Antet, meniu, subsol și texte». La «Pagina arătată» alege «Coșul», apasă «Coșul tău este gol», schimbă textul, «Aplică». Într-o fereastră privată deschide coșul. Rezultat: acolo e tot textul vechi. «Publică», reîncarcă: apare textul nou. | Esențial | de verificat în luna de probă |
| 2 | Fila «Meniuri»: adaugă o intrare în meniul din subsol, «Aplică meniul», «Publică». Rezultat: apare în magazin, pe ambele teme (schimbă tema în «Aspect» și revino). | Esențial | de verificat în luna de probă |
| 3 | Fila «Antet și subsol»: pune un logo, «Publică». Rezultat: apare în antetul magazinului; scoate-l și publică din nou: revine numele magazinului. | Esențial | de verificat în luna de probă |
| 4 | De pe telefon: schimbă un text din pagină (butonul «Unelte» deschide panoul) și publică. Rezultat: se vede în magazin; nu există derulare laterală. | Esențial | de verificat în luna de probă |
| 5 | În «Toate textele» caută «Retrageți-vă» și deschide-l. Rezultat: se vede textul și motivul pentru care nu se poate schimba; nu există câmp de scris. | Esențial | de verificat în luna de probă |
| 6 | Caută «Tot din», șterge `{categorie}` din text și apasă «Aplică». Rezultat: mesaj clar, textul nu se schimbă. | Dacă ai timp | de verificat în luna de probă |
| 7 | «Variante vechi» → încarcă varianta dinainte. Rezultat: ciorna o arată, magazinul rămâne neschimbat până la «Publică». | Dacă ai timp | de verificat în luna de probă |

## Mini-faza `editor-pagini` — Editarea direct pe pagină

**Pornire:** oprește serverul de dezvoltare și workerul; `npm.cmd run db:backup`; în `packages\db` rulează `npm.cmd run db:deploy` (migrația nouă `20261229090000_page_editor`, doar o tabelă nouă); apoi, din rădăcină, `npm.cmd run dev:web`. Contul: proprietarul magazinului.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | «Magazinul meu» → «Editor pe site» → «Pagina de start». Apasă titlul mare, schimbă-l, «Aplică». Într-o fereastră privată deschide magazinul. Rezultat: acolo e tot titlul vechi. Apasă «Publică» și reîncarcă fereastra privată: apare titlul nou. | Esențial | de verificat în luna de probă |
| 2 | Adaugă o secțiune «Text cu imagine», pune o fotografie, «Publică»; apoi schimb-o și «Publică» din nou. «Variante vechi» → încarcă varianta dinainte. Rezultat: pagina în lucru arată fotografia veche, magazinul pe cea nouă, până apeși «Publică». | Esențial | de verificat în luna de probă |
| 3 | De pe telefon (sau o fereastră îngustă), în editor: schimbă un text, mută și ascunde o secțiune, «Publică». Rezultat: se vede în magazin așa; nu există derulare laterală. | Esențial | de verificat în luna de probă |
| 4 | «Editor pe site» → «Deschide magazinul în mod editare», mergi pe o pagină de conținut și apasă «Editează pagina». Rezultat: ajungi la editorul acelei pagini. «Ieși» scoate butonul; într-o fereastră privată nu apare niciodată. | Esențial | de verificat în luna de probă |
| 5 | În editor apasă subsolul, apoi un produs de pe pagina de start. Rezultat: panoul spune de unde se schimbă, cu legătură; elementele legale din subsol nu au buton de ștergere. | Dacă ai timp | de verificat în luna de probă |
| 6 | Deschide aceeași pagină în două ferestre, schimbă în prima, apoi în a doua. Rezultat: a doua spune că pagina a fost schimbată între timp și cere reîncărcarea; prima rămâne. | Dacă ai timp | de verificat în luna de probă |

## Mini-faza `admin-ecrane` — Designul nou al adminului, partea 3 (restul ecranelor)

**Pornire:** oprește serverul de dezvoltare; `npm.cmd run db:backup`; în `packages\db` rulează `npm.cmd run db:deploy` (faza asta nu aduce nicio migrare); apoi `npm.cmd run dev:web`. Contul: proprietarul magazinului. Pașii 1–4 se fac pe telefon.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | «Produse»: atinge un produs și schimbă prețul din panoul de jos. Rezultat: prețul se salvează ca pe calculator și apare în listă. | Esențial | de verificat în luna de probă |
| 2 | «Clienți»: atinge un client și schimbă-i grupul din panou. Rezultat: grupul nou apare în listă; cu un cont fără dreptul acesta, butonul nu există. | Esențial | de verificat în luna de probă |
| 3 | «Setări» → «Firma»: deschide secțiunea de contact, scrie «abc» la email, închide secțiunea, apasă «Salvează». Rezultat: secțiunea se deschide singură, cursorul e pe câmpul greșit, restul câmpurilor sunt cum le-ai lăsat. | Esențial | de verificat în luna de probă |
| 4 | «Produse» → «Selectează», bifează două produse, apoi «⋯» → «Exportă…». Rezultat: fișierul descărcat are doar cele două produse; deschis cu dublu-click în Excel are coloane separate și diacritice corecte («Preț», «Adresă»). | Dacă ai timp | de verificat în luna de probă |
| 5 | Pe calculator: «Magazinul meu» → «Încărcare conținut». Rezultat: e ecranul de încărcare a pachetului de conținut, care nu mai stă în «Aspect». | Dacă ai timp | de verificat în luna de probă |

## Mini-faza `admin-panou-comenzi` — Designul nou al adminului, partea 2 (Acasă și Comenzi)

**Pornire:** oprește serverul de dezvoltare; `npm.cmd run db:backup`; în `packages\db` rulează `npm.cmd run db:deploy` (faza asta nu aduce nicio migrare); apoi `npm.cmd run dev:web`. Contul: proprietarul magazinului.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | Deschide «Acasă» și apasă pe rând cele trei cifre din «De rezolvat acum» legate de comenzi. Rezultat: lista care se deschide are în titlu aceeași cifră. | Esențial | de verificat în luna de probă |
| 2 | «Comenzi» → «Tablă»: ia o comandă plătită sau cu ramburs și apasă butonul de pe fișă. Rezultat: se întâmplă același lucru ca din pagina comenzii (cu aceeași confirmare), iar fișa trece în coloana următoare. | Esențial | de verificat în luna de probă |
| 3 | Intră cu un cont care nu are voie la sume sau la date personale (de exemplu «Depozit» sau «Contabil») și deschide «Acasă» și «Comenzi». Rezultat: nu vezi nimic în plus față de lista de dinainte. | Esențial | de verificat în luna de probă |
| 4 | Pe telefon, «Comenzi»: atinge o comandă, apoi «Deschide comanda»; înapoi, «Selectează», bifează două comenzi. Rezultat: acțiunile din panou se potrivesc cu starea comenzii; lista nu derulează lateral. | Esențial | de verificat în luna de probă |
| 5 | Pe calculator alege «Tabel», închide browserul și deschide din nou «Comenzi». Rezultat: rămâne «Tabel»; căutarea, filtrele, vederile salvate și exportul merg ca înainte. | Dacă ai timp | de verificat în luna de probă |

## Mini-faza `admin-temelie` — Designul nou al adminului, partea 1

**Pornire:** oprește serverul de dezvoltare; `npm.cmd run db:backup`; în `packages\db` rulează `npm.cmd run db:deploy` (faza asta nu aduce nicio migrare); apoi `npm.cmd run dev:web`. Contul: proprietarul magazinului.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | Deschide administrarea. Rezultat: culorile și colțurile sunt ale magazinului, iar meniul din stânga are 9 intrări: Acasă, Comenzi, Bani, Produse, Clienți, Promovare, Magazinul meu, Rapoarte, Setări. | Esențial | de verificat în luna de probă |
| 2 | «Magazinul meu» → «Aspect și temă»: schimbă culoarea de acțiune, «Salvează aspectul», apoi intră în «Acasă». Rezultat: butoanele și elementul curent din meniu au culoarea nouă. Pune apoi la loc culoarea de dinainte. | Esențial | de verificat în luna de probă |
| 3 | Apasă Ctrl K, scrie «facturi», apasă Enter. Rezultat: se deschide «Facturi». Scriind numele unui client, nu găsește nimic (caută doar ecrane). | Esențial | de verificat în luna de probă |
| 4 | Intră cu un cont «Suport clienți». Rezultat: nu apar «Produse», «Magazinul meu» și «Setări»; la «Clienți» apar și «Mesaje de contact». | Esențial | de verificat în luna de probă |
| 5 | Pe telefon: bara de jos (Acasă, Comenzi, Produse, Clienți, Meniu); «Meniu» deschide tot. Niciun ecran nu derulează lateral. Treci pe tema închisă: textul se citește. | Esențial | de verificat în luna de probă |

## Mini-faza `tema-piatra-apa` — Tema «Piatră și apă»

**Pornire:** oprește serverul de dezvoltare și workerul; `npm.cmd run db:backup`; în `packages\db` rulează `npm.cmd run db:deploy` (migrația nouă `20261227220000_theme_content`, doar adaugă); apoi `npm.cmd run dev:web` și, într-o a doua fereastră, `npm.cmd run worker`. Contul: proprietarul magazinului.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | «Magazinul meu» → «Aspect și temă» → «Tema»: «Piatră și apă» → «Salvează aspectul». Deschide magazinul, apoi pune la loc tema de dinainte. Rezultat: conținutul e același în ambele teme; tema de dinainte arată ca înainte. | Esențial | de verificat în luna de probă |
| 2 | «Funcții»: pornește «Lucrări». «Magazinul meu» → «Încărcare conținut»: alege `local-data\pachet-continut\piscine360-continut.zip`, «Verifică pachetul», citește ce se va întâmpla, «Încarcă pachetul». Rezultat: paginile și lucrările sunt ciorne; într-o fereastră privată magazinul nu arată nimic din ele. Încarcă fișierul încă o dată: «Nu e nimic de încărcat». | Esențial | de verificat în luna de probă |
| 3 | Din editorul paginii de start, «Previzualizează». Înlocuiește textele cu «[exemplu]» și cele 5 lucrări de probă cu ale tale, apoi «Publică» pagină cu pagină. | Esențial | de verificat în luna de probă |
| 4 | Cu tema «Piatră și apă», în subsol: «Retrageți-vă din contract aici», ANPC cu pictograma SAL, «Garanția legală». Rezultat: toate duc unde trebuie. | Esențial | de verificat în luna de probă |
| 5 | Pe telefon: prima pagină, o pagină de servicii, coșul. Butonul de pauză din antet oprește mișcarea; nu există derulare laterală. | Dacă ai timp | de verificat în luna de probă |
| 6 | În editorul unei pagini: ascunde o secțiune, mută un card mai sus, pune la un card o fotografie «înainte». Rezultat: magazinul arată la fel după «Publică». | Dacă ai timp | de verificat în luna de probă |
| 7 | «Aspect»: încarcă logo-ul pentru fond închis și schimbă o culoare a temei. Rezultat: antetul peste fotografie folosește logo-ul deschis; o culoare cu contrast prea mic e refuzată. | Dacă ai timp | de verificat în luna de probă |

## Mini-faza `lucrari` — Portofoliul «Lucrări»

**Pornire:** oprește serverul de dezvoltare și workerul, apoi `npm.cmd run db:backup`, în `packages\db` rulează `npm.cmd run db:deploy` (migrația nouă `20261227090000_portfolio`, doar tabele noi), apoi `npm.cmd run dev:web` și, într-o a doua fereastră, `npm.cmd run worker`. Contul: proprietarul magazinului.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | «Setări» → «Funcții» → pornește «Lucrări». «Magazinul meu» → «Lucrări» → «Lucrare nouă»: scrie un titlu, apasă «Creează ciorna», alege fotografia principală (încarcă una nouă din selector) și 2 fotografii în galerie, «Salvează», apoi «Publică» și «Vezi în magazin». Rezultat: pagina arată fotografiile și numai secțiunile completate. | Esențial | de verificat în luna de probă |
| 2 | Creează încă o lucrare și las-o ciornă. Într-o fereastră privată deschide `/lucrari` și adresa ciornei (`/lucrari/adresa`). Rezultat: ciorna lipsește din listă, iar adresa ei nu e găsită. | Esențial | de verificat în luna de probă |
| 3 | În «Imagini și fișiere» încearcă să ștergi fotografia principală a lucrării publicate. Rezultat: «Fișierul este folosit», cu legătura «Lucrare: …». | Esențial | de verificat în luna de probă |
| 4 | Pe pagina lucrării apasă «Vreau ceva asemănător». Rezultat: formularul de contact are deja titlul lucrării în mesaj; trimite-l și îl găsești în «Clienți» → «Mesaje de contact». | Dacă ai timp | de verificat în luna de probă |
| 5 | «Magazinul meu» → «Lucrări» → «Tipuri de lucrări»: adaugă un tip, alege-l la o lucrare și salvează. Pe `/lucrari` apare filtrul cu acel tip. | Dacă ai timp | de verificat în luna de probă |
| 6 | De pe telefon (sau o fereastră îngustă): completează etape, echipamente și o întrebare, mută-le cu săgețile, «Salvează». Rezultat: ordinea rămâne și pe pagina publică; nu există derulare laterală. | Dacă ai timp | de verificat în luna de probă |
| 7 | Schimbă adresa unei lucrări publicate și deschide adresa veche. Rezultat: ajungi la cea nouă. | Dacă ai timp | de verificat în luna de probă |
| 8 | «Magazinul meu» → «Meniuri»: adaugă în antet o legătură cu adresa `/lucrari`, salvează. Apoi oprește funcția «Lucrări». Rezultat: legătura dispare din meniu și `/lucrari` nu mai e găsită; după repornire revin, cu lucrările neschimbate. | Dacă ai timp | de verificat în luna de probă |

## Mini-faza `functii-optionale` — Pornirea și oprirea funcțiilor din administrare

**Pornire:** pe magazinul instalat (sau pe serverul de dezvoltare repornit, cu lucrătorul pornit). Contul: proprietarul. Fă pașii
cu voucher **înainte de a porni facturarea pe contul real**: «Marchează plătit» ar emite o factură adevărată pentru o comandă de
probă.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | «Setări» → «Funcții»: pornește «Blog» și deschide `/blog` într-o fereastră privată; oprește-l și reîncarcă. Rezultat: întâi pagina, apoi «Pagina nu a fost găsită». | Esențial | de verificat în luna de probă |
| 2 | Cu emailul configurat, pornește «Newsletter», abonează-te din subsol cu adresa ta și confirmă din email. Rezultat: vine emailul de confirmare, apoi cel cu codul de reducere de 10% (dovada că lucrează și procesul din fundal). | Esențial | de verificat în luna de probă |
| 3 | Pornește «Vouchere cadou», în «Setări» → «Vouchere cadou» alege tratamentul TVA și activează vânzarea, cumpără un voucher prin transfer bancar și marchează comanda plătită. Apoi încearcă să oprești funcția. Rezultat: refuz, cu «un voucher cu sold neexpirat» și suma. | Esențial | de verificat în luna de probă |
| 4 | Pune produsul «Voucher cadou» pe «Ciornă». Rezultat: pagina lui nu mai e găsită, iar codul din email se aplică în continuare la finalizarea altei comenzi (nu o plasa). | Esențial | de verificat în luna de probă |
| 5 | Pornește «Puncte de loialitate», dă 100 de puncte unui client de probă din «Clienți» → «Puncte» și încearcă să oprești funcția: refuz. Ajustează cu -100 și oprește din nou. Rezultat: reușește. | Esențial | de verificat în luna de probă |
| 6 | Intră cu un cont de angajat «Suport clienți». Rezultat: «Funcții» nu apare în meniu, iar `/admin/setari/functii` duce la «Acces interzis». | Dacă ai timp | de verificat în luna de probă |
| 7 | «Listă de dorințe»: apasă inima la un produs, conectat ca un client. Rezultat: produsul apare în «Favorite». | Dacă ai timp | de verificat în luna de probă |
| 8 | «Recenzii produse»: scrie o recenzie din contul de client și aprob-o în «Clienți» → «Recenzii». Rezultat: apare pe pagina produsului. | Dacă ai timp | de verificat în luna de probă |
| 9 | «Feed de produse Google Merchant»: la un produs cu imagine, «Regenerează acum» în «Promovare» → «Feed Merchant», apoi deschide `/feed/google.xml`. Rezultat: produsul e în listă (cele fără imagine sunt la «Excluse»). | Dacă ai timp | de verificat în luna de probă |
| 10 | «Analytics»: pune ID-ul de măsurare, intră în magazin într-o fereastră privată și apasă «Acceptă tot». Rezultat: vizita apare în Google Analytics, la «Timp real». | Dacă ai timp | de verificat în luna de probă |
| 11 | «Coș abandonat»: în «Promovare» → «Coș abandonat» pune momentele `1, 600, 1200`; cu un client care are acordul de marketing, lasă un produs în coș. Rezultat: emailul vine în câteva minute. Pune apoi la loc `60, 1440, 4320`. | Dacă ai timp | de verificat în luna de probă |
| 12 | «Fișe explodate», «Cereri de instalare», «Întrebări frecvente», «Multi-depozit»: pornește-le pe cele de care ai nevoie, adaugă câte un element, apoi oprește una. Rezultat: confirmarea spune cu număr ce rămâne salvat. | Dacă ai timp | de verificat în luna de probă |

## Mini-faza `cerinte-legale` — retragerea din contract, ANPC și garanția legală

**Pornire (PowerShell, în `X:\360\magazin`):** oprește serverul de dezvoltare și workerul. Din `packages\db` rulează
`npm.cmd run db:deploy` (migrația nouă `20261226090000_withdrawal_statement`, doar un tabel nou), apoi din rădăcină
`npm.cmd run dev:web` și, într-o a doua fereastră, `npm.cmd run worker`. Adresa: `http://localhost:3000`; emailurile de probă:
`http://localhost:8025`. Contul: proprietarul magazinului.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | Într-o fereastră privată deschide pagina de start și coboară la subsol. Rezultat: «Retrageți-vă din contract aici», «Garanția legală», «ANPC – Protecția consumatorilor» și pictograma ANPC «Soluționarea alternativă a litigiilor»; nimic despre SOL. Clic pe pictogramă: se deschide `reclamatiisal.anpc.ro`. | Esențial | de verificat în luna de probă |
| 2 | Tot în fereastra privată, «Retrageți-vă din contract aici». Scrie numele „Ana Test”, comanda „PROBA-1”, emailul `ana.test@exemplu.ro` → «Continuă» → «Confirmați retragerea». Rezultat: numărul declarației cu data și ora; în `localhost:8025` apare în cel mult un minut emailul către Ana, cu ce a scris, data și ora. | Dacă ai timp | de verificat în luna de probă |
| 3 | Plasează fără cont o comandă cu ramburs (un produs fizic, emailul `ana.test@exemplu.ro`), notează numărul ei, apoi trimite retragerea cu acest număr și același email. În administrare «Comenzi» → «Declarații de retragere»: declarația e legată de comandă, iar pe pagina comenzii apare secțiunea «Declarații de retragere». Rezultat: starea comenzii, banii și stocul au rămas neschimbate. | Esențial | de verificat în luna de probă |
| 4 | Deschide declarația din pasul 2 («Comanda negăsită»), scrie o notă și «Marchează ca prelucrată». Rezultat: trece la prelucrate, cu numele tău și ora. | Dacă ai timp | de verificat în luna de probă |
| 5 | Pe pagina unui produs fizic, apasă «Drepturile tale privind garanția legală (minimum 2 ani)». Rezultat: fereastră cu notificarea albastră a Uniunii Europene, întreagă pe calculator; se închide cu «Închide» sau Esc. Pe o fereastră îngustă (cât un telefon) se citește și se glisează în lateral. | Esențial | de verificat în luna de probă |
| 6 | În coș → finalizarea comenzii, ajungi la ultimul pas. Rezultat: aceeași frază stă deasupra butonului «Plasează comanda». | Dacă ai timp | de verificat în luna de probă |
| 7 | Deschide în `localhost:8025` emailul de confirmare al comenzii din pasul 3. Rezultat: conține «Retrageți-vă din contract aici» și «Drepturile tale privind garanția legală»; legăturile se deschid și pagina nu e albă. | Esențial | de verificat în luna de probă |
| 8 | «Setări» → «Firmă». Rezultat: nu mai există câmpul SOL/ODR; adresele ANPC și SAL sunt `https://www.anpc.ro` și `https://reclamatiisal.anpc.ro` (dacă ai scris altădată altele, pune-le pe acestea). | Esențial | de verificat în luna de probă |
| 9 | «Magazinul meu» → «Pagini legale» → la «Termeni și condiții», «Politica de retur» și «ANPC și SAL» generează o ciornă nouă. Rezultat: apar funcția de retragere, garanția de minimum doi ani și nimic despre SOL. Publicarea o faci după avocat. | Dacă ai timp | de verificat în luna de probă |
| 10 | «Setări» → «Livrare» → editează o zonă. Rezultat: sub «Taxă de ramburs» apare nota că nu poate depăși costul tău. | Dacă ai timp | de verificat în luna de probă |

## Mini-faza `reparatii-2` — Facturile în așteptare și deblocarea conturilor

**De făcut pe serverul real** (decizia utilizatorului, 2026-12-26). Comenzile de pe server se dau după `cd ~/magazin`.
R1 emite o factură adevărată în contul Oblio: folosește o comandă de test și stornează factura după.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| R1 | «Setări» → «Facturare»: la Oblio debifează «Furnizor activ», salvează. Plasează o comandă de test cu ramburs și așteaptă un minut: în comandă factura e «în așteptare», «Furnizorul de facturare nu e configurat». Bifează la loc și salvează. Rezultat: în câteva minute factura e emisă singură; în contul Oblio există un singur document pentru comandă. | Esențial | de verificat în luna de probă |
| R2 | Cu un cont de client de test, greșește parola până apare «Prea multe încercări». Pe server: comanda «Cont blocat» din instrucțiuni, cu emailul contului. Fără să repornești nimic, intră cu parola corectă de pe același calculator. Rezultat: intri. | Esențial | de verificat în luna de probă |
| R3 | Cu plata prin transfer: plasează o comandă cât Oblio e dezactivat, confirmă încasarea, apoi activează Oblio. Rezultat: se emit singure proforma și apoi factura, câte una. | Dacă ai timp | de verificat în luna de probă |

## Mini-faza `ghid-instalare` — Un începător poate instala magazinul

**Amânată pentru instalarea pe serverul real** (decizia utilizatorului, 2026-12-25). Urmezi «instructiuni-LUMBRA-2027.txt»
din folderul pachetului; pașii de mai jos spun ce să verifici pe drum. Comenzile de pe server se dau după `cd ~/magazin`.

| Nr. | Pas | Importanță |
| --- | --- | --- |
| S1 | Citește capitolele 0–3 din instrucțiuni înainte să cumperi serverul. Rezultat: știi ce alegi la comandă; notează orice cuvânt neclar. | Esențial |
| S2 | La capitolul 6, dacă ai primit serverul cu parolă: scriptul cere cheia publică; după el, `ssh magazin@IP` intră fără parolă de utilizator. | Esențial |
| S3 | La capitolul 9, după «Gata», copiază `APP_KEY` și codul de instalare în managerul de parole. Rezultat: ai amândouă în alt loc decât serverul. | Esențial |
| S4 | Deschide `https://www.domeniul-tău/produse?x=1`. Rezultat: adresa devine `https://domeniul-tău/produse?x=1`, cu lacăt. | Esențial |
| S5 | La finalul asistentului apasă butonul de autentificare și intră cu contul creat. Rezultat: ajungi în administrare, nu în contul de client. | Recomandat |
| S6 | «Setări» → «Email (SMTP)»: bifează «Trimite emailuri prin acest server», salvează, trimite un email de test. Rezultat: ajunge (verifică și spam). | Esențial |
| S7 | A doua zi, «Panou»: cardul «Copia de siguranță zilnică» spune «La zi». Pe calculator, dublu-clic pe `pc\descarca-copia.cmd`: se termină cu «GATA». | Esențial |
| S8 | Repornește serverul ca «root» (`ssh root@IP`, apoi `reboot`; «magazin» nu are drept). Rezultat: după câteva minute magazinul răspunde singur. | Recomandat |

## Mini-faza `alerta-copie` — Avertisment când copia zilnică nu reușește

**Amânată pentru instalarea pe server** (decizia utilizatorului, 2026-12-25). Pasul P1 se face pe calculatorul tău, cu
aplicația de dezvoltare (`npm.cmd run dev:web`, repornită după actualizarea codului); pașii S1–S5 cer serverul real.
Comenzile de pe server se dau după `cd ~/magazin`.

### Pe calculatorul tău

| Nr. | Pas | Importanță |
| --- | --- | --- |
| P1 | Deschide administrarea, pagina «Panou». Rezultat: NU apare cardul «Copia de siguranță zilnică» (pe calculatorul tău nu e programată nicio copie, deci nu există alarmă falsă). | Recomandat |

### Pe serverul real (când îl ai)

| Nr. | Pas | Importanță |
| --- | --- | --- |
| S1 | După instalare, deschide «Panou». Rezultat: cardul «Copia de siguranță zilnică» spune «Programată»; a doua zi spune «La zi», cu data și ora copiei de noapte (ora României). | Esențial |
| S2 | Strică intenționat o copie (nu atinge copiile existente): `bash scripts/backup-daily.sh --scheduled --out /proc/proba`. Rezultat: comanda se termină cu «Eroare»; în câteva minute cardul «Eșuată» apare primul în «Panou», clopoțelul arată «Copia de siguranță zilnică nu reușește» și primești UN singur email (dacă emailul e configurat). | Esențial |
| S3 | Fă apoi o copie bună: `bash scripts/backup-daily.sh --scheduled`. Rezultat: se termină cu «ARHIVA=…»; în câteva minute cardul spune «La zi», iar notificarea din clopoțel dispare. | Esențial |
| S4 | `bash scripts/schedule-backups.sh --remove`. Rezultat: cardul spune «Oprită», fără email. Apoi pornește la loc: `bash scripts/schedule-backups.sh` (cu `--time` dacă vrei altă oră); cardul spune «Programată» sau «La zi». | Recomandat |
| S5 | Fă un cont la un serviciu de monitorizare din afară și dă-i adresa `https://domeniul-tău/api/health`. Rezultat: serviciul arată magazinul «up»; la o oprire a serverului primești email de la el, nu de la magazin. | Recomandat |

## Faza 21 — Pachetul de instalare «website-LUMBRA-2027»

**Amânată pentru instalarea pe server** (decizia utilizatorului, 2026-12-24). Pașii P1–P4 se fac pe calculatorul tău, cu
aplicația de dezvoltare (`npm.cmd run dev:web`); pașii S1–S8 cer serverul real și urmează capitolele din
`instructiuni-LUMBRA-2027.txt`.

### Pe calculatorul tău

| Nr. | Pas | Importanță |
| --- | --- | --- |
| P1 | Deschide folderul `local-data\pachet\website-LUMBRA-2027` și dă dublu-clic pe `instructiuni-LUMBRA-2027.txt`. Rezultat: se deschide în Notepad, diacriticele se văd corect (de exemplu «instalare», «copiază», «șterge»), iar când încerci să salvezi o modificare ți se spune că fișierul e doar pentru citire. Citește-l o dată de la cap la coadă și notează orice pas pe care nu l-ai putea urma. | Esențial |
| P2 | În administrare: «Setări» → «Securitate», partea «Adresa vizitatorului». Rezultat: există bifa «Site-ul e în spatele Cloudflare», cu explicația sub ea. Las-o nebifată până pui Cloudflare. | Recomandat |
| P3 | La «Setări» → «Datele firmei», trece firma ca neplătitoare de TVA, apoi deschide un produs, lista de produse, «Setări» → «Coș», «Livrare» și «Paleți». Rezultat: nicăieri nu mai scrie «cu TVA» lângă prețuri (antetele fișierelor exportate rămân ca înainte). Pune firma la loc ca plătitoare. | Recomandat |
| P4 | La un produs, la «Documente», încarcă un PDF salvat din Word care conține o adresă web. Rezultat: se încarcă. Un PDF cu formular sau cu script e refuzat în continuare. | Recomandat |

### Pe serverul real (când îl ai)

| Nr. | Pas | Importanță |
| --- | --- | --- |
| S1 | Urmează instrucțiunile până la asistentul `/install`. Rezultat: magazinul se deschide pe `https://` cu domeniul tău, fără avertisment de certificat. | Esențial |
| S2 | Pe PC, dublu-clic pe `pc\descarca-copia.cmd`. Rezultat: în «Documente» apar o copie în `copii-LUMBRA-2027` și cheia în `chei-LUMBRA-2027`. Mută o copie a cheii și în alt loc (stick sau manager de parole). | Esențial |
| S3 | Pune în magazin un produs de probă cu poză, fă o copie, șterge produsul, apoi dublu-clic pe `pc\restaureaza-copia.cmd`, alege copia și scrie `RESTAUREAZA`. Rezultat: produsul și poza sunt la loc, iar înainte de restaurare s-a făcut singură o copie a stării curente. | Esențial |
| S4 | A doua zi după instalare, pe server: `ls ~/magazin/backups/zilnice`. Rezultat: există o copie făcută noaptea. După 8 zile rămân 7. | Esențial |
| S5 | Intră în «Setări» → «Securitate». Rezultat: nu apare avertismentul «Aplicația nu vede adresa vizitatorilor». După ce pornești Cloudflare și bifezi setarea, greșește parola de 6 ori de pe telefon pe date mobile: blocarea nu trebuie să te blocheze și pe calculator. | Recomandat |
| S6 | Trimite un email de probă din «Setări» → «Email» către o adresă Gmail și verifică în «Afișează originalul» că SPF, DKIM și DMARC sunt «PASS». | Recomandat |
| S7 | La prima versiune nouă, urmează capitolul «Actualizarea magazinului». Rezultat: versiunea din «Setări» → «Actualizări» e cea nouă, iar comenzile și produsele sunt la locul lor. | Recomandat |
| S8 | Repornește serverul (`sudo reboot`) și așteaptă câteva minute. Rezultat: magazinul revine singur. | Recomandat |

## Faza 22, reparațiile (mini-faza `reparatii`)

**Amânată pentru luna de test** (decizia utilizatorului, 2026-12-24). Pornești aplicația (`npm.cmd run dev:web`) și, într-un al doilea terminal, workerul (`npm.cmd run worker`). Intri cu contul de Proprietar.

### Securitate (contul și drepturile)

| Nr. | Pas | Importanță |
| --- | --- | --- |
| S1 | În magazin, cu un cont de client de probă: «Contul meu», la schimbarea parolei scrie de 6 ori la rând o parolă curentă greșită. Rezultat: după 5 greșeli apare mesajul cu «Prea multe încercări», chiar dacă a 6-a parolă ar fi corectă. Deconectarea și conectarea cu parola bună merg în continuare. Blocarea ține 15 minute. | Esențial |
| S2 | Cu două ferestre: într-una ești Proprietar, în alta (privată) un coleg de probă cu rolul Manager, care are deschisă fila «Prețuri» a unui produs. Proprietarul apasă «Setări» → «Utilizatori» → «Retrage accesul». Managerul schimbă apoi prețul și salvează. Rezultat: salvarea e refuzată, iar prețul rămâne cel vechi. | Esențial |
| S3 | La un produs, la «Documente», încarcă un PDF cu formular completabil sau cu script. Rezultat: e refuzat, cu explicația și soluția («Tipărește» → «Salvează ca PDF»). Un PDF obișnuit, inclusiv cu linkuri web, se încarcă (linkurile au fost permise în Faza 21). | Recomandat |
| S4 | Deconectează-te și intră din nou ca Proprietar, apoi meniu → «Jurnal de audit». Rezultat: apare `auth.signed_in`; după o schimbare de parolă apare `auth.password.changed`, după o resetare `auth.password.reset`, iar după blocarea de la S1 `auth.session_password_locked`. Nicăieri nu se vede o parolă sau un cod; la clienți nu apare adresa de email. | Recomandat |
| S5 | În coș, scrie un cupon care nu există. Rezultat: un mesaj clar despre cupon, nu o eroare generală. | Util |

### Vitrina: «lei», adresa și viteza

| Nr. | Pas | Importanță |
| --- | --- | --- |
| V1 | Uită-te la un produs, în coș, la finalizare și în emailul comenzii. Rezultat: sumele sunt în «lei», nu în «RON». (În administrare, pe facturi și în exporturi rămâne «RON».) | Recomandat |
| V2 | La finalizarea comenzii, la «Județ» scrie `timis` (fără diacritice) și alege «Timiș», apoi la «Localitate» scrie primele litere. Rezultat: lista se filtrează; poți alege și numai din tastatură (săgeți și Enter). Comanda se plasează cu adresa aleasă. | Esențial |
| V3 | Același lucru la «Contul meu», la adresele salvate, și pe telefon sau într-o fereastră îngustă: listele se deschid și se pot atinge ușor. | Dacă ai timp |
| V4 | Treci prin magazin: conectare, adăugare în coș, finalizare. Rezultat: toate textele apar ca înainte (s-a schimbat doar de unde se încarcă, ca paginile să fie mai ușoare). | Dacă ai timp |

### «La comandă» (exista deja)

| Nr. | Pas | Importanță |
| --- | --- | --- |
| L1 | Deschide un produs fără stoc urmărit, la fila «Stoc» alege starea «La comandă» și scrie termenul în zile. Rezultat: pe pagina produsului scrie «La comandă», cu termenul. | Recomandat |
| L2 | Pune produsul în coș și mergi la plată. Rezultat: rambursul e dezactivat, cu explicația că nu e disponibil pentru produsele «La comandă»; transferul bancar (și cardul, dacă e activ) rămân. | Esențial |

### Asigurarea coletului (implicit oprită)

| Nr. | Pas | Importanță |
| --- | --- | --- |
| G1 | «Setări» → «Curieri», la «Asigurarea coletului»: bifa e goală. De acum, AWB-urile create prin curier NU mai sunt asigurate (până acum erau mereu). Dacă vrei asigurare, bifează și apasă «Salvează asigurarea». | Esențial |
| G2 | La primul AWB real (cu wootPRO), verifică în contul curierului că asigurarea apare sau lipsește, după bifă. | La lansare |

### Firmă neplătitoare de TVA (doar dacă firma chiar nu e plătitoare)

| Nr. | Pas | Importanță |
| --- | --- | --- |
| N1 | «Setări» → «Firmă»: debifează «Firmă plătitoare de TVA» și salvează. În magazin, pe pagina unui produs, nu mai scrie «TVA inclus»; în coș și la finalizare nu mai apare «din care TVA», iar totalul e același ca înainte. | Esențial |
| N2 | Plasează o comandă de probă: în email și pe pagina comenzii nu scrie nimic despre TVA. O comandă veche își păstrează TVA-ul. | Esențial |
| N3 | «Setări» → «Facturare»: completează «Numele cotei 0% din cont» exact ca în Oblio (de exemplu «SFDD»; întreabă contabilul). Fără el, facturile comenzilor noi așteaptă. | La lansare |
| N4 | La un produs, fila «Prețuri»: prețul de achiziție cere «suma plătită» (cu TVA-ul furnizorului). Descarcă șablonul NIR, deschide-l cu dublu-click în Excel: coloanele sunt separate, diacriticele corecte («Produs de exemplu», «înlocuiește»). | Util |
| N5 | La final, bifează la loc «Firmă plătitoare de TVA», dacă firma e plătitoare. | Esențial |

### Prețul redus și «cel mai mic preț din 30 de zile» (reducerile rămân oprite)

| Nr. | Pas | Importanță |
| --- | --- | --- |
| O1 | Reducerile sunt oprite implicit: în magazin nu se schimbă nimic. Pornește-le doar după răspunsul avocatului. | Info |
| O2 | Dacă le pornești: la un produs cu preț redus, sub preț scrie «Cel mai mic preț din ultimele 30 de zile: …», iar suma e cea de dinaintea reducerii, nu cea redusă. La un produs fără istoric dinaintea reducerii, rândul lipsește. | La pornire |
| O3 | Istoricul de preț se scrie singur: la fiecare salvare de preț și zilnic, de procesul de fundal (`worker`), care trebuie să ruleze. | Info |

### Tamponul de siguranță (bucăți ținute deoparte)

| Nr. | Pas | Importanță |
| --- | --- | --- |
| T1 | «Produse» → «Stoc»: pe rândul unui produs cu stoc apasă butonul «Tampon» (scutul), scrie 2 și salvează. Sub «Disponibil» numărul de pași care se pot vinde scade cu 2, iar dedesubt scrie «tampon 2 buc». | Esențial |
| T2 | În magazin, produsul nu se mai poate cumpăra peste cantitatea rămasă. | Esențial |
| T3 | Deschide din nou, șterge numărul și salvează: disponibilul revine. | Util |
| T4 | Citește `docs/PROCEDURA-SUPRAVANZARE.md` (ce faci dacă ai vândut ceva ce nu mai ai) și spune dacă lipsește ceva. | Util |

### Poze din linkuri în importul obișnuit

| Nr. | Pas | Importanță |
| --- | --- | --- |
| P1 | «Setări» → «Securitate», jos la «Poze din linkuri»: scrie pe o linie domeniul de pe care ai pozele (doar numele, de exemplu `magazinul-meu.ro`) și apasă «Salvează». Dacă scrii un link întreg, primești un mesaj că nu e un nume de domeniu. | Esențial |
| P2 | «Produse» → «Toate produsele» → «Import»: descarcă șablonul XLSX. Rezultat: la capăt sunt trei coloane noi, «Poza principală (link)», «Poza 2 (link)» și «Poza 3 (link)», explicate în foaia «Instrucțiuni». | Esențial |
| P3 | Fă un fișier cu 3 produse noi (SKU, titlu, preț): primul cu două linkuri de poze de pe domeniul tău, al doilea fără poze, al treilea cu un link de pe alt domeniu. Verifică importul. Rezultat: la al treilea apare «domeniu nepermis»; nimic nu s-a schimbat încă în catalog. | Esențial |
| P4 | Aplică importul și așteaptă un minut. Rezultat: toate cele trei produse există; primul are pozele, în ordinea coloanelor; celelalte două nu au poze. | Esențial |
| P5 | Descarcă șablonul CSV și deschide-l cu dublu-click în Excel. Rezultat: coloanele sunt separate și diacriticele corecte (de exemplu «Preț», «Lățime», «Înălțime», «Poza principală (link)»). | Recomandat |

## Mini-faza Oblio — facturi, storno și stoc prin Oblio

**Amânată pentru luna de test** (decizia utilizatorului, 2026-12-23): faza s-a îmbinat fără verificare manuală; niciun pas nu e făcut.

**Pornire (PowerShell, în folderul proiectului).** Are o migrație. Oprește întâi serverul de dezvoltare și workerul (Ctrl+C în terminalele lor), apoi, pe rând:

```powershell
npm.cmd run db:backup
```

```powershell
cd X:\360\magazin\packages\db
```

```powershell
npm.cmd run db:deploy
```

```powershell
cd X:\360\magazin
```

```powershell
$env:ECOM_DEMO_PAYMENTS = "1"; npm.cmd run dev:web
```

Într-un al doilea terminal (workerul emite facturile și citește stocul automat):

```powershell
$env:ECOM_DEMO_PAYMENTS = "1"; npm.cmd run worker
```

Adresa: `http://localhost:3000`.

Sunt **două** migrații, amândouă aplicate de `db:deploy`.

⚠️ Stocul DEMO **înlocuiește cantitățile** tuturor produselor cu stoc urmărit cu numere inventate. Fă pașii 5–9 doar pe baza de dezvoltare, cu produse de probă.

### Acum, cu DEMO (fără cont Oblio)

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | Ca proprietar: «Setări» → «Facturare». Rezultat: apar cardurile «Oblio» (cu «Încă netestat cu un cont real») și «DEMO»; nicăieri nu apare «SmartBill». | Dacă ai timp | de verificat în luna de probă |
| 2 | La cardul Oblio completează un email și o cheie inventate, salvează, apoi «Treci în LIVE». Rezultat: e refuzat («adaptorul nu a fost încă testat cu un cont real») și rămâne «Mod test». Cheia nu se mai afișează după salvare. | Esențial | de verificat în luna de probă |
| 3 | La cardul DEMO bifează «Furnizor activ», salvează, apoi alege-l la «Furnizor». Plasează o comandă de probă cu ramburs. Rezultat: în comandă, la «Facturare», apare în scurt timp factura emisă, marcată «SIMULAT», cu PDF. | Dacă ai timp | de verificat în luna de probă |
| 4 | În aceeași comandă stornează factura din panoul «Facturare». Rezultat: apare un singur storno, cu aceeași sumă ca factura; butonul nu mai permite încă unul. | Esențial | de verificat în luna de probă |
| 5 | «Stoc» → «Stoc din Oblio» → «Pornește stocul DEMO» → «Sincronizează acum». Rezultat: apare bannerul «cantitățile sunt inventate», ora ultimei citiri, câte produse au primit stoc și lista «Fără stoc din Oblio», cu cel puțin un produs. | Dacă ai timp | de verificat în luna de probă |
| 6 | La produsul din lista «Fără stoc din Oblio», uită-te în pagina «Stoc». Rezultat: are cantitatea dinainte, **nu zero**. | Esențial | de verificat în luna de probă |
| 7 | «Imită: Oblio nu răspunde» → «Sincronizează acum». Rezultat: mesaj că citirea a eșuat; cantitățile din pagina «Stoc» au rămas cele de la pasul 5; în vitrină produsele se pot cumpăra în continuare. | Esențial | de verificat în luna de probă |
| 8 | «Imită: au trecut orele fără citire». Rezultat: apare alerta (în jurnal și în email), o singură dată; a doua apăsare spune că nu e nicio alertă nouă. | Dacă ai timp | de verificat în luna de probă |
| 9 | «Oprește DEMO». Rezultat: bannerul dispare. Cantitățile rămân cele inventate până le corectezi din «Stoc». | Dacă ai timp | de verificat în luna de probă |
| 10 | «Produse» → «Toate produsele» → «Export» în CSV; deschide fișierul cu dublu-click în Excel. Rezultat: coloane separate, diacritice corecte, coloanele se numesc «Mod conversie Oblio», «Unitate Oblio», «Raport Oblio». | Dacă ai timp | de verificat în luna de probă |
| 15 | Cu DEMO activ la facturare: plasează o comandă cu cardul DEMO (plata reușită), așteaptă factura, apoi «Bani» → «Plăți» (sau din comandă) rambursează o parte mică, fără retur. Rezultat: la «Facturare» apare un storno doar pe suma rambursată; factura rămâne. | Esențial | de verificat în luna de probă |
| 16 | În aceeași comandă stornează factura din panoul «Facturare». Rezultat: apare un al doilea storno pe **restul** sumei (factura minus ce ai rambursat); cele două stornouri adunate dau exact totalul facturii. | Esențial | de verificat în luna de probă |
| 17 | La o altă comandă facturată, rambursează **toată** suma dintr-o singură dată. Rezultat: un singur storno, pe totalul facturii. | Esențial | de verificat în luna de probă |
| 18 | «Setări» → «Facturare» → «Texte și unități pe factură». Rezultat: apar «Denumirea rambursării parțiale» și «Denumirea sumei deja rambursate»; schimbă una, salvează și vezi că rămâne. | Dacă ai timp | de verificat în luna de probă |

### Mai târziu, cu un cont Oblio real (de test)

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 11 | «Setări» → «Facturare»: pune emailul, cheia API (din contul Oblio → Setări → Date cont), CIF-ul, seriile de factură și de proformă și numele cotei de TVA; rămâi în «Mod test», apasă testul conexiunii. | Esențial | de verificat în luna de probă (cu cont real) |
| 12 | Rulează verificarea rotunjirii, cu proforme, după `docs/FACTURARE-VERIFICARE-ROTUNJIRE.md`. Rezultat: la fiecare comandă de probă, totalul și TVA-ul din Oblio sunt identice cu cele din raport. | Esențial | de verificat în luna de probă (cu cont real) |
| 13 | «Stoc» → «Stoc din Oblio» → citește și bifează gestiunile; rulează `npm.cmd run facturare:citeste-oblio -- --citeste` și compară cum apar un produs cu stoc zero, unul fără stoc și un serviciu. | Esențial | de verificat în luna de probă (cu cont real) |
| 14 | Emite o factură reală de probă pentru o comandă mică, verifică în Oblio totalul, TVA-ul, încasarea și descărcarea de gestiune, apoi stornează-o. Verifică și că factura ajunge în SPV (e-Factura din setările contului). | Esențial | de verificat în luna de probă (cu cont real) |
| 19 | Pe o factură de probă care a descărcat stocul: rambursează o parte, apoi anulează comanda. Verifică în Oblio că stornoul de rest are rândul «Deja rambursat», totalul corect și că **marfa a revenit în gestiune**. | Esențial | de verificat în luna de probă (cu cont real) |

## Mini-faza `woot` — wootPRO singurul curier integrat

**Pornire (PowerShell, în folderul proiectului).** Nu are migrație. Oprește serverul de dezvoltare (Ctrl+C în terminalul lui) și workerul, dacă îl rulezi separat, apoi pornește-l din nou (codul din nucleu s-a schimbat):

```powershell
npm.cmd run dev:web
```

Adresa: `http://localhost:3000`.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | Ca proprietar: «Setări» → «Curieri». Rezultat: apare cardul «wootPRO (agregator)», fără card «Sameday»; lista «Curier» de sus are «Niciunul», «wootPRO» și, în dezvoltare, «DEMO». | Esențial | de verificat |
| 2 | Deschide checkout-ul cu un produs fizic și alege o adresă din București, Sectorul 2, apoi una din alt județ. Rezultat: transportul se calculează ca înainte (cu un curier DEMO sau rezerva pe zone), fără eroare. | Dacă ai timp | de verificat |

**Proba cu un cont wootPRO real** (când ai contul; cheile le introduci doar tu, în admin; nu le trimite nimănui):

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 3 | În contul wootPRO: pornește curierii pe care îi vrei, adaugă adresa de ridicare, NU conecta facturarea automată (SmartBill, Oblio etc.). Notează ID-ul adresei și cheile API. Verifică și că ai credit. | Esențial | de verificat cu cont real |
| 4 | «Setări» → «Curieri» → cardul wootPRO: completează cele trei câmpuri, activează, lasă «Mod test», apasă testul conexiunii. Rezultat: «Conectat la wootPRO». | Esențial | de verificat cu cont real |
| 5 | Alege «wootPRO» la «Curier», apoi în checkout pune un produs fizic și o adresă din București, apoi una din alt județ. Rezultat: apar tarife cu numele curierilor (de exemplu Sameday, DPD). Dacă nu apar, notează mesajul: la tarif se trimit nume, telefon și adresă de formă, pe care contul real trebuie să le accepte. | Esențial | de verificat cu cont real |
| 6 | Din detaliul unei comenzi de probă: «Creează AWB», «Etichetă PDF», apoi «Anulează AWB». Verifică în contul wootPRO că apare și că se anulează; că nu s-a emis nicio factură acolo. **Mediul de test wootPRO nu are toți curierii; documentația lor recomandă probe reale, anulate imediat.** | Esențial | de verificat cu cont real |
| 7 | Verifică ora evenimentelor de urmărire (documentația nu spune fusul orar) și că stările «predat curierului», «livrat» și «returnat» ajung corect pe comandă. | Dacă ai timp | de verificat cu cont real |
| 8 | Verifică în contul wootPRO costul real al unui AWB față de prețul din checkout: magazinul trimite valoarea comenzii ca asigurare, iar curierul o poate taxa separat. | Dacă ai timp | de verificat cu cont real |

## Faza 20c — 2FA pentru administratori, jurnalul de audit și panoul de cozi

**Verificarea manuală e amânată pentru luna de test** (decizia utilizatorului, 2026-12-22, în `docs/AUTONOM-APROBARI.md`). Pașii de mai jos rămân «de verificat»: faza a fost îmbinată pe baza testelor automate.

**Pornire (în ordine, într-un terminal PowerShell în folderul proiectului).** Oprește întâi serverul de dezvoltare (Ctrl+C în terminalul lui) și workerul, dacă îl rulezi separat. Copia de siguranță:

```powershell
npm.cmd run db:backup
```

Migrația (doar aditivă; SQL-ul e în `docs/SECURITATE-2FA.md` §3). Dacă întreabă dacă să șteargă sau să reseteze baza, răspunzi **Nu** și te oprești.

```powershell
npm.cmd run db:migrate
```

Serverul (workerii pornesc în el; dacă rulezi separat `npm.cmd run worker`, repornește-l și pe el):

```powershell
npm.cmd run dev:web
```

Adresa: `http://localhost:3000`. Ai nevoie de o aplicație de autentificare pe telefon (Google Authenticator, Microsoft Authenticator sau 1Password).

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | Ca proprietar: meniul contului (dreapta sus) → «Securitatea contului». Scrie parola → «Configurează» → scanează codul QR cu telefonul → scrie codul de 6 cifre → «Activează». Rezultat: apar 10 coduri de rezervă (notează-le), insigna e «Activă»; după «Am păstrat codurile» nu mai apar nicăieri. | Esențial | de verificat |
| 2 | Deconectează-te și intră din nou. Rezultat: după parolă se cere codul; un cod greșit e refuzat, cel din telefon te duce în admin. | Esențial | de verificat |
| 3 | Deconectează-te, intră cu parola, alege «Folosește un cod de rezervă» și folosește unul. Apoi repetă cu ACELAȘI cod. Rezultat: prima dată intri, a doua oară e refuzat. | Esențial | de verificat |
| 4 | La conectare bifează «Ține minte dispozitivul 30 de zile», apoi deconectează-te și intră iar: nu se mai cere codul. Apoi «Securitatea contului» → «Închide toate sesiunile» și intră din nou: codul se cere iar. | Dacă ai timp | de verificat |
| 5 | «Setări» → «Utilizatori» → «Invită un coleg» cu rolul Manager. Deschide linkul din email (`http://localhost:8025`) într-o fereastră privată și creează contul. Dacă emailul nu apare acolo, `npm.cmd run dev:mail` îndreaptă emailul de dezvoltare spre Mailpit (înlocuiește setările SMTP din dev). | Esențial | de verificat |
| 6 | Ca proprietar: «Setări» → «Securitate» → bifează «Obligatorie pentru toți administratorii» → «Salvează». În fereastra privată, ca Manager, scrie în bară `localhost:3000/admin/produse`, apoi `localhost:3000/admin/comenzi`. Rezultat: de fiecare dată ajungi la «Configurează autentificarea în doi pași». După configurare intri în admin, iar în «Securitatea contului» nu există «Dezactivează». | Esențial | de verificat |
| 7 | Cu comutatorul încă pornit, într-o altă fereastră privată, intră cu un cont de client al magazinului. Rezultat: nimic nou, doar parola. Apoi **debifează comutatorul și «Salvează»**. | Esențial | de verificat |
| 8 | Ca proprietar: «Setări» → «Utilizatori» → rândul Managerului («2FA activă») → «Resetează 2FA» → confirmă. Rezultat: în fereastra privată, la reîncărcare, Managerul e scos din cont și intră doar cu parola. | Esențial | de verificat |
| 9 | Recuperarea de pe server: activează din nou 2FA pe contul de Manager, apoi rulează `npm.cmd run admin:reset-2fa -- adresa-managerului` (cu adresa lui). Rezultat: «Autentificarea în doi pași a fost scoasă de pe …»; Managerul intră doar cu parola. | Esențial | de verificat |
| 10 | Ca proprietar: meniu → «Jurnal de audit». Rezultat: apar `auth.two_factor.enabled`, `auth.two_factor.backup_code_used`, `auth.two_factor.reset`; filtrează după «Cine» și deschide «Detalii». Nu se vede niciun secret sau cod de rezervă. | Esențial | de verificat |
| 11 | Ca Manager. Rezultat: în meniu nu există «Jurnal de audit» și nici «Sistem»; adresele `localhost:3000/admin/jurnal` și `localhost:3000/admin/sistem/cozi` duc la «Acces interzis». | Esențial | de verificat |
| 12 | Ca proprietar: «Setări» → «Cozi de lucru». Apoi, într-un al doilea terminal, `npm.cmd run dev:queue-fail` (pune o lucrare care nu poate reuși; nu atinge date sau fișiere) și apasă «Reîncarcă» în pagină. Rezultat: la «Imagini din bibliotecă» apare `media-proba-…`, motiv `UNEXPECTED`. | Esențial | de verificat |
| 13 | La lucrarea de probă apasă «Reîncearcă» → «Reîncearcă acum», apoi «Reîncarcă». Rezultat: mesaj de confirmare; lucrarea se întoarce la «eșuate» cu 2 încercări (a rulat încă o dată). La «Emailuri», «Facturare», «Notificări de plată» și importuri nu există buton și scrie de ce. | Esențial | de verificat |
| 14 | Fereastră îngustă (ca un telefon) și tema închisă: «Securitatea contului», «Jurnal de audit», «Cozi de lucru». Rezultat: se citesc fără derulare pe orizontală. | Dacă ai timp | de verificat |

## Mini-faza `actualizare-next` — `next` 15.5.28 → 15.5.31

**Pornire (obligatoriu, `next` s-a schimbat):** oprește serverul de dezvoltare (Ctrl+C în terminalul lui) și workerul, apoi:

```powershell
Remove-Item -Recurse -Force apps\web\.next -ErrorAction SilentlyContinue
npm.cmd run dev:web
```

Workerul: `npm.cmd run worker`. `node_modules` e deja actualizat în acest folder (`pnpm install --frozen-lockfile`); pe alt calculator îl rulezi tu o dată. Nu există migrații. Adresa: `http://localhost:3000`.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | În terminal: `node apps\web\node_modules\next\dist\bin\next --version`. Rezultat: `Next.js v15.5.31`. | Esențial | de verificat |
| 2 | Deschide acasă (`/`) și o pagină de produs. Rezultat: se încarcă, cu imagini și prețuri ca înainte; terminalul serverului nu arată erori. | Esențial | de verificat |
| 3 | Pune un produs în coș, deschide `/cos` și `/checkout`, completează datele și ajungi până la pasul de plată, FĂRĂ să plătești. Rezultat: totalurile, transportul și metodele de plată sunt cele de dinainte; opțiunea Ramburs apare dacă sub limită. | Esențial | de verificat |
| 4 | Intră în `/admin` cu contul proprietarului. Rezultat: Panoul se deschide cu cardurile lui; «Rapoarte» → «Vânzări» încarcă tabelul. | Esențial | de verificat |
| 5 | «Magazinul meu» → «Aspect și temă»: previzualizarea arată ca înainte (culori, logo). | Dacă ai timp | de verificat |
| 6 | F12 → «Network» → reîncarcă acasă → antetele răspunsului documentului. Rezultat: nu există `X-Powered-By`; `Content-Security-Policy` apare; pe `/cos`, `Cache-Control` este `private, no-store`. | Dacă ai timp | de verificat |
| 7 | Citește `docs/DEPENDENTE-AUDIT.md`, secțiunea «Actualizarea `next` 15.5.31»: cele 11 avize, sursele lor și cine rămâne neactualizat. | Esențial | de verificat |
| 8 | Dublu-click pe `local-data\perf-20b\next-31\acasa-1.html` (sau `produs-1.html`, `cos-1.html`; fiecare fișier e o rulare, medianele sunt în `sumar.json`). Rezultat: raportul Lighthouse se deschide în browser; scorurile sunt apropiate de cele din `docs/PERFORMANTA.md`. | Dacă ai timp | de verificat |

## Faza 20b — Performanță și hardening

**Pornire:** oprește și repornește serverul de dezvoltare (nucleul și aplicația s-au schimbat). Nu există migrații. Adresa: `http://localhost:3000`. Rapoartele Lighthouse și axe sunt în `local-data\perf-20b\` și `local-data\a11y-20b\` (nu sunt în git).

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | Cu un cont de Manager, deschide `/admin/clienti/vanzari`. Rezultat: se văd numerele de comenzi, fără coloanele «Valoare comenzi» și «Avantaj acordat», cu mesajul «Sumele cer permisiunea pentru rapoarte financiare.» | Esențial | de verificat |
| 2 | Același ecran cu contul proprietarului (sau Contabil). Rezultat: se văd și sumele. | Esențial | de verificat |
| 3 | Fereastră îngustă (ca un telefon): pune un produs în coș și deschide `/cos`. Rezultat: subsolul nu apare sus și apoi sare în jos. | Dacă ai timp | de verificat |
| 4 | Tot pe îngust, pe pagina unui produs: firimiturile, numele magazinului și «Setările cookie-urilor» se ating ușor; în «Contul meu», la fel legăturile spre comenzi. Pe lat, paginile arată ca înainte. | Dacă ai timp | de verificat |
| 5 | Panou: cele 3 carduri de stoc arată ca înainte și duc unde duceau. | Dacă ai timp | de verificat |
| 6 | «Rapoarte» → «Vânzări», fereastră îngustă: cu tasta Tab ajungi pe tabel (contur vizibil) și îl derulezi cu săgețile. | Dacă ai timp | de verificat |
| 7 | «Magazinul meu» → «Aspect și temă»: previzualizarea arată ca înainte. | Dacă ai timp | de verificat |
| 8 | În browser, F12 → «Network» → reîncarcă prima pagină → antetele răspunsului. Rezultat: nu există `X-Powered-By`. | Dacă ai timp | de verificat |
| 9 | Dublu-click pe `local-data\perf-20b\dupa\categorie-2.html`. Rezultat: raportul Lighthouse se deschide în browser; scorurile sunt cele din `docs/PERFORMANTA.md` (mediana a 3 rulări). | Dacă ai timp | de verificat |
| 10 | Citește deciziile rămase în `docs/PERFORMANTA.md` («Ce rămâne sub 90») și `docs/DEPENDENTE-AUDIT.md` (`next` 15.5.29). | Esențial | de verificat |

## Faza 20a — Panou cu indicatori, rapoarte, export, rapoarte programate și colete întârziate

Fără migrații. **Dev serverul și workerul trebuie repornite** (s-a schimbat `packages/core`; joburile noi: `shipment-late-notify` zilnic la 09:00 și `scheduled-reports` zilnic la 08:00, ora magazinului). Faza e în **modul A**: se îmbină după «am verificat, continuă» și «CI e verde». Doar citire și raportare: nu scrie în comenzi, plăți, stoc, facturi, expedieri, vouchere sau clienți. Definițiile cifrelor sunt în `docs/RAPOARTE.md`; întrebările pentru contabil, în `docs/INTREBARI-CONTABIL.md`.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | **Panoul arată indicatorii reali, cu variație și grafic.** Autentificat ca Owner, pe dev server: deschide Panoul (`/admin`). Apare secțiunea «Ultimele 7 zile» cu cardurile **Comenzi plasate**, **Vânzări**, **Valoare medie a comenzii**, **Plăți care cer atenție**, **Retururi deschise**, **Colete întârziate** și **Facturi cu probleme**. Variația are săgeată ȘI procent cu semn («▲ +12,5%») sau «—» când perioada anterioară nu are date (niciodată «0%» sau «∞»). Dedesubt, graficul «Vânzări pe zile», cu linie PUNCTATĂ pentru cele 30 de zile dinainte; «Arată tabelul» deschide aceleași cifre ca tabel. Un clic pe un card duce la raportul sau ecranul potrivit. | Esențial | de verificat în luna de probă |
| 2 | **Fără `reports.financial` nu există sume nicăieri.** Din «Setări» → «Utilizatori» invită un cont cu rol **Manager** (are rapoartele cu numere, nu și pe cele financiare) și deschide invitația într-o fereastră privată. În Panou apar «Comenzi plasate», «Plăți…», «Retururi…», «Colete…», «Facturi…», dar NU «Vânzări», «Valoare medie» și nici graficul. În «Rapoarte» → «Vânzări» sunt doar comenzi și bucăți, fără «Încasat»; în meniu lipsește «TVA de raportat», iar `/admin/rapoarte/tva` duce la «Acces interzis». Un cont cu rol **Suport** nu vede deloc grupul «Rapoarte». | Esențial | de verificat în luna de probă |
| 3 | **Un colet întârziat apare în raport și în Panou, iar clopoțelul primește notificarea, fără să se schimbe nimic altceva.** Provocare pe dev, fără să atingi producția: creează o expediere manuală pentru o comandă (Comenzi → comanda → «Expediere manuală», cu un AWB de probă), apoi, în PowerShell, dă-i o dată veche: `docker exec -i ecom-dev-postgres-1 psql -U ecom -d ecom -c "UPDATE shipment SET \"createdAt\" = now() - interval '10 days' WHERE awb = 'AWB-PROBA';"` (pune AWB-ul tău; fără ghilimelele din jurul lui `createdAt` comanda dă eroare de sintaxă). Reîncarcă Panoul: «Colete întârziate» = 1. «Rapoarte» → «Colete întârziate» arată comanda, curierul, AWB-ul, felul («Nelivrat» la expedierea manuală) și zilele lucrătoare scurse; **nu** apare niciun nume, email, telefon sau adresă. Notificarea «Colet întârziat · Comanda WEB-… · Nelivrat peste prag» apare în clopoțel după rularea jobului zilnic de la 09:00 (workerul pornit). Starea comenzii și a expedierii rămân neschimbate, iar clientul nu primește niciun email. Pragul (3 zile lucrătoare) se schimbă din «Setări» → «Coș, transport, plată» → «Colet întârziat după». | Esențial | de verificat în luna de probă |
| 4 | **CSV-ul se deschide corect în Excel.** Pe «Rapoarte» → «Vânzări» apasă «Descarcă CSV pentru Excel» și deschide fișierul cu dublu-click în Excel: coloanele sunt SEPARATE și diacriticele corecte (de exemplu «Perioadă», «Bucăți», «Șurub», nu «PerioadÄƒ»); sumele sunt numere cu virgulă («199,00»). La «Pe produs», un titlu care începe cu «=» apare cu apostrof în față, nu ca formulă. Fiecare descărcare apare în jurnalul de audit ca `report.export`, cu raportul și filtrele, fără conținutul rândurilor. | Esențial | de verificat în luna de probă |
| 5 | **«TVA de raportat» e informativ și coincide cu facturile.** «Rapoarte» → «TVA de raportat», pe o lună cu facturi REALE din SmartBill: pe fiecare cotă, baza, TVA-ul și totalul; sub titlu și sub tabel apare «Informativ: nu este document fiscal; sursa de adevăr este programul de facturare», iar fișierul exportat se termină cu aceeași linie. Compară TVA-ul total cu jurnalul de vânzări din SmartBill pe aceeași lună: trebuie să coincidă la ban (stornourile sunt scăzute; proformele și facturile DEMO/«SIMULAT» nu intră). Dacă apare avertismentul roșu despre diferență, nu folosi cifrele și spune-mi. | Esențial | de verificat în luna de probă |
| 6 | **Perioada: presetări, interval liber și erori.** Pe «Vânzări»: «Azi», «Ieri», «Ultimele 7 zile», «Ultimele 30 de zile», «Luna aceasta» și «Luna trecută» schimbă perioada afișată («Perioada: …»); un interval liber valid se aplică; «2030-02-30» spune că datele trebuie să fie zile care există; un interval de peste 400 de zile spune «cel mult 400 de zile». Zilele sunt cele din fusul orar al magazinului. | Dacă ai timp | de verificat în luna de probă |
| 7 | **Vânzări și Încasat sunt două cifre diferite; grupările se adună la același total.** O comandă plasată într-o zi și plătită în alta apare în «Vânzări» la data plasării și în «Încasat» la data plății. «Pe luni» are totalul perioadei; «Pe produs», «Pe categorie» și «Pe brand» au «Valoare linii» (fără transport, înainte de cupon și puncte); «Pe județ» are totalul comenzilor. Fiecare tabel are rând de total și paginare. | Dacă ai timp | de verificat în luna de probă |
| 8 | **Raportul Stoc și valoarea inventarului.** «Rapoarte» → «Stoc»: cantitățile (fizic, angajat, rezervat, disponibil) și vederile «Sub prag» și «Fără stoc». Doar cu dreptul de a vedea costul (Owner sau Contabil) apare cardul «Valoarea inventarului», iar rândurile fără cost înregistrat spun «cost lipsă» (nu zero). | Dacă ai timp | de verificat în luna de probă |
| 9 | **Retururi, reduceri și clienți: doar agregate.** «Retururi» (pe motiv și pe stare), «Cupoane și vouchere» (cupoanele pe NUME, voucherele pe tip; niciun cod nu apare) și «Clienți» (noi și recurenți, doar numere). Nicăieri nu apar nume, emailuri, telefoane, adrese sau coduri. | Dacă ai timp | de verificat în luna de probă |
| 10 | **Rapoarte programate pe email.** Ca Owner: «Rapoarte» → «Rapoarte programate». Pornește «Vânzări», alege frecvența și un destinatar din listă (apar doar conturi de personal cu permisiunea raportului; nu există câmp pentru adrese libere), apoi «Colete întârziate»; salvează (apare în audit). Emailul pleacă la 08:00, ora magazinului (verifică în Mailpit, `http://localhost:8025`, a doua zi dimineață, cu workerul pornit): rezumat scurt și link către raport; fără atașament și fără date personale; un singur email pe perioadă, chiar dacă workerul se repornește. Dacă retragi rolul unui destinatar, nu mai primește nimic. | Dacă ai timp | de verificat în luna de probă |
| 11 | **Contorul «Facturi» din meniu.** Când există o factură eșuată (Bani → Facturi), în meniul din stânga «Facturi» arată un număr, la fel ca cardul «Facturi cu probleme» din Panou; dispare când nu mai e nimic de rezolvat. Un cont fără dreptul de facturi nu vede elementul. | Dacă ai timp | de verificat în luna de probă |
| 12 | **Panoul și rapoartele pe telefon și în ambele teme.** F12 → 390 px: fără derulare laterală a paginii (tabelele se derulează în propriul container), butoanele și legăturile au ținte de cel puțin 44 px; pe tema închisă textul se citește, iar linia punctată a graficului rămâne distinctă. Capturile pentru autorevizuire sunt în `local-data/capturi-20a/`. | Dacă ai timp | de verificat în luna de probă |

## Faza 19 — Actualizări

Fără migrații. **Dev serverul trebuie repornit** (s-a schimbat `packages/core`). Pașii 1, 2 și 6 se fac pe dev server; pașii 3 și 4 cer imagini Docker reale și ridicarea TEMPORARĂ a memoriei Docker (vezi «Memoria Docker» mai jos). Faza e în **modul B**: se îmbină abia după «aprobat» în `docs/AUTONOM-APROBARI.md`. Extensiile au fost scoase din fază (decizia utilizatorului, 2026-12-18): nu există nimic de verificat despre ele, în afară de faptul că magazinul se comportă ca înainte. **Dovada pe imagini reale (pașii 3 și 4) o faci tu, pe codul final: nu s-a făcut pe codul vechi.**

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | **«Actualizări» e doar pentru Owner; magazinul, editorul de pagini și blocurile se comportă ca înainte.** Autentificat ca Owner, în meniul din stânga, la «Setări» → «Întreținere», apare «Actualizări» (nu există «Extensii»). Într-o fereastră privată, un cont de rol Admin NU vede «Actualizări», iar `/admin/sistem/actualizari` nu îi arată ecranul. Apoi deschide vitrina (`/`, un produs, coșul), plasează o comandă cu ramburs și, în «Magazinul meu» → «Pagini», deschide o pagină: editorul și lista de blocuri sunt cele de dinainte (nicio schimbare). | Esențial | de verificat în luna de probă |
| 2 | **Ecranul «Actualizări» arată versiunea, jurnalul de modificări, istoricul și avertismentul de integritate.** Pe dev server: «Setări» → «Actualizări»: versiunea instalată (0.1.0), jurnalul cu «Versiunea 0.1.0 … Prima versiune a pachetului», istoricul «Nicio actualizare încă», integritatea «Fără manifest» (cu explicația dedesubt: normal în dezvoltare); «Verifică acum» ține statusul și arată «Verificat la …». Pe stiva de probă (după pasul 3), integritatea e «Niciun fișier modificat»; dacă modifici un fișier din imagine (de exemplu `docker compose -p ecom-update-probe … exec -u root app sh -c "echo // >> /app/apps/web/server.js"`) și apeși «Verifică acum», apare «Avertisment: fișiere modificate» cu fișierul listat, iar magazinul continuă să meargă. | Esențial | de verificat în luna de probă |
| 3 | **Actualizare reușită pe stiva de probă, cu două versiuni reale de imagine, datele intacte.** Urmează «Cum faci proba cu imagini» de mai jos, pașii A–E. La final, `verify` arată versiunea 0.2.0, martorul și numărul de comenzi neschimbate, iar «Setări» → «Actualizări» (pe stiva de probă, `http://magazin.localhost:8080`) arată în istoric «0.1.0 → 0.2.0, Reușită». | Esențial | de verificat în luna de probă |
| 4 | **Actualizare cu eșec provocat: revenire automată, baza și fișierele intacte, nicio comandă pierdută.** La pașii F–G de mai jos (o migrare de PROBĂ care pică, dintr-un fișier de probă, nu din cod de producție): `update.sh` se oprește la migrare, revine singur la 0.2.0 și restaurează copia. `verify` arată din nou 0.2.0, același martor și același număr de comenzi; istoricul are «0.2.0 → 0.3.0, Revenit la versiunea veche». | Esențial | de verificat în luna de probă |
| 5 | **Copia de siguranță are exact trei fișiere și `restore.sh` o restaurează** (aceeași verificare ca la 18b). Pe stiva de probă, după pasul 3, în `local-data\update-probe\backups` arhiva `ecom-backup-….tar.gz` are trei fișiere (`db.dump`, `storage.tar`, `MANIFEST.txt`): `tar -tzf <arhiva>`. Restaurarea ei pe o instalare de probă (`scripts/restore.sh --archive … --app-key-file … --yes`, ca în `docs/package/BACKUP-RESTORE.md`) aduce înapoi produsul, fișierul de pe volum și comanda. | Esențial | de verificat în luna de probă |
| 6 | **Ecranul «Actualizări» pe telefon și în ambele teme.** F12 → bara de dispozitive (390 px): fără derulare laterală, tabelele trec pe coloanele principale; treci pe tema închisă din meniul de utilizator: textul se citește, pastilele de integritate au text, nu doar culoare. | Dacă ai timp | de verificat în luna de probă |

### Memoria Docker (pașii 3 și 4)

Build-ul unei imagini cere 6–7 GB (`docs/package/BUILD-MEMORIE.md`); Docker Desktop are acum 4 GB. **Temporar, doar pentru probă:**

1. Închide Docker Desktop (clic dreapta pe pictogramă → «Quit Docker Desktop»).
2. Deschide `%UserProfile%\.wslconfig` (îl creezi dacă nu există) și pune: `[wsl2]` și, pe rândul următor, `memory=8GB`. Salvează. (Notează valoarea veche, probabil `4GB`.)
3. În PowerShell: `wsl --shutdown`, apoi pornește Docker Desktop. Verifică: `docker info --format '{{.MemTotal}}'` dă aproximativ 8 miliarde.
4. **La sfârșit:** readu în `.wslconfig` valoarea veche (`memory=4GB`), `wsl --shutdown`, pornește Docker Desktop. Șterge imaginile construite: `bash scripts/dev-update-probe.sh down`, apoi `docker rmi ecom-app:0.1.0 ecom-worker:0.1.0 ecom-app:0.2.0 ecom-worker:0.2.0 ecom-app:0.3.0 ecom-worker:0.3.0` (cele care există) și `docker builder prune` (cache-ul de build ocupă mulți GB).

### Cum faci proba cu imagini (proiectul `ecom-update-probe`, porturi proprii, fără Caddy)

Toate comenzile se dau din `X:\360\magazin`, într-un terminal Git Bash (sau `bash` din PowerShell). Scriptul `scripts/dev-update-probe.sh` lucrează DOAR pe proiectul `ecom-update-probe`
(nu atinge `ecom-dev`, dev serverul sau baza `ecom`). Cât ține proba, NU face commit pe `packages/config/src/version.ts`, `CHANGELOG.md` și `packages/db/prisma/migrations`
(scriptul le modifică temporar; `restore-tree` le readuce).

- **A. Versiunea 0.1.0** (arborele curent): `bash scripts/dev-update-probe.sh build` (zeci de minute prima dată), apoi `bash scripts/dev-update-probe.sh install`. Deschide `http://magazin.localhost:8080/install`, cu codul din `local-data\update-probe\probe.env` (linia `INSTALL_CODE`), și finalizează asistentul cu date minime. Apoi `bash scripts/dev-update-probe.sh seed` (adaugă un martor în bază și arată câte comenzi sunt) și plasează o comandă cu ramburs pe `http://magazin.localhost:8080`; rulează `seed` din nou pentru a vedea numărul de comenzi (notează-l) și `verify` (versiunea 0.1.0).
- **B. Versiunea 0.2.0:** `bash scripts/dev-update-probe.sh bump 0.2.0`, apoi `build` și `pack`. `pack` scrie `local-data\update-probe\releases\ecom-release-0.2.0.tar.gz` (și `.sha256`) și pune la loc imaginile 0.1.0 pe eticheta «current» (stiva rulează tot 0.1.0).
- **C. Verificare fără modificări:** `bash scripts/dev-update-probe.sh update local-data/update-probe/releases/ecom-release-0.2.0.tar.gz --dry-run`: arată «Arhivă validă», versiunile, planul și «Nu am modificat nimic». Opțional `--check`: în «Actualizări» apare «Disponibilă 0.2.0».
- **D. Actualizarea:** același comandă, fără `--dry-run`. Magazinul nu răspunde cât durează (zeci de secunde); la sfârșit «✅ Actualizare reușită: 0.1.0 → 0.2.0» și jurnalul de modificări.
- **E. Verifică:** `bash scripts/dev-update-probe.sh verify`: sănătate cu `"version":"0.2.0"`, martorul prezent, versiune în bază 0.2.0, **același număr de comenzi** ca înainte. Comanda plasată la A se vede în administrare. Pe `http://magazin.localhost:8080/admin/sistem/actualizari`: istoricul are intrarea reușită.
- **F. Eșec controlat:** `bash scripts/dev-update-probe.sh bump 0.3.0 --failing-migration` (adaugă o migrare de probă care pică pe o bază cu date, într-un folder de probă), apoi `build` și `pack` (arhiva 0.3.0).
- **G. Actualizarea care pică:** `bash scripts/dev-update-probe.sh update local-data/update-probe/releases/ecom-release-0.3.0.tar.gz`: ajunge la migrare, pică, revine la imaginile 0.2.0 și **restaurează copia**; mesajul final «ACTUALIZAREA NU S-A FĂCUT. Rulează versiunea 0.2.0…». Apoi `verify`: versiunea 0.2.0, martorul, **numărul de comenzi neschimbat**; istoricul din «Actualizări» arată «Revenit la versiunea veche». Jurnalul complet e în `local-data\update-probe\backups\update-<data>.log`.
- **H. Curățenie:** `bash scripts/dev-update-probe.sh restore-tree` (readuce `version.ts`, `CHANGELOG.md` și șterge migrarea de probă; verifică cu `git status` că arborele e curat), `bash scripts/dev-update-probe.sh down`, ștergerea imaginilor și readucerea memoriei Docker (vezi mai sus).

**Dacă nu vezi ce trebuie:** dacă `build` pică cu «out of memory» (cod 137), memoria Docker nu e ridicată (`docker info`); dacă `install` nu pornește, vezi `docker compose -p ecom-update-probe … logs app`; dacă un pas `update` spune «Imaginea … nu există local», rulează `install` înainte (stiva trebuie instalată din imaginile probei). Nu șterge `local-data\update-probe\backups`: acolo sunt copiile de siguranță.

**Nu s-a probat** (rămâne pentru Faza 21): actualizarea pe un VPS real, imagini transferate între două mașini, certificate reale, jobul de CI «actualizare de la fiecare versiune minoră».

## Faza 18d — Checklist de primi pași, audit de neutralitate și verificarea CSV

Două părți: **A.** verificarea în browser a cardului «Primii pași» (pe dev server și pe baza `ecom`, fără imagini Docker) și **B.** verificarea CSV pe PC-ul cu separatorul de listă «;» (nu blochează faza). Faza nu are migrații: dev serverul se repornește doar fiindcă s-a schimbat nucleul (`packages/core`).

### A. Cardul «Primii pași» din Panou

Condiții: dev serverul repornit, autentificat ca **Owner** pe `http://localhost:3000/admin`. Capturile de la autorevizuire sunt în `local-data\capturi-18d\`. Pașii se fac în ordine; «Ascunde lista» (pasul 12) se face ultimul, pentru că nu se poate reafișa din interfață.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | **Cardul apare și pașii au stare scrisă.** În «Panou de control», deasupra «Alerte de stoc», cardul «Primii pași»: titlu, o frază, «N din M pași obligatorii făcuți» și o listă. Fiecare pas are pastila «Făcut», «De făcut» sau «Nu se poate verifica acum» (scrisă, nu doar colorată) și o legătură spre un ecran. «Plata cu cardul» și «Alți administratori» au în plus «Opțional». | Esențial | de verificat în luna de probă |
| 2 | **Legăturile duc la ecranele existente.** Apasă pe rând «Datele firmei», «Logo-ul magazinului», «Emailul magazinului», «Paginile legale», «Produsele magazinului», «Livrarea», «Facturarea», «Adresa vizitatorilor»: fiecare deschide ecranul cu același nume (Setări → Datele firmei, Magazinul meu → Aspect și temă, Setări → Email, Magazinul meu → Pagini legale, Produse → Toate produsele, Setări → Livrare, Setări → Facturare, Setări → Securitate). Pasul «Păstrează APP_KEY…» nu are legătură, are un buton. | Dacă ai timp | de verificat în luna de probă |
| 3 | **Starea se schimbă singură, din datele reale.** La «Datele firmei» pune un CUI cu spații sau semne (de exemplu `RO 12-34`) și un IBAN prea scurt: după salvare (dacă ecranul le refuză, e corect) pasul rămâne «De făcut». Cu date valide și complete (denumire, CUI, adresă cu oraș și județ, email, telefon), la reîntoarcerea în Panou pasul e «Făcut». | Dacă ai timp | de verificat în luna de probă |
| 4 | **Email.** «Setări» → «Email»: serverul SMTP al probei (`localhost`, portul `1025`, adresa expeditorului) și «Trimite un email de test»; mesajul apare la `http://localhost:8025`. Abia după trimiterea reușită pasul «Emailul magazinului» devine «Făcut» (doar configurat, fără test, rămâne «De făcut»). | Dacă ai timp | de verificat în luna de probă |
| 5 | **Paginile legale: ciorna nu contează.** Cât «Termeni și condiții» și «Politica de confidențialitate» nu au o versiune PUBLICATĂ (o ciornă sau una doar revizuită nu ajunge), pasul «Paginile legale» rămâne «De făcut». Nu publica nimic ca să verifici asta, textele se revizuiesc cu un avocat. | Dacă ai timp | de verificat în luna de probă |
| 6 | **Doar citire.** Deschiderea Panoului nu schimbă nicio setare, nicio metodă de plată, de livrare sau de facturare și nu scrie nimic în «Jurnal de audit» (poți compara numărul de rânduri înainte și după mai multe reîncărcări). | Dacă ai timp | de verificat în luna de probă |
| 7 | **Memento-ul APP_KEY.** La pasul «Păstrează APP_KEY într-un manager de parole» apasă «Am salvat-o»: pasul devine «Făcut», butonul dispare și rămâne așa după reîncărcare. În «Jurnal de audit» apare `onboarding.appkey_saved`, o singură dată, fără nicio valoare. | Esențial | de verificat în luna de probă |
| 8 | **Un Admin (nu Owner) vede mai puțin.** Într-o altă fereastră privată, conectat ca un cont cu rolul Admin: cardul are doar pașii ecranelor lui (fără «Emailul», «Plata cu cardul», «Facturarea», «Adresa vizitatorilor», «Păstrează APP_KEY») și nu are «Ascunde lista». Un cont «Suport clienți» nu vede deloc cardul. | Esențial | de verificat în luna de probă |
| 9 | **Nicio valoare în pagină.** În fereastra Admin: clic dreapta → «Vizualizare sursă pagină» și caută IBAN-ul, telefonul sau emailul firmei: nu apar nicăieri în pagină (cardul primește doar stări). | Dacă ai timp | de verificat în luna de probă |
| 10 | **Ecran îngust și teme.** F12 → bara de dispozitive (390 px): cardul nu se derulează lateral, legăturile și butoanele se ating ușor. Treci și pe tema închisă (meniul de utilizator): textul și pastilele se văd clar. | Dacă ai timp | de verificat în luna de probă |
| 11 | **Se ascunde singur la final.** Pe o instalare proaspătă (`npm.cmd run dev:install-probe`, vezi pașii 18c), după ce toți pașii obligatorii sunt «Făcut» cardul dispare fără să apeși nimic; pașii opționali rămași nu îl țin pe ecran. | Dacă ai timp | de verificat în luna de probă |
| 12 | **«Ascunde lista».** (Pe instalarea de probă, nu pe `ecom`, fiindcă nu se poate reafișa din interfață.) Apasă «Ascunde lista»: dialogul «Ascunzi lista «Primii pași»?». «Anulează» nu schimbă nimic. Apoi «Ascunde lista» în dialog: cardul dispare din Panou, pentru toți utilizatorii, și rămâne ascuns după reîncărcare. În «Jurnal de audit» apare `onboarding.hide`, o singură dată. | Esențial | de verificat în luna de probă |

### B. Verificarea CSV pe un PC cu separatorul de listă «;»

Scop: un CSV generat de aplicație (UTF-16LE cu BOM, separat prin TAB, fără linia `sep=`) trebuie să se deschidă în Excel cu **coloanele separate** ȘI cu **diacriticele corecte**, și pe un Windows în română, unde separatorul de listă e «;». Pe PC-ul de dezvoltare separatorul e «,», deci proba nu s-a putut face acolo. Nu blochează îmbinarea fazei; punctul din `docs/06` rămâne `[ ]` până scrii rezultatul.

**Pas 1: află separatorul de listă al PC-ului.**

- Pe cale grafică: Windows → **Setări** → **Oră și limbă** → **Limbă și regiune** → **Formatul regional** → **Formate suplimentare** (sau, în Windows 11, caută «Regiune» în meniul Start, deschide «Setări regionale» și apasă «Formate suplimentare»). În fereastra «Personalizare format», la câmpul **Separator listă** vezi caracterul.
- Sau, într-un PowerShell:

```powershell
(Get-Culture).TextInfo.ListSeparator
```

Trebuie să scrie `;`. Dacă scrie `,`, acest PC nu e bun pentru verificare: ia un alt PC (sau schimbă temporar formatul regional în «Română (România)», apoi readu-l; nu schimba nimic altceva).

**Pas 2: pregătește fișierele (pe PC-ul de dezvoltare, în aplicație).**

1. **Export:** Produse → Toate produsele → «Exportă…» → format **«CSV (pentru Excel)»** → «Exportă». Se descarcă un fișier `export-produse-AAAA-LL-ZZ.csv`. Alege «Tot catalogul» sau un produs cu diacritice în denumire.
2. **Șablon:** Produse → Toate produsele → «Import» → «Șablon CSV». Se descarcă `sablon-import-produse.csv`.
3. Pune pe un stick sau în rețea, în același folder, ca să le ai pe PC-ul cu «;»: cele două fișiere `.csv` și `scripts\excel-csv-probe.ps1` (nimic altceva; scriptul nu are nevoie de restul depozitului).

**Pas 3: rulează sonda pe PC-ul cu «;».** Închide mai întâi Excel (scriptul refuză să pornească dacă rulează deja; nu schimbă setări Windows sau Excel și nu atinge fișierele tale, lucrează pe copii temporare). Într-un PowerShell, din folderul cu fișiere (înlocuiește calea):

```powershell
cd C:\Users\EU\Desktop\verificare-csv
```

```powershell
powershell -File .\excel-csv-probe.ps1
```

Rezultat așteptat: prima linie spune versiunea Excel și `separator de listă al Excel: ';'`, apoi 8 linii (V0…V7), câte una pe variantă de format. **Linia `V4 UTF-16LE BOM + TAB  (formatul CURENT)` trebuie să se încheie cu `MERGE (diacritice corecte, 3 coloane)`.** Notează și liniile celorlalte variante (sunt doar de comparație: unele pot arăta «diacritice STRICATE» sau «1 coloană», și asta e normal). Dacă V4 nu zice «MERGE», formatul aplicației nu merge pe acel Excel.

**Pas 4: sonda pe fișierele reale.** Aceeași comandă, cu fișierele descărcate:

```powershell
powershell -File .\excel-csv-probe.ps1 -Path .\sablon-import-produse.csv, .\export-produse-AAAA-LL-ZZ.csv
```

(înlocuiește `AAAA-LL-ZZ` cu data din numele fișierului). Pentru fiecare fișier scriptul arată `coloane: N`, primele două rânduri (cu diacriticele scrise ca `\uXXXX`) și un verdict. Trebuie să vezi `OK: coloane separate, fără semne de diacritice stricate în antet` la ambele. Mesajele `ATENȚIE: antetul conține Ã/Ä/È/Å` (diacritice citite greșit) sau `ATENȚIE: o singură coloană` înseamnă probleme.

**Pas 5: deschide fișierele cu dublu-click, ca un utilizator.** Dublu-click pe `sablon-import-produse.csv`, apoi pe exportul de produse. Ce trebuie să vezi, în fiecare:

- **coloanele separate**, fiecare antet în celula lui (nu tot antetul lipit într-o singură celulă, nu coloane cu «;» sau cu TAB vizibil);
- **diacriticele corecte** în antet și în date, de exemplu «Adresă», «Preț», «Șurub», «Țeavă», **nu** «AdresÄƒ», «PreÈ›», «Å¢eavÄƒ».

Închide fără să salvezi (nu modifica fișierele).

**Pas 6: notează rezultatul.** În tabelul de mai jos, scrie în coloana «Stare» `verificat, <data>, PC cu «;» (<versiunea Excel>)` dacă totul a fost în regulă, sau `problemă: <ce ai văzut>` (cu liniile V0…V7 copiate din ieșire și o captură a Excel-ului) și spune-mi într-o sesiune nouă, ca să deschid un punct în `docs/FINISAJE.md`. Dacă V4 sau fișierele reale nu merg, **nu reveni la UTF-8 cu `sep=`** fără o nouă probă (regula din `CLAUDE.md`, «Fișiere CSV pentru Excel»).

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 13 | **Separatorul de listă al PC-ului e «;»** (`(Get-Culture).TextInfo.ListSeparator` scrie `;`). | Dacă ai timp | de verificat în luna de probă |
| 14 | **Sonda fără parametri:** linia V4 se încheie cu «MERGE (diacritice corecte, 3 coloane)». | Dacă ai timp | de verificat în luna de probă |
| 15 | **Sonda pe șablon și pe export:** ambele dau «OK: coloane separate, fără semne de diacritice stricate în antet». | Dacă ai timp | de verificat în luna de probă |
| 16 | **Dublu-click în Excel pe șablon și pe export:** coloanele separate ȘI diacriticele corecte («Adresă», «Preț», «Șurub», nu «AdresÄƒ»). | Esențial | de verificat în luna de probă |

## Faza 18c — Asistentul de instalare `/install`

Verificarea se face pe build de producție, pe o bază de probă creată separat (`ecom_install_probe`), pe portul 3100. Nu atinge dev serverul (3000) și nici baza `ecom`. Toate comenzile: PowerShell, din `X:\360\magazin`, cu Docker Desktop pornit. **Build-ul cere circa 7 GB de memorie:** închide browserul și aplicațiile grele cât durează.

**Pregătire** (comenzile pe rând; ultima rămâne pornită și afișează codul de instalare):

```powershell
$env:NEXT_DIST_DIR = ".next-verificare"
```

```powershell
npm.cmd run build:web
```

```powershell
npm.cmd run dev:install-probe
```

Deschide `http://localhost:3100/install`. Codul e cel afișat în terminal (îl găsești și în `local-data\install-probe\probe.env`). Pașii de mai jos se fac în ordine. Contul de administrator din probă e unul de unică folosință.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | **Fără cod nu se deschide.** Vezi doar câmpul «Codul de instalare»; ceilalți pași sunt inactivi. Scrii un cod greșit → «Codul nu e corect.» Apoi scrii codul corect → «Cerințe», totul «În regulă», în afară de «Proxy-uri de încredere» («Atenție», valoare 0: proba nu are proxy). | Esențial | verificat, 2026-12-17 |
| 2 | **Reluarea.** «Continuă» → la pasul «Magazin» reîncarci pagina (F5): revii la «Magazin», cu pașii făcuți bifați. | Esențial | verificat, 2026-12-17 |
| 3 | **Parcurgerea completă.** Magazin (scrii o denumire) → Firmă (denumire, CUI, email, adresă) → Aspect (alegi «Bold», încarci o siglă PNG, vezi previzualizarea) → Email («Sari peste / Continuă») → Conținut (lași ciornele și meniurile bifate, **bifezi «Instalează date demo»**) → Administrator (nume, email, parolă de cel puțin 12 caractere) → «Instalarea s-a încheiat». Apoi «Autentificare» cu contul creat. La `http://localhost:3100/cautare` subsolul arată datele firmei. În «Magazinul meu» → «Pagini legale» cele 6 pagini au ciornă și **niciuna nu e publicată**. | Esențial | verificat, 2026-12-17 |
| 4 | **După finalizare asistentul nu mai există.** `http://localhost:3100/install` arată «Pagina nu a fost găsită», și după reîncărcare. | Esențial | verificat, 2026-12-17 |
| 5 | **Datele demo.** În vitrină sunt categoriile «Demo · …» și circa 20 de produse. «Setări» → «Date demo» → «Șterge datele demo» → confirmi → «Produse șterse: 20 …». După ce treci pe alt ecran, «Date demo» nu mai e în meniu. | Esențial | verificat, 2026-12-17 |
| 6 | **Email de test.** La o probă nouă (vezi curățenia), la pasul «Email»: server `localhost`, port `1025`, adresa expeditorului `magazin@example.test`, bifa «Trimite emailuri prin acest server» → «Salvează setările» → «Trimite un email de test»; mesajul apare la `http://localhost:8025`. | Dacă ai timp | verificat, 2026-12-17 |
| 7 | **Ecran îngust și consolă.** F12 → bara de dispozitive (390 px): pașii nu se derulează lateral; în «Console» niciun mesaj cu «Content Security Policy». | Dacă ai timp | verificat, 2026-12-17 |
| 8 | **install.sh generează codul.** `New-Item -ItemType Directory -Force local-data\install-probe`, apoi `& "C:\Program Files\Git\bin\bash.exe" scripts/install.sh --write-env-only --domain magazin.exemplu.ro --env-file local-data/install-probe/panou.env`: fișierul are `INSTALL_CODE`, iar codul apare o singură dată la sfârșitul ieșirii. | Dacă ai timp | verificat, 2026-12-17 |

**Curățenie** (întâi Ctrl+C în terminalul probei):

```powershell
npm.cmd run dev:install-probe -- --drop
```

```powershell
Remove-Item -Recurse -Force apps\web\.next-verificare
```

```powershell
git restore apps/web/tsconfig.json apps/web/next-env.d.ts
```

```powershell
Remove-Item Env:NEXT_DIST_DIR
```

## Faza 18b — Pachetul de producție (Docker, proxy, scripturi)

Toate comenzile se dau în PowerShell, din `X:\360\magazin`, cu Docker Desktop pornit. Proiectul de probă se numește `ecom-prod-probe` și nu atinge stiva `ecom-dev`. Porturile folosite: 8080 (magazinul) și 8026 (Mailpit, emailurile de probă). Parolele de probă sunt în `local-data/prod-probe/probe.env` (ignorat de git și de Docker). Adresa magazinului este `http://magazin.localhost:8080` (browserul o rezolvă singur; nu merge `localhost`).

### Punctul de control (imaginea și stiva de probă, fără Caddy)

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | **Pornești stiva.** `docker compose -p ecom-prod-probe -f docker/docker-compose.prod.yml -f docker/docker-compose.probe.yml --env-file local-data/prod-probe/probe.env up -d`, apoi `docker compose -p ecom-prod-probe -f docker/docker-compose.prod.yml -f docker/docker-compose.probe.yml --env-file local-data/prod-probe/probe.env ps` până când `app`, `worker`, `postgres` și `redis` arată «healthy» (`migrate` arată «Exited (0)»: e normal, rulează o dată). Deschizi `http://magazin.localhost:8080`: vitrina se deschide (goală, «Magazin online»). | Esențial | de verificat în luna de probă |
| 2 | **Creezi contul Owner.** `docker compose -p ecom-prod-probe -f docker/docker-compose.prod.yml -f docker/docker-compose.probe.yml --env-file local-data/prod-probe/probe.env run --rm migrate node /app/dist/cli/admin-create.mjs`; răspunzi la emailul, numele și parola cerute (parola nu se vede când o scrii). La `http://magazin.localhost:8080/autentificare` intri; ajungi în «Panou de control». | Esențial | de verificat în luna de probă |
| 3 | **Pregătești magazinul de probă, în admin.** «Setări» → «Datele firmei»: denumirea, CUI, telefon, email, adresa, IBAN, banca → «Salvează». «Setări» → «Email (SMTP)»: Server `mailpit`, Port `1025`, numele și adresa expeditorului (orice, de exemplu `magazin@example.test`), bifa «Trimite emailuri prin acest server» → «Salvează setările». «Setări» → «Plăți cu card»: la «DEMO (doar dezvoltare)» bifezi «Furnizor activ» → «Salvează»; sus, «Furnizorul folosit» = DEMO → «Salvează alegerea». «Produse» → «Toate produsele» → «Produs nou»: Titlu, SKU, Preț `199,00` → «Creează produsul»; fila «Stoc»: debifezi «Gestionează stocul acestui produs», «Disponibilitate» = «În stoc» → «Salvează»; fila «General»: «Stare» = «Activ» → «Salvează». | Esențial | de verificat în luna de probă |
| 4 | **Imaginea încărcată se vede.** «Imagini și fișiere» → «Alege fișiere» → o poză oarecare. La produs, fila «Imagini și fișiere» → «Adaugă din bibliotecă» → o alegi → «Alege 1 imagine». Pe pagina produsului din vitrină poza se vede. (Fișierul stă pe volumul de fișiere, nu într-un bucket.) | Esențial | de verificat în luna de probă |
| 5 | **Comanda cu plata DEMO se termină, iar emailul pleacă prin coadă.** În vitrină: produsul → «Adaugă în coș» → «Finalizează comanda»; completezi emailul (de exemplu `client@example.test`), telefonul, adresa (județ «Alba», localitate «Alba Iulia»); la livrare alegi «Curier DEMO», la plată «Card online», bifezi acordul → «Plasează comanda»; pe pagina «Plată DEMO» apeși «Plătește». Rezultat: ajungi la comanda cu plata reușită. La `http://localhost:8026` (Mailpit) apar două emailuri: «Comanda … a fost înregistrată» și «Am primit plata …». | Esențial | de verificat în luna de probă |
| 6 | **Redis păstrează blocările.** `docker compose -p ecom-prod-probe -f docker/docker-compose.prod.yml -f docker/docker-compose.probe.yml --env-file local-data/prod-probe/probe.env restart redis`; apoi reîmprospătezi `http://magazin.localhost:8080/admin`: rămâi conectat, fără să te autentifici din nou. | Dacă ai timp | de verificat în luna de probă |
| 7 | **Consola fără erori de politică.** Cu F12 → «Console» deschis, parcurgi vitrina, coșul, finalizarea și administrarea: niciun mesaj roșu cu «Content Security Policy». | Dacă ai timp | de verificat în luna de probă |
| 8 | **Curățenie.** `docker compose -p ecom-prod-probe -f docker/docker-compose.prod.yml -f docker/docker-compose.probe.yml --env-file local-data/prod-probe/probe.env down -v` (oprește proiectul de probă și îi șterge volumele; nu atinge `ecom-dev`); apoi `docker rmi ecom-prod-probe-app ecom-prod-probe-worker ecom-prod-probe-migrate` (imaginile de probă). | Dacă ai timp | de verificat în luna de probă |

**Înainte:** imaginile de probă au fost șterse la încheierea fazei (spațiu pe disc), deci prima instalare le construiește din nou (câteva minute și mult RAM: închide celelalte programe mari; build-ul de pe PC a cerut până la ~7 GB). Toate comenzile: PowerShell, din `X:\360\magazin`, Docker Desktop pornit. Magazinul de probă: `https://magazin.localhost:8443` (certificat intern: browserul avertizează, alegi «Continuă»). Proiectul `ecom-prod-probe` nu atinge `ecom-dev`.

**Înainte de pasul 1**, creezi folderul pentru fișierele de probă (`install.sh` nu creează folderul în care scrie fișierul de mediu): `New-Item -ItemType Directory -Force local-data\prod-probe`.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | **Instalarea cu `install.sh`, pe o instalare nouă.** `& "C:\Program Files\Git\bin\bash.exe" scripts/install.sh --project ecom-prod-probe --env-file local-data/prod-probe/instalare.env --compose-file docker/docker-compose.probe-caddy.yml --domain magazin.localhost:8443 --local-certs --skip-owner`. Rezultat: «Gata. Magazinul: https://magazin.localhost:8443»; în ieșire nu apare nicio parolă sau cheie. Fișierul `local-data/prod-probe/instalare.env` are `APP_KEY` și parolele generate. `docker compose -p ecom-prod-probe -f docker/docker-compose.prod.yml -f docker/docker-compose.probe-caddy.yml --env-file local-data/prod-probe/instalare.env ps`: `app`, `worker`, `postgres`, `redis` și `caddy` «healthy». Creezi Owner-ul: `docker compose -p ecom-prod-probe -f docker/docker-compose.prod.yml -f docker/docker-compose.probe-caddy.yml --env-file local-data/prod-probe/instalare.env run --rm migrate node /app/dist/cli/admin-create.mjs`; la `https://magazin.localhost:8443/autentificare` intri. «Setări» → «Securitate»: «Proxy-uri de încredere» = 1, fără avertisment. | Esențial | de verificat în luna de probă |
| 2 | **Copie de siguranță, apoi restaurare pe o instalare nouă: produsul, poza și comanda revin.** Mai întâi creezi date: un produs activ, în stoc, cu poză din «Imagini și fișiere» (ca la punctul de control, pașii 3–4), și o comandă cu ramburs și ridicare personală. Prin Git Bash pe Windows, scripturile de copie și restaurare strică altfel căile din container (`/app/storage` devine `C:/Program Files/Git/app/storage`), deci dai întâi, în aceeași fereastră PowerShell: `$env:MSYS_NO_PATHCONV = "1"` (pe un server Linux nu e nevoie). Apoi `& "C:\Program Files\Git\bin\bash.exe" scripts/backup.sh --project ecom-prod-probe --env-file local-data/prod-probe/instalare.env --compose-file docker/docker-compose.probe-caddy.yml --out local-data/prod-probe/backups --key-out local-data/prod-probe/chei` (scrie arhiva și, SEPARAT, `app-key-….txt`). Ștergi instalarea: `docker compose -p ecom-prod-probe -f docker/docker-compose.prod.yml -f docker/docker-compose.probe-caddy.yml --env-file local-data/prod-probe/instalare.env down -v`. Instalezi din nou cu alt fișier de mediu (în comanda de la pasul 1 pui `instalare2.env`) și restaurezi: `& "C:\Program Files\Git\bin\bash.exe" scripts/restore.sh --archive <arhiva> --app-key-file <cheia> --yes --project ecom-prod-probe --env-file local-data/prod-probe/instalare2.env --compose-file docker/docker-compose.probe-caddy.yml`. Rezultat: produsul, poza și comanda sunt la loc, te autentifici cu Owner-ul de dinainte. | Esențial | de verificat în luna de probă |
| 3 | **În imagini nu există fișiere de test.** `docker run --rm --entrypoint sh ecom-prod-probe-app -c "find /app -name node_modules -prune -o -type f \( -path '*/test/*' -o -name '*.test.ts' -o -name 'dev-*' -o -name 'seed-store.ts' -o -name 'e2e-support.ts' -o -name '.env*' \) -print"` și aceeași comandă cu `ecom-prod-probe-worker`. Rezultat: **nimic afișat** (listă goală) în amândouă. | Esențial | de verificat în luna de probă |
| 4 | **Un jeton de invitație nu apare în jurnalul de acces.** În browser deschizi `https://magazin.localhost:8443/admin/invitatie/JETON-DE-PROBA-123` (pagina spune că linkul nu e valid: e în regulă). Apoi `docker compose -p ecom-prod-probe -f docker/docker-compose.prod.yml -f docker/docker-compose.probe-caddy.yml --env-file local-data/prod-probe/instalare.env logs caddy | Select-String "JETON-DE-PROBA"`: **nu afișează nimic**; iar `docker compose -p ecom-prod-probe -f docker/docker-compose.prod.yml -f docker/docker-compose.probe-caddy.yml --env-file local-data/prod-probe/instalare.env logs caddy | Select-String "invitatie"` arată `/admin/invitatie/…`. | Esențial | de verificat în luna de probă |
| 5 | **CI verde pe cererea de îmbinare.** Pe GitHub, la PR-ul fazei `faza-18b`, toate verificările (inclusiv `check`) sunt verzi. | Esențial | de verificat în luna de probă |
| 6 | **Domeniu greșit refuzat.** `& "C:\Program Files\Git\bin\bash.exe" scripts/install.sh --check-only --domain https://magazin.ro/` spune să scrii doar domeniul, fără https:// și fără /; cu `--domain magazin.exemplu.ro` arată `APP_URL=https://magazin.exemplu.ro`. | Dacă ai timp | de verificat în luna de probă |
| 7 | **Profilul fără Caddy.** `& "C:\Program Files\Git\bin\bash.exe" scripts/install.sh --write-env-only --no-caddy --domain magazin.exemplu.ro --env-file local-data/prod-probe/panou.env`: fișierul are `COMPOSE_PROFILES=` gol și secrete generate; nu pornește nimic. (Instalarea pe un Coolify real nu s-a dovedit.) | Dacă ai timp | de verificat în luna de probă |
| 8 | **Simularea pentru permisiuni.** `docker compose -p ecom-prod-probe -f docker/docker-compose.prod.yml -f docker/docker-compose.probe-caddy.yml --env-file local-data/prod-probe/instalare.env run --rm migrate node /app/dist/cli/rbac-revoke.mjs support orders.refund`: spune «SIMULARE … Nu am modificat nimic» (doar cu `--apply` modifică). | Dacă ai timp | de verificat în luna de probă |
| 9 | **Curățenie.** `docker compose -p ecom-prod-probe -f docker/docker-compose.prod.yml -f docker/docker-compose.probe-caddy.yml --env-file local-data/prod-probe/instalare.env down -v`, apoi `docker rmi ecom-prod-probe-app ecom-prod-probe-worker ecom-prod-probe-migrate`. | Dacă ai timp | de verificat în luna de probă |

## Faza 18a — Securitate: antete, ecranul «Securitate», permisiune separată

**Pornire (o singură dată, din `X:\360\magazin`; nicio migrație):** oprește serverul de dezvoltare (Ctrl+C); `npm.cmd run db:backup`; `npm.cmd run db:seed` (adaugă permisiunea nouă la Owner; idempotent).

**Build de producție (pașii de mai jos se fac pe el):** în prima fereastră PowerShell, pe rând: `cd X:\360\magazin`, `$env:NEXT_DIST_DIR=".next-verificare"`, `npm.cmd run build:web`, `node scripts/in.mjs apps/web node_modules/next/dist/bin/next start --port 3000` (rămâne pornită; apare «Ready»). În a doua fereastră: `cd X:\360\magazin`, `npm.cmd run worker`. Adresa: `http://localhost:3000`. La final: Ctrl+C în ambele, `Remove-Item -Recurse -Force apps\web\.next-verificare`, apoi `git restore apps/web/tsconfig.json apps/web/next-env.d.ts`.

**Consola browserului:** tasta F12, fila «Console». O problemă de politică de conținut apare cu roșu și conține textul «Content Security Policy». Extensiile de browser pot produce asemenea mesaje; la îndoială, verifică într-o fereastră privată.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | **Totul arată și merge ca înainte.** Cu consola deschisă (F12), mergi prin magazin: pagina de start, o categorie, un produs, căutare, «Adaugă în coș», coșul, «Finalizează comanda», «Contul meu». Apoi în administrare: Panou, un produs (cu descrierea), «Imagini și fișiere», «Magazinul meu» → «Aspect și temă» (schimbă o culoare și vezi previzualizarea, FĂRĂ să salvezi). Repetă în tema întunecată (din meniul contului de administrare). Rezultat: paginile arată ca înainte și în consolă NU apare niciun mesaj roșu cu «Content Security Policy». | Esențial | de verificat în luna de probă |
| 2 | **Comanda cu plata DEMO se termină.** În «Setări» → «Plăți cu card», furnizorul «DEMO» e activ și ales. Pune un produs în coș, mergi până la plată, alege «Card online», bifează acordul și plasează. Pe pagina DEMO apasă butonul de plată reușită. Rezultat: ajungi la confirmare cu plata «reușită», fără mesaje roșii în consolă. | Esențial | de verificat în luna de probă |
| 3 | **Ecranul «Securitate» (ca Owner).** «Setări» → «Securitate». Schimbă «Invitațiile expirate se șterg după (zile)» din 30 în 45 și apasă «Salvează» («Setările de securitate au fost salvate.»). În «Jurnal de audit», rândul `settings.update` pentru `auth.adminInviteRetentionDays` arată valoarea veche (30) și cea nouă (45). Scrie 0 la «Parole greșite până la blocare»: mesajul «Scrie un număr întreg între 1 și 100.», cu cursorul pe câmp, și nimic nu se salvează. Pune valorile la loc. | Esențial | de verificat în luna de probă |
| 4 | **Un Admin nu intră.** Cu un cont cu rolul «Admin» (dacă nu ai unul: «Setări» → «Utilizatori» → invită, iar linkul îl găsești în http://localhost:8025): în meniul «Setări» NU apare «Securitate», iar adresa http://localhost:3000/admin/setari/securitate duce la «Acces interzis». (Că valorile nu se pot scrie fără permisiune e dovedit prin teste; din browser nu există alt drum.) | Esențial | de verificat în luna de probă |
| 5 | **Avertismentul despre proxy.** Pe PC-ul tău valoarea «Proxy-uri de încredere» e 0, deci sus pe ecranul «Securitate» apare «Aplicația nu vede adresa vizitatorilor». Scrie 1, salvează: avertismentul dispare. Pune la loc 0 (pe PC nu ai proxy) și salvează: apare din nou. | Esențial | de verificat în luna de probă |
| 6 | **Paginile sensibile se încarcă din nou.** Pe pagina de start, F12 → «Network» (Rețea), bifează «Doc». Intră pe un produs, apoi deschide coșul din sertar, apoi «Finalizează comanda». Rezultat: la coș și la finalizare apare câte o cerere de document nouă; în antetele ei (Headers) rândul `content-security-policy` conține `script-src 'self' 'nonce-…`. Pe pagina de start și pe produs, același rând NU are `script-src` (sunt servite din cache: decizia din 2026-12-14). | Dacă ai timp | de verificat în luna de probă |
| 7 | **Pagina de eroare veche.** Deschide http://localhost:3000/api/auth/error?error_description=text-de-proba. Rezultat: «Not Found», fără textul din adresă. | Dacă ai timp | de verificat în luna de probă |
| 8 | **Permisiunea se poate da.** «Setări» → «Roluri» → «Rol nou»: la zona setărilor, «Modifică setările de securitate…» se poate bifa (ca Owner). Nu salva rolul. | Dacă ai timp | de verificat în luna de probă |
| 9 | **Video și imagini.** Dacă ai un produs digital cu lecție de probă, «Vizionează»/previzualizarea de pe pagina produsului pornește fără mesaje de politică în consolă; imaginile produselor, bannerele și logo-ul se văd. | Dacă ai timp | de verificat în luna de probă |
| 10 | **Finalizarea cu internet lent (după reparația din 2026-12-14).** Pe build de producție, cu `http://localhost:3000`: pune un produs în coș și deschide `http://localhost:3000/cos`. F12 → «Network»: bifează «Disable cache», iar în lista de viteze (scrie «No throttling») alege «Slow 3G» (în Chrome-ul nou se numește «3G»). Apasă butonul de finalizare din coș. Cât pagina e apărută, dar estompată, încearcă să scrii în «Adresa de email» și să apeși «Continuă»: nu se întâmplă nimic. Când câmpurile devin normale, scrie emailul și telefonul și apasă «Continuă»: treci la pasul următor și nimic din ce ai scris nu dispare. La final pune viteza înapoi pe «No throttling» și debifează «Disable cache». | Esențial | de verificat în luna de probă |

## Mini-faza `curieri` — refuzul curierului se recunoaște după cod, nu după clasă

**Pornire:** nicio migrație. Pornești magazinul ca de obicei (`npm.cmd run dev:web`; dacă era deja pornit, repornește-l, ca să ia codul nou) și intri în administrare cu contul tău. Nu se vede nimic nou pe ecran: pașii verifică faptul că transportul costă exact ca înainte. Refuzul unui colet de către un curier NU se poate provoca din browser (dovedit doar prin teste).

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | **Toate verificările sunt verzi.** Pe GitHub, în depozitul magazinului: tabul «Pull requests», cererea «curieri». Jos, la verificări, toate au bifă verde (`lint-unit`, `integration`, `e2e-chromium (1)`, `(2)`, `(3)`, `e2e-isolated`, `e2e-s3`, `check`; fiecare de două ori). | Esențial | de verificat în luna de probă |
| 2 | **Produs obișnuit, preț neschimbat.** Deschide http://localhost:3000, pune în coș un produs mic cu clasa de livrare «Standard», apasă «Finalizează comanda», completează contactul și o adresă din România. La pasul de livrare apar aceeași ofertă de curier, cu același preț ca înainte, și «Ridicare personală» (dacă o ai pornită). Nu plasa comanda. | Esențial | de verificat în luna de probă |
| 3 | **Produs paletizat.** În administrare: «Produse» → «Toate produsele» → un produs de probă → câmpul «Clasă de livrare» → «Paletizat» → salvează. Pune-l în coș și mergi până la livrare: apare «Transport paletizat (marfă grea sau voluminoasă)», «Estimare: 1 palet.», cu prețul din «Setări» → «Transport paletizat» (implicit 350,00 lei), și niciun curier obișnuit. La final, pune clasa produsului cum era. | Esențial | de verificat în luna de probă |
| 4 | **Ecranul curierilor.** «Setări» → «Curieri»: pagina se deschide, singurul curier real e wootPRO (fără card «Sameday»), iar la el scrie «Încă netestat cu un cont real». Nu introduce chei și nu trece nimic în LIVE. | Esențial | de verificat în luna de probă |
| 5 | **Produs supradimensionat.** Ca la pasul 3, cu «Supradimensionat»: la livrare nu apare easybox, iar prețul e cel obișnuit pentru curierul tău (sau transportul de marfă DEMO, dacă niciun curier nu e ales). Pune clasa la loc. | Dacă ai timp | de verificat în luna de probă |
| 6 | **Ridicare personală.** La pasul de livrare alege «Ridicare personală»: costul e «Gratuit», ca înainte. | Dacă ai timp | de verificat în luna de probă |

## Mini-faza `ci-memorie` — build-ul din CI nu mai rămâne fără memorie

**Pornire:** nimic de pornit pe PC și nicio migrație; toate verificările se fac în browser, pe GitHub, în depozitul magazinului.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | **Toate verificările sunt verzi.** Deschide tabul «Pull requests», apoi cererea «ci-memorie». Jos, la verificări, toate au bifă verde: `lint-unit`, `integration`, `e2e-chromium (1)`, `(2)`, `(3)`, `e2e-isolated`, `e2e-s3` și `check` (fiecare apare de două ori: o dată pentru trimiterea ramurii și o dată pentru cerere). | Esențial | de verificat în luna de probă |
| 2 | **Limita nouă se vede în jurnal.** La verificarea `e2e-isolated` din cerere apasă «Details», apoi deschide pasul «Memorie pentru build (limita heap-ului Node și RAM)». Rezultat: rândul «Limita efectivă a heap-ului Node (MB):» urmat de un număr de peste 8000 (înainte era circa 4096), iar dedesubt tabelul cu memoria runner-ului (rândul «Mem:», în jur de 16000). | Esențial | de verificat în luna de probă |
| 3 | **După îmbinare.** Deschide tabul «Actions»: cea mai nouă rulare de pe `main` ajunge verde. | Esențial | de verificat în luna de probă |

## Faza 17d — SEO și marketing: feed Google Merchant, GA4, date structurate și audit SEO

**Pornire:** oprește serverul de dezvoltare (Ctrl+C); `npm.cmd run db:backup`; `cd X:\360\magazin\packages\db`; `npm.cmd run db:deploy` (migrația nouă `20261210120000_feed_category_mapping`: o tabelă nouă, fără să atingă date); `cd X:\360\magazin`; `npm.cmd run db:seed` (idempotent); `npm.cmd run dev:flag -- merchantFeed on`, `npm.cmd run dev:flag -- analytics on` și `npm.cmd run dev:flag -- reviews on` (pornesc funcțiile); `npm.cmd run dev:web`. Adresa: `http://localhost:3000`. Funcțiile sunt oprite implicit într-un magazin nou; le oprești cu `npm.cmd run dev:flag -- merchantFeed off`, `npm.cmd run dev:flag -- analytics off` și `npm.cmd run dev:flag -- reviews off`. **Nu se trimite nimic către Google în aceste verificări**: ID-ul de măsurare e unul de probă, iar feed-ul nu e înscris nicăieri.

Varianta cu build de producție (în locul serverului de dezvoltare), din `X:\360\magazin`: `$env:NEXT_DIST_DIR=".next-verificare"`, `npm.cmd run build:web`, `node scripts/in.mjs apps/web node_modules/next/dist/bin/next start --port 3000`; într-o a doua fereastră `npm.cmd run worker`. La final: Ctrl+C în ambele, `Remove-Item -Recurse -Force apps\web\.next-verificare`, apoi `git restore apps/web/tsconfig.json apps/web/next-env.d.ts`.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | **Feed-ul.** Deschide în browser `http://localhost:3000/feed/google.xml`. Rezultat: o pagină de text XML (nu o eroare); fiecare produs are `<g:id>` cu codul lui (SKU), `<g:price>` cu prețul de forma `199.00 RON` și `<g:availability>`. Alege un produs din listă, deschide pagina lui în magazin și compară: prețul de pe pagină (de exemplu «199,00 lei») trebuie să fie același număr ca în feed (`199.00`). Un produs ciornă NU apare în feed. Un produs FĂRĂ EAN apare în feed, fără `<g:gtin>` și cu `<g:identifier_exists>no</g:identifier_exists>`. | Esențial | de verificat în luna de probă |
| 2 | **Preț absurd.** În administrare, la un produs din feed, pune prețul la o sumă uriașă (de exemplu 60.000 lei) și salvează. În «Promovare» → «Feed Merchant» apasă «Regenerează acum». Rezultat: mesajul «Feed-ul a fost regenerat.»; apare o alertă roșie «… un preț peste plafonul de plauzibilitate și nu este în feed»; produsul a dispărut din `/feed/google.xml`; la «Excluse» apare cu motivul «Peste plafon». Pune prețul la loc, regenerează: produsul se întoarce în feed. | Esențial | de verificat în luna de probă |
| 3 | **Nimic înainte de acord.** În «Promovare» → «Analytics» scrie ID-ul de probă `G-TESTABC123` și apasă «Salvează» («Setarea a fost salvată.»). Deschide într-o fereastră privată prima pagină a magazinului, FĂRĂ să apeși nimic pe banda de cookie-uri. Apasă Ctrl+U și caută `<script src="https://www.googletagmanager`: nu trebuie să existe. (Textul «googletagmanager» poate apărea în datele paginii, dar nu ca etichetă `<script>`.) Pe banda de cookie-uri apasă «Acceptă tot», reîncarcă sursa cu Ctrl+U în aceeași filă nouă sau deschide F12 → «Rețea» și caută «gtag»: acum apare cererea către `googletagmanager.com` (în luna de probă ea chiar pleacă, deci folosește un ID de probă). Dacă retragi acordul din «Setările cookie-urilor» (debifezi «Statistici»), pagina se reîncarcă și scriptul nu mai apare. | Esențial | de verificat în luna de probă |
| 4 | **Recenzii în datele structurate.** Alege un produs care are cel puțin o recenzie aprobată («Clienți» → «Recenzii»). Deschide pagina lui în magazin, Ctrl+U și caută `AggregateRating`: apare, cu media și numărul de recenzii. Oprește funcția recenziilor (`npm.cmd run dev:flag -- reviews off`), așteaptă un minut (sau deschide alt produs cu recenzie, neîncărcat până acum) și caută din nou: nu mai apare nici `AggregateRating`, nici `Review`. Pornește-o la loc. | Esențial | de verificat în luna de probă |
| 5 | **Audit SEO.** Creează un produs nou (sau alege unul) și lasă gol câmpul «Descriere SEO». În «Promovare» → «Audit SEO» apasă cartela «Fără descriere SEO» (sau alege tipul din listă și «Filtrează»): produsul apare în listă, cu legătură către editor. Pagina nu modifică nimic și arată ora calculului. | Esențial | de verificat în luna de probă |
| 6 | **Feed oprit.** Oprește funcția: `npm.cmd run dev:flag -- merchantFeed off`. Rezultat: `http://localhost:3000/feed/google.xml` dă «404», iar «Feed Merchant» dispare din meniul «Promovare». Pornește-o la loc. | Dacă ai timp | de verificat în luna de probă |
| 7 | **Categorii Google.** «Feed Merchant» → «Categorii Google»: la o categorie scrie `632` (sau o cale ca «Home & Garden > Pool & Spa») și apasă «Salvează» (apare «Salvat»). Apasă «Regenerează acum» în «Stare»: în feed, produsele din acea categorie (și din subcategoriile ei fără corespondență proprie) au `<g:google_product_category>632</g:google_product_category>`. Produsele fără nicio corespondență rămân în feed; «Fără categorie Google» din «Stare» le numără. | Dacă ai timp | de verificat în luna de probă |
| 8 | **Setări feed.** «Feed Merchant» → «Setări feed»: schimbă plafonul (în lei) și «Feed-ul se reîmprospătează la fiecare (minute)», salvează («Setările au fost salvate.»). Cu plafonul coborât sub prețul unui produs, acela iese din feed după «Regenerează acum». Cu «Include produsele digitale» bifat, produsele digitale intră în feed. | Dacă ai timp | de verificat în luna de probă |
| 9 | **O singură comandă = un `purchase`.** Cu ID-ul de probă pus și cookie-urile acceptate, plasează o comandă cu ramburs. Pe pagina de confirmare apasă F12 → «Consolă» și scrie `dataLayer.filter((e) => e[1] === 'purchase').length`: rezultat `1`. Reîncarcă pagina și repetă: rezultat `0` (nu se retrimite). În eveniment nu apar emailul, numele, telefonul, adresa sau un cod de reducere (scrie `JSON.stringify(dataLayer)` și caută emailul tău: nu apare). | Dacă ai timp | de verificat în luna de probă |
| 10 | **Nimic în administrare.** Cu cookie-urile acceptate, deschide orice pagină din administrare, F12 → «Rețea»: nicio cerere către `googletagmanager.com` sau `google-analytics.com`. | Dacă ai timp | de verificat în luna de probă |
| 11 | **ID invalid.** În «Analytics» scrie `UA-12345-1` și apasă «Salvează». Rezultat: «ID-ul trebuie să aibă forma G-XXXXXXXXXX (litere mari și cifre).», cu cursorul pe câmp. Lasă câmpul gol și salvează: «Fără ID: nu se încarcă nimic.» | Dacă ai timp | de verificat în luna de probă |
| 12 | **Politica de cookie-uri.** În «Magazinul meu» → «Pagini legale» → «Politica de cookie-uri» apasă «Generează ciornă»: la «Statistici și marketing» apar `_ga` și `_ga_*` (Google, 730 de zile), iar la «strict necesare» doar cookie-urile magazinului. | Dacă ai timp | de verificat în luna de probă |
| 13 | **Sitemap și robots.** `http://localhost:3000/sitemap.xml`: conține produsele active, nu pe cele ciornă; fără `priority`. `http://localhost:3000/robots.txt`: conține `Disallow` pentru `/dezabonare-newsletter`, `/dezabonare-recenzii`, `/confirmare-newsletter` și NU conține `/feed`. | Dacă ai timp | de verificat în luna de probă |
| 14 | **Permisiuni.** Cu un cont cu rol de Depozit: în meniu nu apar «Feed Merchant», «Analytics» și «Audit SEO», iar adresele `/admin/marketing/feed-merchant`, `/admin/marketing/analytics` și `/admin/marketing/audit-seo` dau «Acces interzis». | Dacă ai timp | de verificat în luna de probă |
| 15 | **Link rupt în audit.** Adaugă în «Magazinul meu» → «Meniuri» un element către un produs, apoi pune produsul pe «Ciornă». «Audit SEO» → tipul «Link intern rupt»: elementul apare cu «ținta nu se vede în magazin». Pune produsul la loc: dispare la următorul calcul. | Dacă ai timp | de verificat în luna de probă |
| 16 | **Fără cod de bare.** «Feed Merchant» → «Stare»: apare nota «N produse se trimit fără cod de bare.» cu «Vezi produsele», care deschide «Avertizări»; fiecare rând are legătură spre produs. Completează la un produs un EAN valid și apasă «Regenerează acum»: dispare din listă și în feed are `<g:gtin>`. Pune un EAN cu ultima cifră greșită: apare cu «EAN invalid, nu s-a trimis», iar în feed nu are `<g:gtin>`. La «Excluse» nu mai există motivele «Fără EAN» și «EAN invalid». | Dacă ai timp | de verificat în luna de probă |

## Faza 17c — Newsletter cu dublu opt-in și coș abandonat

**Pornire:** oprește serverul de dezvoltare (Ctrl+C); `npm.cmd run db:backup`; `cd X:\360\magazin\packages\db`; `npm.cmd run db:deploy` (migrația nouă `20261209180000_newsletter_abandoned_cart`: trei tabele noi, fără să atingă date); `cd X:\360\magazin`; `npm.cmd run db:seed` (adaugă permisiunile «Promovare» rolurilor Owner, Admin și Manager); `npm.cmd run dev:flag -- newsletter on` și `npm.cmd run dev:flag -- abandonedCart on` (pornesc funcțiile); `npm.cmd run dev:web`. Adresa: `http://localhost:3000`. Emailurile de probă: `http://localhost:8025`. Emailurile pleacă prin lucrător: într-o a doua fereastră PowerShell, `npm.cmd run worker`. Funcțiile sunt oprite implicit într-un magazin nou; le oprești cu `npm.cmd run dev:flag -- newsletter off` și `npm.cmd run dev:flag -- abandonedCart off`.

Varianta cu build de producție (în locul serverului de dezvoltare), din `X:\360\magazin`: `$env:NEXT_DIST_DIR=".next-verificare"`, `npm.cmd run build:web`, `node scripts/in.mjs apps/web node_modules/next/dist/bin/next start --port 3000`; într-o a doua fereastră `npm.cmd run worker`. La final: Ctrl+C în ambele, `Remove-Item -Recurse -Force apps\web\.next-verificare`, apoi `git restore apps/web/tsconfig.json apps/web/next-env.d.ts`.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | **Pregătire.** În magazin, la subsol (jos de tot, pe prima pagină), caută zona «Newsletter». Scrie o adresă de email nouă (de exemplu `abonat1@exemplu.ro`) și apasă «Mă abonez». Rezultat: mesajul «Dacă adresa e validă, ți-am trimis un email. Apasă linkul din el ca să confirmi abonarea.» (același mesaj și dacă adresa era deja abonată). Sub câmp scrie textul acordului, cu «mementouri despre produsele rămase în coș». Deschide `http://localhost:8025`: a venit emailul «Confirmă abonarea la newsletter». În administrare: «Promovare» → «Abonați»: adresa apare cu starea «În așteptare». | Esențial | de verificat în luna de probă |
| 2 | Din emailul de confirmare apasă butonul «Confirmă abonarea» (el deschide o pagină cu un buton, nu confirmă singur). Rezultat: pagina cu butonul «Confirmă abonarea»; în «Abonați» adresa e încă «În așteptare». Apasă butonul de pe pagină. Rezultat: «Abonarea e confirmată»; în «Abonați» starea devine «Confirmat». În `http://localhost:8025` vine emailul «Bine ai venit!» cu un cod de forma `BV-…` (reducere de 10%, valabil 30 de zile, doar la prima comandă, o singură folosire). | Esențial | de verificat în luna de probă |
| 3 | Cu codul din email: adaugă un produs în coș, la «Ai un cupon?» scrie codul și apasă «Aplică», continuă comanda (poți alege «Ramburs»). Rezultat: în sumar apare reducerea, iar comanda se plasează. Apoi, într-o fereastră privată, pune din nou un produs în coș și încearcă același cod. Rezultat: «Codul nu poate fi folosit.» (o singură folosire). | Esențial | de verificat în luna de probă |
| 4 | Din emailul «Bine ai venit!» apasă «Dezabonează-te». Rezultat: pagina cu butonul «Mă dezabonez» (și o explicație că cererile de recenzie sunt altceva); în «Abonați» starea e încă «Confirmat». Apasă «Mă dezabonez». Rezultat: «Te-ai dezabonat»; în «Abonați» starea devine «Dezabonat». Nu mai vine niciun alt email de marketing pe acea adresă. | Esențial | de verificat în luna de probă |
| 5 | **Coș abandonat.** Pornește funcțiile (vezi «Pornire»). În administrare: «Promovare» → «Coș abandonat» → la «Cele trei momente» scrie `1, 4, 8` și apasă «Salvează setările». Cu un client cu cont și email verificat: «Cont» → «Date personale» → bifează «Vreau să primesc pe email oferte, noutăți și mementouri…». Pune un produs în coș și NU comanda. Cu lucrătorul pornit, după aproximativ 1–2 minute vine emailul «Ai uitat ceva în coș», cu numele produsului, butonul «Înapoi la coș» și linkul de dezabonare, fără prețuri și fără cupon. Apoi plasează comanda (sau golește coșul): în următoarele 10 minute nu mai vine niciun alt email de coș. Un client care NU a bifat «oferte și noutăți» și lasă un coș nu primește nimic. | Esențial | de verificat în luna de probă |
| 6 | Cu un cont cu rol de Depozit: în meniu nu apar «Abonați» și «Coș abandonat», iar adresele `/admin/marketing/abonati` și `/admin/marketing/cos-abandonat` dau «Acces interzis». | Dacă ai timp | de verificat în luna de probă |
| 7 | La comandă (pasul «Plată»), apare bifa «Vreau să primesc pe email oferte, noutăți…», NEBIFATĂ. Plasează o comandă ca oaspete cu o adresă nouă, cu bifa pusă: apare emailul de confirmare a abonării (nu ești abonat până nu apeși). Fără bifă: nu apare niciun abonat nou. | Dacă ai timp | de verificat în luna de probă |
| 8 | În «Abonați»: «Descarcă lista (CSV): toți», apoi deschide fișierul cu dublu-click în Excel. Rezultat: coloanele sunt separate (Email, Stare, Sursă, Acord dat la, Confirmat la, Dezabonat la) ȘI diacriticele sunt corecte (de exemplu «Sursă», «În așteptare», nu «SursÄƒ»). | Dacă ai timp | de verificat în luna de probă |
| 9 | În «Abonați», la un abonat: «Dezabonează» (cu confirmare) schimbă starea în «Dezabonat»; «Șterge» (cu confirmare, definitiv) îl scoate din listă. Căutarea după adresă și filtrul de sursă funcționează. | Dacă ai timp | de verificat în luna de probă |
| 10 | Oprește funcția: `npm.cmd run dev:flag -- newsletter off`. Rezultat (după cel mult 5 minute, sau imediat dacă o oprești din administrare): nu mai există formularul din subsol, bifa de la comandă și meniul «Abonați»; adresa `/confirmare-newsletter/…` dă 404. DAR linkul «Dezabonează-te» dintr-un email vechi merge în continuare. Pornește-o la loc cu `npm.cmd run dev:flag -- newsletter on`. | Dacă ai timp | de verificat în luna de probă |
| 11 | În cont, «Date personale»: debifează «Vreau să primesc pe email oferte, noutăți…». Rezultat: în «Abonați» abonatul devine «Dezabonat»; un coș lăsat după asta nu mai primește mementouri. «Descarcă datele» din cont conține secțiunea «marketing» (starea abonării și mementourile), iar ștergerea contului scoate abonatul din «Abonați». | Dacă ai timp | de verificat în luna de probă |
| 12 | În «Promovare» → «Abonați» → «Setări newsletter»: schimbă reducerea de bun venit (de exemplu 1500 = 15%), salvează și repetă pasul 1–2 cu o adresă nouă: emailul de bun venit arată 15%. Cu «Trimite un cupon de bun venit» debifat nu mai vine niciun cupon. | Dacă ai timp | de verificat în luna de probă |
| 13 | Pe pagina de dezabonare de la cererile de recenzie (din emailul unei cereri de recenzie, dacă ai unul) scrie și explicația despre ofertele și mementourile pe email, cu link la «Date personale». | Dacă ai timp | de verificat în luna de probă |

## Faza 17b — Recenzii de produs

**Pornire:** oprește serverul de dezvoltare (Ctrl+C); `npm.cmd run db:backup`; `cd X:\360\magazin\packages\db`; `npm.cmd run db:deploy` (migrația nouă `20261209120000_product_reviews`: patru tabele noi, fără să atingă date); `cd X:\360\magazin`; `npm.cmd run db:seed` (adaugă permisiunile «Recenzii» rolurilor Manager, Suport, Admin și Owner); `npm.cmd run dev:flag -- reviews on` (pornește funcția); `npm.cmd run dev:web`. Adresa: `http://localhost:3000`. Emailurile de probă: `http://localhost:8025`. Funcția e oprită implicit într-un magazin nou.

Varianta cu build de producție (în locul serverului de dezvoltare), din `X:\360\magazin`: `$env:NEXT_DIST_DIR=".next-verificare"`, `npm.cmd run build:web`, `node scripts/in.mjs apps/web node_modules/next/dist/bin/next start --port 3000`; într-o a doua fereastră `npm.cmd run worker`. La final: Ctrl+C în ambele, `Remove-Item -Recurse -Force apps\web\.next-verificare`, apoi `git restore apps/web/tsconfig.json apps/web/next-env.d.ts`.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | **Pregătire.** În magazin, cu un cont de client (creează unul și confirmă emailul din `http://localhost:8025`), comandă un produs cu «Ramburs». În administrare: «Comenzi» → comanda → «Marchează expediată», apoi «Marchează livrată». Apoi, în cont, deschide «Recenziile mele». Rezultat: produsul apare la «De evaluat». Apasă «Scrie o recenzie», alege 5 stele, scrie un titlu și un text de cel puțin 10 caractere, apasă «Trimite recenzia». Rezultat: apare mesajul de mulțumire, iar recenzia are starea «În așteptare». Deschide pagina produsului într-o fereastră privată: recenzia NU se vede (scrie «Nu sunt recenzii încă»). | Esențial | de verificat în luna de probă |
| 2 | În administrare: «Clienți» → «Recenzii» → deschide recenzia (cea din «În așteptare») → «Aprobă». Rezultat: starea devine «Publicată». Reîncarcă pagina produsului în fereastra privată (după cel mult un minut): apare recenzia cu «Achiziție verificată», media «5,0» și «1 recenzie»; în «Magazin», cardul produsului arată stelele. | Esențial | de verificat în luna de probă |
| 3 | Cu un al doilea client (care a cumpărat sau nu), scrie o recenzie de 1 stea, corectă, fără jigniri. Aprob-o din «Recenzii»: apare la fel pe pagina produsului (se publică și cele negative; nu există nicio regulă după stele). Apoi scrie o a treia recenzie cu un text jignitor, apasă în administrare «Respinge…», încearcă «Respinge recenzia» fără motiv (cere un motiv), alege «Conține limbaj abuziv sau instigator la ură» și confirmă. Rezultat: la clientul respectiv, în «Recenziile mele», starea «Respinsă» și motivul scris în clar; nu primește email pentru asta. | Esențial | de verificat în luna de probă |
| 4 | Cu un client care NU a cumpărat produsul, scrie o recenzie și aprob-o. Rezultat: pe pagina produsului apare FĂRĂ «Achiziție verificată». În lista din administrare are pastila «Fără insignă». | Esențial | de verificat în luna de probă |
| 5 | Oprește funcția: într-o fereastră PowerShell, `npm.cmd run dev:flag -- reviews off` (din `X:\360\magazin`). Rezultat (după cel mult un minut pe pagina produsului): nicio recenzie, nicio stea pe carduri, în cont dispare «Recenziile mele» (adresa `/cont/recenzii` dă 404), iar în meniul administrării dispare «Recenzii» sub «Promovare». Pornește-o la loc cu `npm.cmd run dev:flag -- reviews on`. | Esențial | de verificat în luna de probă |
| 6 | La o recenzie publicată, în administrare, scrie un «Răspuns public» și apasă «Răspunde». Rezultat: pe pagina produsului apare sub recenzie, cu «Răspunsul» urmat de numele magazinului tău. «Șterge răspunsul» îl scoate. | Dacă ai timp | de verificat în luna de probă |
| 7 | Ca autorul unei recenzii publicate, deschide «Recenziile mele» → «Editează», schimbă textul și salvează. Rezultat: recenzia devine «În așteptare» și dispare de pe pagina produsului până o aprobi din nou. | Dacă ai timp | de verificat în luna de probă |
| 8 | Scrie o recenzie cu textul `<script>alert(1)</script>` și aprob-o. Rezultat: pe pagina produsului și în administrare apare exact acest text, ca text; nu se deschide nicio fereastră de avertizare. | Dacă ai timp | de verificat în luna de probă |
| 9 | Cerere de recenzie pe email: «Clienți» → «Recenzii» → «Setări recenzii», «Trimite cererea la cel puțin atâtea zile după livrare» = 0, salvează. Marchează o comandă nouă ca livrată. Pornește lucrătorul (`npm.cmd run worker`, a doua fereastră PowerShell) și așteaptă aproximativ un minut (sau repornește-l). Deschide `http://localhost:8025`. Rezultat: un singur email «Cum a fost comanda …», cu butonul «Scrie o recenzie» și linkul «Nu mai primi cereri de recenzie». Repornește lucrătorul: nu mai vine alt email pentru aceeași comandă. | Dacă ai timp | de verificat în luna de probă |
| 10 | Din emailul de mai sus apasă «Nu mai primi cereri de recenzie». Rezultat: pagina spune «Gata, nu vei mai primi cereri de recenzie pe email» (și dacă funcția e oprită). În cont, la «Recenziile mele», scrie «Nu mai primești cereri…»; butonul «Primește din nou cereri de recenzie» le repornește. | Dacă ai timp | de verificat în luna de probă |
| 11 | Intră cu un cont de Depozit. Rezultat: nu vede «Recenzii» în meniu, iar adresa `/admin/marketing/recenzii` dă «Acces interzis». Adresa veche `/admin/recenzii` te duce la cea nouă. | Dacă ai timp | de verificat în luna de probă |
| 12 | În cont, «Date personale» → descarcă datele: fișierul conține recenziile tale (fără emailul altora sau identificatori de comandă). Apoi șterge contul unui client de probă care are recenzii: recenziile lui dispar de pe pagina produsului, iar media produsului se recalculează. | Dacă ai timp | de verificat în luna de probă |
| 13 | Pe telefon (sau o fereastră îngustă) deschide pagina produsului cu recenzii, formularul, «Recenziile mele», lista și detaliul din administrare. Rezultat: fără derulare laterală, butoanele se apasă ușor, stelele se aleg cu degetul. | Dacă ai timp | de verificat în luna de probă |

## Faza 17a — Cupoane de reducere

**Pornire:** oprește serverul de dezvoltare (Ctrl+C); `npm.cmd run db:backup`; `cd X:\360\magazin\packages\db`; `npm.cmd run db:deploy` (migrația nouă `20261208120000_discounts`: trei tabele noi și două coloane pe liniile comenzilor, fără să atingă date); `cd X:\360\magazin`; `npm.cmd run db:seed`; `npm.cmd run dev:web`. Adresa: `http://localhost:3000`. Conturi: proprietarul magazinului (administrare) și un cont de client cu emailul verificat (pentru retur).

Varianta cu build de producție (în locul serverului de dezvoltare), din `X:\360\magazin`: `$env:NEXT_DIST_DIR=".next-verificare"`, `npm.cmd run build:web`, `node scripts/in.mjs apps/web node_modules/next/dist/bin/next start --port 3000`; într-o a doua fereastră `npm.cmd run worker`. La final: Ctrl+C în ambele, `Remove-Item -Recurse -Force apps\web\.next-verificare`, apoi `git restore apps/web/tsconfig.json apps/web/next-env.d.ts`.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | Administrare → «Promovare» → «Reduceri» → «Cupon nou»: nume «Probă 10%», cod `PROBA10`, «Procent (%)» `10`, «Valoarea minimă a produselor (lei)» `100`, «Creează cuponul». Rezultat: pagina cuponului, cu starea «Activ». Apoi în magazin pune în coș produse de peste 100 de lei, deschide `/cos`, la «Ai un cupon?» scrie `proba10` și apasă «Aplică». Rezultat: «Cuponul PROBA10 este aplicat.», rând «Reducere cupon PROBA10» cu 10% din produse, totalul mai mic exact cu atât. | Esențial | de verificat în luna de probă |
| 2 | Continuă comanda cu ramburs până la capăt. Rezultat: pagina de confirmare arată «Reducere cupon PROBA10»; în administrare, la «Comenzi», comanda are rândul «Cupon PROBA10» cu aceeași sumă, iar totalul = produse − reducere + transport + taxa de ramburs. Verifică și emailul de confirmare (`http://localhost:8025`). | Esențial | de verificat în luna de probă |
| 3 | Creează un cupon cu «Folosiri în total» `1` și unul cu «Valabil până la» o dată de ieri. Folosește primul într-o comandă, apoi, într-o fereastră privată, încearcă pe rând: același cod, cel expirat și unul inventat. Rezultat: de trei ori exact același mesaj, «Codul nu poate fi folosit.». | Esențial | de verificat în luna de probă |
| 4 | Creează un cupon cu o singură folosire și plasează o comandă cu el prin «Transfer bancar», fără să o marchezi plătită. În administrare deschide comanda → «Anulează comanda…». Rezultat: în alt coș, același cod se aplică din nou. | Esențial | de verificat în luna de probă |
| 5 | Ca un client cu cont, comandă 2 bucăți dintr-un produs, cu cuponul `PROBA10`, prin «Transfer bancar», cu emailul contului. În administrare: «Marchează plătit…», apoi la expediere «Marchează expediată» și «Marchează livrată». În cont: comanda → «Solicită retur» pentru 1 bucată. În administrare, la retur: aprobă, trece AWB-ul, recepție, inspecție, rambursare. Rezultat: suma de rambursat = prețul unei bucăți minus 10%, nu prețul întreg. | Esențial | de verificat în luna de probă |
| 6 | «Cupon nou» cu «Tipul reducerii» «Transport gratuit». La comandă, cu un produs obișnuit și livrare prin curier: transportul devine «Gratuit», cu mesajul «Cuponul acoperă … din transport.». Cu un produs paletizat: transportul rămâne de plată și scrie «Cuponul nu acoperă transportul ales.». | Dacă ai timp | de verificat în luna de probă |
| 7 | La un cupon bifează «Nu se aplică grupurilor care au deja preț redus sau de partener» și încearcă-l din contul unui client din grupul «Partener». Rezultat: «Codul nu este valabil pentru tipul tău de cont.». | Dacă ai timp | de verificat în luna de probă |
| 8 | «Reduceri» → «Generează coduri»: nume «Lot de probă», prefix `PROBA`, «Număr de coduri» `5`, «Procent (%)» `5`, «Generează», apoi «Descarcă lista (CSV)». Deschide fișierul cu dublu-click în Excel. Rezultat: coloanele «Cod», «Nume», «Folosiri permise», «Valabil de la», «Valabil până la» sunt separate, iar diacriticele sunt corecte («Valabil până la», nu «pÃ¢nÄƒ»). | Dacă ai timp | de verificat în luna de probă |
| 9 | Cu facturarea de probă pornită, emite factura unei comenzi cu cupon. Rezultat: sub fiecare produs un rând «Reducere cupon: …» cu minus, iar totalul facturii = totalul comenzii. Cu puncte folosite pe aceeași comandă, rândul se numește «Reducere cupon și puncte: …». | Dacă ai timp | de verificat în luna de probă |
| 10 | Intră cu un cont de Depozit. Rezultat: meniul nu are «Promovare», iar adresa `/admin/marketing/reduceri` dă «Acces interzis». | Dacă ai timp | de verificat în luna de probă |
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
| 5 | Invită `manager-proba@exemplu.test` cu rolul «Manager», creează contul, conectează-te → «Imagini și fișiere» → încarcă o imagine. Rezultat: imaginea apare; deschisă, are «Salvează» și «Regenerează variantele», dar nu are «Șterge…». Ca proprietar, «Șterge…» există. | Esențial | de verificat în luna de probă |
| 6 | Ca proprietar: «Setări» → «Roluri» → «Rol nou»: nume «Sezonier», bifează «Vede comenzile», «Salvează rolul». Rezultat: rolul apare la «Roluri proprii»; în selector, permisiunile «Doar Owner» și «Gestionează utilizatorii și rolurile» sunt dezactivate, cu motivul scris. Rolurile de sistem se pot doar citi. | Dacă ai timp | de verificat în luna de probă |
| 7 | «Invită» un email și apoi, în «Invitații în așteptare», «Retrimite». Rezultat: în Mailpit apar două emailuri; linkul din primul spune că invitația nu mai poate fi folosită, al doilea merge. Apoi «Revocă»: nici al doilea nu mai merge. | Dacă ai timp | de verificat în luna de probă |
| 8 | «Invită» cu emailul unui client care are deja cont. Rezultat: «Există deja un cont cu acest email. Invitația creează numai conturi noi.» | Dacă ai timp | de verificat în luna de probă |
| 9 | «Setări» → «Șabloane email» → «Invitație în administrare». Rezultat: previzualizarea există, iar în loc de câmpurile de text scrie că textul e fix. | Dacă ai timp | de verificat în luna de probă |
| 10 | Pe telefon (sau o fereastră îngustă) deschide «Utilizatori» și «Roluri». Rezultat: fără derulare laterală, butoanele se apasă ușor. | Dacă ai timp | de verificat în luna de probă |

## Faza 16d — Pagini legale cu versiuni, consimțământ și cookie-uri

**Pornire:** oprește serverul de dezvoltare (Ctrl+C); `npm.cmd run db:backup`; `cd X:\360\magazin\packages\db`; `npm.cmd run db:deploy` (migrația nouă `20261204090000_legal_pages`, doar două tabele noi); `cd X:\360\magazin`; `npm.cmd run db:seed` (cele șase documente și permisiunile `legal.*`); `npm.cmd run dev:web`. Adresa: `http://localhost:3000`. Contul: proprietarul magazinului.

Varianta cu build de producție (în locul serverului de dezvoltare), din `X:\360\magazin`: `$env:NEXT_DIST_DIR=".next-verificare"`, `npm.cmd run build:web`, `node scripts/in.mjs apps/web node_modules/next/dist/bin/next start --port 3000`; într-o a doua fereastră `npm.cmd run worker`. La final: Ctrl+C în ambele, șterge `apps\web\.next-verificare`, apoi `git restore apps/web/tsconfig.json apps/web/next-env.d.ts`.

**⚠️ Înainte de pași:** o versiune publicată **nu se poate șterge sau edita**, nici pe baza de dezvoltare; se poate doar înlocui cu una nouă. După pașii de mai jos, baza ta va avea pagini legale de probă publicate, iar comenzile noi vor salva acordul pe versiunile lor. Dacă vrei să revii, ai copia făcută de `db:backup` de la pornire.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | «Magazinul meu» → «Pagini legale» → «Termeni și condiții» → «Generează ciornă». Rezultat: apare ciorna cu «Text template. Consultă un avocat înainte de lansare.», iar «Publică versiunea» e dezactivat cu «Publicarea cere «revizuit juridic» pe textul salvat.» Șterge tot textul (Ctrl+A), scrie „Termeni de probă, prima formă.”, «Salvează ciorna», «Marchează ca revizuit juridic» (scrie un nume) → «Marchează revizuită», «Publică versiunea» (scrie ce s-a schimbat) → «Publică versiunea 1». Deschide `/termeni-si-conditii`: textul tău, cu «Versiunea 1, în vigoare din …». | Esențial | de verificat în luna de probă |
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
| 1 | «Magazinul meu» → «Bannere» → «Banner nou»: nume „Anunț de probă”, loc «Bara de anunț», text „Livrare gratuită azi”, «Începe la» = ora de acum plus 3 minute, «Se termină la» = ora de acum plus 6 minute, «Creează bannerul». Într-o fereastră privată deschide `http://localhost:3000`, apoi reîncarcă după fiecare prag (cel mult un minut întârziere). Rezultat: înainte de start anunțul nu se vede; în interval se vede sus; după sfârșit dispare. | Esențial | de verificat în luna de probă |
| 2 | Cu blogul pornit (`npm.cmd run dev:flag -- blog on`): «Magazinul meu» → «Blog» → «Articol nou», titlu „Articol de probă”, «Creează ciorna», scrie un text, «Programează» pentru ora de acum plus 3 minute. În fereastra privată deschide `/blog` și `/blog/articol-de-proba`. Rezultat: înainte de oră articolul lipsește din listă și adresa lui dă «pagină de negăsit»; după oră (cel mult un minut) apare în ambele. | Esențial | de verificat în luna de probă |
| 3 | `npm.cmd run dev:flag -- blog off`, apoi reîncarcă `/blog` și adresa articolului. Rezultat: «pagină de negăsit», iar «Blog» dispare din meniul «Magazinul meu» din administrare. (Repornește-l cu `on` pentru pașii care urmează.) | Esențial | de verificat în luna de probă |
| 4 | În fereastra privată deschide `/contact`, completează numele, emailul și mesajul, bifează acordul, așteaptă câteva secunde, «Trimite mesajul». În administrare: «Clienți» → «Mesaje de contact». Apoi, în altă fereastră privată, conectat cu un cont de client obișnuit, deschide `http://localhost:3000/admin/continut/mesaje`. Rezultat: formularul spune «Mesajul a fost trimis. Mulțumim!»; mesajul apare «Nou» în căsuță; contul de client nu ajunge la căsuță. (Rolul «Editor de conținut», care vede conținutul dar nu mesajele, e acoperit de testele automate.) | Esențial | de verificat în luna de probă |
| 5 | Robotul: în fereastra privată, pe `/contact`, deschide consola browserului (F12) și rulează `document.querySelector('[data-contact-form] input[name=website]').value = 'robot'`, completează formularul și trimite-l. Rezultat: formularul spune că mesajul a fost trimis, dar în căsuță nu apare în nicio vedere, nici la «Spam». | Esențial | de verificat în luna de probă |
| 6 | «Produse» → «Colecții» → «Colecție nouă», atașează 3 produse, schimbă ordinea cu săgețile, «Salvează», «Vezi în magazin». Rezultat: pagina colecției arată produsele în ordinea aleasă (la sortarea «Recomandate»). | Dacă ai timp | de verificat în luna de probă |
| 7 | «Bannere» → «Banner nou» pe «Deasupra paginii de start», cu o imagine din «Imagini și fișiere» și un titlu. Pagina de start îl arată. În «Imagini și fișiere» încearcă să ștergi imaginea. Rezultat: refuz «Fișierul este folosit» cu legătura spre banner; la fel pentru coperta sau o imagine dintr-un articol. | Dacă ai timp | de verificat în luna de probă |
| 8 | Două bannere active pe același loc, cu priorități 10 și 20. Rezultat: se vede doar cel cu 20; după ce îl dezactivezi din listă, apare celălalt. | Dacă ai timp | de verificat în luna de probă |
| 9 | `npm.cmd run dev:flag -- faq on`. «Magazinul meu» → «Întrebări frecvente»: o categorie „Livrare”, trei întrebări (una lăsată «Ciornă»). Deschide `/intrebari-frecvente` și umblă cu Tab și Enter. Rezultat: doar cele publicate, grupate, cu răspunsul închis până îl deschizi. Apoi `npm.cmd run dev:flag -- faq off`: pagina dă «de negăsit». | Dacă ai timp | de verificat în luna de probă |
| 10 | Trimite din `/contact` un mesaj cu trei adrese web în text. Rezultat: formularul arată la fel ca de obicei, mesajul apare doar la vederea «Spam». | Dacă ai timp | de verificat în luna de probă |
| 11 | Deschide un mesaj, «Marchează rezolvat», apoi «Mută la spam». Trimite două mesaje de pe aceeași adresă, deschide unul și apasă «Șterge toate mesajele acestui email». Rezultat: dispar doar mesajele de pe acea adresă, după confirmare. | Dacă ai timp | de verificat în luna de probă |
| 12 | «Setări» → «Firmă»: completează telefonul, adresa și «Programul de contact», pune păstrarea 400 de zile, «Salvează», deschide `/contact`. Rezultat: datele completate (ce e gol lipsește), legătura «Deschide în Google Maps», iar textul de lângă bifă spune «400 de zile». Pune la loc 365. | Dacă ai timp | de verificat în luna de probă |
| 13 | Dacă ai destinatari interni și SMTP configurate («Setări» → «Email», în dezvoltare Mailpit): trimite un mesaj din `/contact`. Rezultat: în cel mult jumătate de minut sosește «Mesaj nou din formularul de contact» cu numele, emailul și textul; cine a scris nu primește nimic. | Dacă ai timp | de verificat în luna de probă |
| 14 | Îngustează fereastra cât un telefon și deschide «Bannere», «Blog», «Întrebări frecvente», «Mesaje de contact», `/blog`, `/intrebari-frecvente` și `/contact`. Rezultat: fără derulare laterală. | Dacă ai timp | de verificat în luna de probă |
| 15 | «Produse» → «Toate produsele» → un produs → «Variante» → «Editează varianta …»: la «Greutate (grame)» scrie 1500, «Salvează varianta», redeschide varianta. Rezultat: greutatea 1500 rămâne. Cu „1500,5” apare eroare la câmp; cu câmpul gol se salvează fără greutate. | Dacă ai timp | de verificat în luna de probă |

## Faza 16b — Șabloane de pagină, previzualizarea ciornei, blocuri salvate și produse alese manual

**Pornire:** oprește serverul de dezvoltare (Ctrl+C); `npm.cmd run db:backup`; `cd X:\360\magazin\packages\db`; `npm.cmd run db:deploy` (migrația nouă `20261202150000_cms_block_presets`, doar două tabele noi); `cd X:\360\magazin`; `npm.cmd run dev:web`. Adresa: `http://localhost:3000`. Contul: proprietarul magazinului.

Varianta cu build de producție (în locul serverului de dezvoltare), din `X:\360\magazin`: `$env:NEXT_DIST_DIR=".next-verificare"`, `npm.cmd run build:web`, `node scripts/in.mjs apps/web node_modules/next/dist/bin/next start --port 3000`; într-o a doua fereastră `npm.cmd run worker`. La final: Ctrl+C în ambele, șterge `apps\web\.next-verificare`, apoi `git restore apps/web/tsconfig.json apps/web/next-env.d.ts`.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | «Magazinul meu» → «Pagini» → «Pagină nouă»: titlu „Catalogul nostru”, adresă „catalogul-nostru”, alege «Catalog», «Creează ciorna». Rezultat: editorul cu 5 blocuri: Produse, Produse, Categorii evidențiate, Bandă de beneficii, Mărci. | Dacă ai timp | de verificat în luna de probă |
| 2 | Deschide `http://localhost:3000` într-o fereastră privată. În editorul «Pagina de start» (dacă ai pus text sau imagine în blocul Hero și vrei să le păstrezi, apasă întâi «Salvează ca bloc salvat» pe el) apasă «Aplică un șablon», alege «Accent pe imagine», apoi «Înlocuiește blocurile». Rezultat: dialogul spune câte blocuri se înlocuiesc; apare «Șablonul «Accent pe imagine» a fost aplicat în ciornă. Publicul nu s-a schimbat.»; fereastra privată, reîncărcată, arată pagina veche. | Esențial | de verificat în luna de probă |
| 3 | Apasă «Publică». Rezultat: fereastra privată arată «Campanie de sezon». (Ca să revii la compoziția de la instalare: «Aplică un șablon» → «Clasic» → «Publică».) | Dacă ai timp | de verificat în luna de probă |
| 4 | În editorul «Catalogul nostru» apasă «Previzualizează ciorna». Rezultat: filă nouă cu pagina și banda «Previzualizare — conținut nepublicat», fără bannerul de cookie-uri. | Dacă ai timp | de verificat în luna de probă |
| 5 | Copiază adresa acelei file într-o fereastră privată nouă. Rezultat: pagina de autentificare, fără conținutul ciornei. | Esențial | de verificat în luna de probă |
| 6 | În editor schimbă «Titlu» (sus, în «Setările paginii») fără să salvezi. Rezultat: «Previzualizează ciorna» e dezactivat și scrie «Salvează ciorna ca să vezi modificările.» | Dacă ai timp | de verificat în luna de probă |
| 7 | «Salvează ciorna», apoi «Previzualizează ciorna». Rezultat: fila nouă arată titlul nou. | Dacă ai timp | de verificat în luna de probă |
| 8 | Adaugă un bloc «Text liber», scrie „Livrăm în toată țara.”, apasă «Salvează ca bloc salvat», numele „Livrare”. Pe pagina «Despre noi» (sau o pagină nouă): «Inserează bloc salvat» → «Inserează» lângă „Livrare”, schimbă textul copiei, «Salvează ciorna». «Magazinul meu» → «Blocuri salvate». Rezultat: „Livrare” arată textul vechi. | Dacă ai timp | de verificat în luna de probă |
| 9 | Încarcă o fotografie nouă în «Imagini și fișiere». Pe o pagină adaugă «Text cu imagine», alege fotografia, completează titlul și textul alternativ, «Salvează ca bloc salvat» cu numele „Poză”, apoi șterge blocul din pagină. În «Imagini și fișiere» încearcă să ștergi fotografia. Rezultat: refuz «Fișierul este folosit» cu legătura «Bloc salvat: Poză». După ce ștergi „Poză” din «Blocuri salvate», fotografia se poate șterge. | Esențial | de verificat în luna de probă |
| 10 | Pe «Despre noi» adaugă blocul «Produse», «Sursa produselor» → «Alese manual», caută un cuvânt din numele produselor, «Adaugă» la 3 produse care în magazin apar «În stoc» sau «La comandă», schimbă ordinea cu săgețile (sau prin tragere), «Publică», deschide pagina. Rezultat: cele 3 produse, în ordinea aleasă. | Dacă ai timp | de verificat în luna de probă |
| 11 | Trece unul dintre ele în ciornă din «Produse» → «Toate produsele», apoi reîncarcă pagina publică. Rezultat: produsul lipsește, celelalte rămân; în editor apare la el «Nu se vede în magazin». | Esențial | de verificat în luna de probă |
| 12 | Îngustează fereastra cât un telefon și deschide «Blocuri salvate», «Pagină nouă» și editorul unei pagini. Rezultat: fără derulare laterală; pe cardul unui bloc ștergerea stă în colțul din dreapta-sus. | Dacă ai timp | de verificat în luna de probă |
| 13 | Într-o fereastră privată, conectat cu un cont de client obișnuit, deschide `http://localhost:3000/admin/continut/pagini` și adresa previzualizării. Rezultat: ajungi la contul de client, nu la pagini și nu la previzualizare. | Esențial | de verificat în luna de probă |

## Faza 16a — Pagini, homepage din blocuri și meniuri

**Pornire:** oprește și repornește serverul de dezvoltare (nucleul s-a schimbat), apoi din `packages\db` `npm.cmd run db:deploy` (migrația nouă `20261202120000_cms_pages_menus`), apoi din rădăcina proiectului `npm.cmd run db:seed`. Adresa: `http://localhost:3000`. Contul: proprietarul magazinului.

Varianta cu build de producție (în locul serverului de dezvoltare), din `X:\360\magazin`: `$env:NEXT_DIST_DIR=".next-verificare"`, `npm.cmd run build:web`, `node scripts/in.mjs apps/web node_modules/next/dist/bin/next start --port 3000`; într-o a doua fereastră `npm.cmd run worker`. La final: Ctrl+C în ambele, șterge `apps\web\.next-verificare`, apoi `git restore apps/web/tsconfig.json apps/web/next-env.d.ts`.

| Nr. | Pas | Importanță | Stare |
| --- | --- | --- | --- |
| 1 | Deschide `http://localhost:3000` într-o fereastră privată. Rezultat: pagina de start arată ca înainte (titlul mare, banda cu 4 beneficii, categorii, produse recomandate, mărci). În subsol rămân doar «Termeni și condiții» și «Politica de confidențialitate»; coloana «Informații» lipsește (e goală). | Dacă ai timp | de verificat în luna de probă |
| 2 | În fereastra obișnuită, conectat ca proprietar: meniul din stânga «Magazinul meu» → «Pagini» → «Pagina de start». În blocul «1. Hero» scrie în «Titlu» „Piscine pentru acasă” și apasă «Salvează ciorna». Rezultat: «Ciorna a fost salvată.» și «Ciornă cu modificări nepublicate»; fereastra privată, reîncărcată, arată titlul vechi. | Esențial | de verificat în luna de probă |
| 3 | Apasă «Publică». Rezultat: «Pagina a fost publicată.»; fereastra privată arată titlul nou. | Dacă ai timp | de verificat în luna de probă |
| 4 | Meniul «Imagini și fișiere» → «Alege fișiere» → `local-data\foto-hero\piscina-exterior.webp`, așteaptă «Gata». Înapoi în «Pagina de start», blocul Hero → «Alege imaginea» → alege fotografia → «Alege 1 imagine», completează «Text alternativ (obligatoriu)», apasă «Publică». Rezultat: pe calculator imaginea apare în dreapta titlului; pe telefon (sau fereastră îngustă), sub titlu și buton. | Dacă ai timp | de verificat în luna de probă |
| 5 | La blocul «1. Hero» apasă «Mută jos», apoi «Publică». Rezultat: pe pagina de start banda de beneficii e deasupra titlului. Revino cu «Mută sus» și «Publică». | Dacă ai timp | de verificat în luna de probă |
| 6 | «Magazinul meu» → «Pagini» → «Pagină nouă»: «Titlu» „Despre noi” (adresa se propune `despre-noi`) → «Creează ciorna». La «Tip de bloc» alege «Text liber» → «Adaugă bloc», scrie o frază → «Salvează ciorna». Deschide `http://localhost:3000/despre-noi`. Rezultat: pagina nu e găsită. | Esențial | de verificat în luna de probă |
| 7 | Apasă «Publică» și reîncarcă `/despre-noi`. Rezultat: se văd titlul și fraza. | Dacă ai timp | de verificat în luna de probă |
| 8 | «Magazinul meu» → «Meniuri», la «Subsol: Informații» → «Adaugă element», «Tip de legătură» «Pagină» → «Alege ținta» → «Despre noi» → «Salvează meniurile». Rezultat: «Meniurile au fost salvate.»; în subsolul magazinului apare coloana «Informații» cu «Despre noi». | Dacă ai timp | de verificat în luna de probă |
| 9 | «Pagină nouă» cu «Adresă» `cos` → «Creează ciorna». Rezultat: refuz, «Adresa «/cos» este folosită de magazin…». | Dacă ai timp | de verificat în luna de probă |
| 10 | «Imagini și fișiere» → deschide fotografia → «Șterge…» → «Șterge definitiv». Rezultat: «Fișierul este folosit», cu legătură spre «Pagina de start»; fotografia rămâne. | Esențial | de verificat în luna de probă |
| 11 | Deschide `http://localhost:3000/sitemap.xml` (Ctrl+F5). Rezultat: conține `/despre-noi`. | Dacă ai timp | de verificat în luna de probă |
| 12 | În «Despre noi» apasă «Retrage din publicare» și confirmă. Rezultat: `/despre-noi` nu mai e găsită, legătura dispare din subsol, în «Meniuri» apare «țintă lipsă», iar `/sitemap.xml` (Ctrl+F5) nu o mai conține. | Esențial | de verificat în luna de probă |
| 13 | Într-o altă fereastră privată creează un cont nou de client la `/inregistrare`, apoi deschide `/admin/continut/pagini`. Rezultat: ești trimis în afara administrării; ecranul «Pagini» nu se vede. | Esențial | de verificat în luna de probă |
