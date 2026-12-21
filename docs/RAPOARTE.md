# Rapoarte, indicatori și alerta «colet întârziat» (Faza 20a)

Document de referință pentru ce înseamnă fiecare cifră din Panou, din rapoarte, din exporturi și din emailurile programate. Totul e **doar citire și raportare** peste datele existente: nu se scrie în comenzi, plăți, stoc, facturi, expedieri, vouchere sau clienți, nu se apelează curieri sau programul de facturare și nu se recalculează nimic cu motorul de prețuri. Singurele scrieri noi sunt setările (`Setting`, cu audit), notificările interne și istoricul exporturilor.

Întrebările de verificat de către contabil sunt în `docs/INTREBARI-CONTABIL.md` (secțiunea «Faza 20a»).

## 1. Reguli comune

| Regulă | Valoare |
| --- | --- |
| Ziua | ziua LOCALĂ a magazinului (`regional.timezone`), nu UTC; o zi = de la 00:00 la 24:00, ora locală |
| Interval | presetări (azi, ieri, ultimele 7 zile, ultimele 30 de zile, luna aceasta, luna trecută) sau interval liber; **cel mult 400 de zile** (peste: mesaj clar, nu se trunchiază) |
| Perioada anterioară | aceeași durată, imediat înainte de interval; variația se arată în procente cu **o zecimală**; când perioada anterioară e 0, se arată «—» (nu «∞», nu «0%») |
| Sumele | cele STOCATE (comenzi, plăți, rambursări, retururi, vouchere, facturi), numere întregi în bani; niciodată recalculate cu motorul de prețuri, niciodată `float` |
| Permisiuni | `reports.read`: numere (comenzi, bucăți, retururi, colete, stoc în bucăți); `reports.financial`: sume în bani, TVA, valoarea stocului, valori medii. Fără `reports.financial`, coloanele și cardurile cu bani **nu se trimit deloc** către client. Costul de achiziție intră doar cu `products.cost.view` (în 20a doar în «valoarea inventarului») |
| Cache | paginile de raport sunt dinamice, fără cache partajat |
| Date personale | nicio cifră, tabel, export sau email nu conține nume, email, telefon, adresă sau coduri de cupon/voucher |

## 2. Definițiile indicatorilor

| Indicator | Formulă | Sursă | Permisiune |
| --- | --- | --- | --- |
| **Comenzi plasate** | numărul comenzilor cu `status` ≠ `cancelled` și ≠ `draft`, după `placedAt` (ziua locală) | `order` | `reports.read` |
| **Vânzări** | suma `totalMinor` (cu TVA, transport inclus, înainte de voucher și de plata din puncte) a comenzilor plasate, după `placedAt` | `order.totalMinor` | `reports.financial` |
| **Încasat** | plățile confirmate (`capturedAt` setat, stare `paid` sau `refunded`), după `capturedAt`, **minus** rambursările confirmate (`status` = `confirmed`), după `confirmedAt` | `payment.amountMinor`, `refund.amountMinor` | `reports.financial` |
| **Valoare medie a comenzii** | Vânzări ÷ Comenzi plasate, împărțire întreagă cu rotunjire la cel mai apropiat ban (jumătățile în sus: `(2·V + C) ÷ (2·C)`); 0 comenzi → «—» | derivat | `reports.financial` |
| **Plăți care cer atenție** | aceeași condiție ca contorul «Plăți» din meniu (`paymentCounters.attention`: plăți cu cardul cu atenție deschisă sau rambursare deschisă); nu se definește a doua oară | `payment`, `refund` | `payments.read` (cifra e fără sume), legătură spre ecranul plăților |
| **Retururi deschise** | retururi în stările din `OPEN_RETURN_STATUSES` (`requested`, `approved`, `awaiting_shipment`, `received`, `inspected`): nici `refunded`, nici `rejected`, nici `cancelled` | `return_request` | `returns.view` |
| **Colete întârziate** | vezi §3 | `shipment`, `shipment_event` | `reports.read` |
| **Facturi cu probleme** | `countInvoicesNeedingAttention`: documente cu `status` = `failed` sau `lastErrorCode` = `INVOICE_TOTAL_MISMATCH` — aceeași sursă ca alerta «Factura nu s-a putut emite» din clopoțel; același număr în Panou și în contorul «Facturi» din meniu | `invoice` | `invoices.read` |

**«Vânzări» și «Încasat» sunt două cifre diferite și se etichetează mereu clar.** Vânzările sunt valoarea comenzilor la data plasării; încasatul e banii intrați efectiv, la data plății, minus banii ieșiți prin rambursări. O comandă plasată luna aceasta și plătită luna viitoare apare în Vânzări acum și în Încasat atunci.

Voucherul cadou **nu** e reducere, ci metodă de plată: nu intră în «Încasat» (banii au intrat la cumpărarea voucherului, nu la folosirea lui) și nu scade «Vânzări» (`totalMinor` e totalul dinaintea voucherului).

## 3. Colete întârziate

