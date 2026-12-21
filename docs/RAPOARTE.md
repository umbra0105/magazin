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