Doar citire din datele deja sincronizate (`Shipment`, `ShipmentEvent`). Nu se apelează curierii, nu se declanșează sincronizări, nu se schimbă nicio stare, nu se trimite nimic clientului.

**Definiție.** Se iau expedierile `outbound`, cu `cancelledAt` nul, care nu sunt `delivered`. Două feluri:

- **Neridicat** (`not_picked_up`): starea `created`. Ziua de start = ziua creării (`createdAt`, ziua locală).
- **Nelivrat** (`not_delivered`): starea `picked_up` sau `in_transit`. Ziua de start = ziua primului eveniment de ridicare; dacă lipsește (expediere manuală sau curier fără eveniment de ridicare), ziua creării. Evenimentul de ridicare se recunoaște după curier: wootPRO codul de stare 3, Sameday eticheta «preluat»/«ridicat», DEMO codul `picked_up`.

**«Peste prag».** Se folosește aceeași regulă ca rezervările prin transfer bancar (`addWorkdaysEndOfDay`, `packages/core/src/inventory/workdays.ts`): ziua de start **nu se numără**; termenul e **sfârșitul zilei (23:59:59.999, ora magazinului) celei de-a `shipping.lateAfterWorkdays`-a zile lucrătoare** de după ea; sâmbăta, duminica și zilele din `regional.nonWorkingDates` nu se numără. Coletul e întârziat de la prima clipă de după termen. Exemplu (prag 3): expediere creată luni → termen joi 23:59:59.999 → întârziat de vineri 00:00. Cu aceeași formulare: «au trecut cel puțin `prag` zile lucrătoare complete» (la prag 3, joi seara sunt 2 zile complete și joia încă curge, vineri dimineața sunt 3 complete).

Cazuri de graniță cu teste: vineri (weekendul nu se numără), sâmbătă ca zi de start, sărbătoare legală în interval, schimbarea orei (martie și octombrie, termenul rămâne sfârșitul zilei LOCALE), fusul magazinului diferit de UTC (00:30 ora locală e încă ziua precedentă în UTC).

**Setarea** `shipping.lateAfterWorkdays`: întreg 1–30, implicit **3**; se editează din «Setări → Coș, transport, plată» (secțiunea «Transport»), cu audit la schimbare.

**Notificarea internă** (clopoțel): tipul `shipment_late`, vizibil cu `reports.read`, titlul «Colet întârziat», contextul «Comanda WEB-… · Nelivrat peste prag» (sau «Neridicat peste prag»), legătură spre comandă, `dedupKey` = `shipment_late:<expediție>:<fel>` (o notificare pe expediere și fel; nici retry-ul, nici două workere, nici două rulări în aceeași zi nu o dublează). Jobul periodic `shipment-late-notify` rulează zilnic la 09:00, ora magazinului. O expediere rezolvată nu mai produce notificări noi; cele vechi nu se șterg. Rândurile (raport, Panou, export, email) conțin numărul comenzii, curierul, AWB-ul, felul, zilele lucrătoare scurse și legătura spre comandă, **fără** nume, email, telefon sau adresă.

## 4. Rapoartele (`/admin/rapoarte`)

Pagini dinamice, fără cache partajat. Toate agregările sunt în SQL, în număr fix de interogări (testat pe 1 și pe 8 comenzi), cu parametri (niciun fragment SQL interpolat), cu paginare pe server. Permisiunea se verifică în serviciu, nu doar în pagină; coloanele cu bani nu se trimit către client fără `reports.financial`.

| Raport | Ce numără | Filtre | Permisiune |
| --- | --- | --- | --- |
| **Vânzări** | comenzi plasate, bucăți (suma cantităților din linii), Vânzări, Încasat; pe zi, pe lună, pe produs (SKU), pe categorie (cea primară a produsului), pe brand, pe județ de LIVRARE; grafic pe zi | perioadă, grupare | `reports.read`; sume cu `reports.financial` |
| **Stoc** | cantități (fizic, angajat, rezervat, disponibil) din depozit, variante sub prag, epuizate, doar cu rest nevandabil; aceeași definiție ca pagina Stoc (`buildStockOverviewRow`), fără `inventory.read`; citire plafonată la 5.000 de variante, cu mesaj | vedere (toate, sub prag, fără stoc) | `reports.read`; **valoarea inventarului** doar cu `reports.financial` ȘI `products.cost.view` |
| **Retururi** | retururi cerute în perioadă (`requestedAt`): număr și linii; valoarea pe motiv = `Σ return_item.refundLineMinor` (stabilită la propunerea rambursării, altfel 0), pe stare = `refundProductsMinor + refundShippingMinor` de pe retur | perioadă, motiv/stare | `reports.read`; valoare cu `reports.financial` |
| **Cupoane și vouchere** | cupoane: folosirile active din perioadă pe NUMELE cuponului (nu pe cod), cu reducerea pe produse + transportul acoperit; vouchere: operațiile din registru pe tip, cu efectul asupra soldului (suma cu semn). **Niciun cod** nu apare | perioadă | `reports.read`; valori cu `reports.financial` |
| **TVA de raportat** (informativ) | baza, TVA-ul și totalul pe cotă, din liniile facturilor `issued` în perioadă (`issuedAt`); stornourile scad, rândurile de reducere (`discount`, `voucher`) scad, proformele și documentele simulate nu intră. **Nimic nu se recalculează** | perioadă | `reports.financial` |
| **Clienți** | clienți noi (prima comandă în perioadă) și recurenți (au comandat înainte), comenzi, vânzări, valoare medie; doar agregate | perioadă | `reports.read`; sume cu `reports.financial` |
| **Colete întârziate** | lista din §3, cu filtru pe fel și curier | fel, curier | `reports.read` |

Textul «Informativ: nu este document fiscal; sursa de adevăr este programul de facturare» e pe ecranul de TVA (de două ori: sub titlu și sub tabel) și ca ultimă linie a fișierului exportat. Dacă suma TVA pe cote nu coincide cu suma din antetele facturilor, ecranul avertizează și cifrele nu trebuie folosite (testul de paritate pică la un ban diferență).

**Identificarea clientului** (raportul «Clienți»): contul (`customerId`) sau, la oaspete, emailul normalizat; identificatorul se folosește doar în interogare și nu iese din ea. O persoană care a comandat ca oaspete și apoi cu cont se numără ca doi clienți (întrebare pentru contabil).

## 5. Panoul (`/admin`)

Carduri pentru ultimele 7 zile, comparate cu cele 7 dinainte: **Comenzi plasate**, **Vânzări**, **Valoare medie a comenzii**, **Plăți care cer atenție**, **Retururi deschise**, **Colete întârziate**, **Facturi cu probleme**; sub ele, graficul **Vânzări pe zile** (ultimele 30 de zile, cu linia punctată a celor 30 dinainte, descriere text și tabel alternativ). Un card apare DOAR dacă utilizatorul are permisiunea sursei lui; cifrele cu bani doar cu `reports.financial`; un card care nu se poate încărca spune asta, iar restul Panoului rămâne întreg. Fiecare card e o legătură spre raportul sau ecranul potrivit.

| Card | Permisiune |
| --- | --- |
| Comenzi plasate, Colete întârziate | `reports.read` |
| Vânzări, Valoare medie, grafic | `reports.financial` |
| Plăți care cer atenție | `payments.read` |
| Retururi deschise | `returns.view` |
| Facturi cu probleme | `invoices.read` |

**Contorul «Facturi»** din meniul lateral e `countInvoicesNeedingAttention` (aceeași sursă ca alerta din clopoțel și ca cardul din Panou); apare doar la cine vede ecranul «Facturi» și doar când e mai mare decât zero.

## 6. Export

Doar **CSV pentru Excel**, prin funcția comună (`csvResponse`: UTF-16LE cu BOM, TAB, fără linia `sep=`, antet în română), cu protecție împotriva «formulelor» (celulele care încep cu `=`, `+`, `-`, `@` primesc un apostrof). Cere aceeași permisiune ca raportul (verificată în serviciu); fără ea nu iese niciun octet. Fiecare export se scrie în audit (`report.export`: cine, ce raport, ce filtre, câte rânduri; fără conținutul rândurilor) ÎNAINTE de rânduri: dacă auditul nu se poate scrie, nu se exportă nimic. Peste 100.000 de rânduri se refuză cu mesaj clar (nu se trunchiază). Sumele din fișier sunt «1234,56» (fără simbol, cu virgulă), ca Excel în română să le citească drept numere. **XLSX nu s-a livrat** (vezi `docs/FINISAJE.md`).

## 7. Rapoarte programate pe email

Doar două: **Vânzări** (săptămânal: luni–duminică încheiată; sau lunar: luna calendaristică încheiată) și **Colete întârziate** (zilnic, doar dacă există cel puțin un colet întârziat). Configurarea stă în `Setting` (`reports.salesEnabled`, `reports.salesFrequency`, `reports.salesRecipients`, `reports.lateEnabled`, `reports.lateRecipients`), editabilă din «Rapoarte» → «Rapoarte programate» cu `settings.write`. Destinatarii sunt **conturi de personal alese dintr-o listă** (nu adrese libere), cu email verificat, cont neanonimizat, acces în admin și permisiunea raportului (`reports.financial` la Vânzări, `reports.read` la colete), reverificate și la trimitere (rol retras, scos din listă sau raport oprit între timp = nu pleacă nimic, fără eroare). Emailul are un rezumat scurt și un link către raport în administrare (cere autentificare); **fără atașament**, fără date personale. Jobul `scheduled-reports` rulează zilnic la 08:00 (ora magazinului) și calculează mereu «ultima perioadă încheiată»; cheia de deduplicare (raport, perioadă, destinatar) face ca un email plecat să nu se repete și unul rămas pe drum să plece la rularea următoare.

## 8. Ce NU face 20a

Nu scrie în comenzi, plăți, stoc, facturi, expedieri, vouchere sau clienți; nu apelează curieri sau programul de facturare; nu trimite nimic clientului; nu are raport de profit, LTV, rată de conversie sau de abandon, raport pe canal de vânzare; nu are permisiuni sau dependențe noi.
