# 14 — Puncte de loialitate și vouchere cadou

Ambele confirmate. Ambele ating **motorul de prețuri și plasarea comenzii**, deci trebuie proiectate cu grijă — sunt zone unde bug-urile costă bani reali.

---

# PARTEA A — Puncte de loialitate

## 1. Ce ai stabilit
- **Acumulare: 1 punct la fiecare 100 de lei cheltuiți** (adică 1%)
- 100 lei → 1 punct · 1.000 lei → 10 puncte

## 2. ✅ Regulile stabilite

| Regulă | Decizie |
|---|---|
| Valoare punct | **1 punct = 1 leu** (cashback 1%) |
| Moment de acordare | **Automat, la expirarea ferestrei de retur** (14 zile de la livrare) |
| Expirare | **12 luni**, cu email de avertizare cu 30 de zile înainte |
| Plafon de utilizare | **Fără plafon procentual** (configurabil din admin, dacă vrei mai târziu), dar cu **regula dură** din §2.A: suma plătită în bani acoperă cel puțin transportul |
| Grupuri | **Standard, Fidel și VIP acumulează; Partener 1/2/3 NU** — au deja prețuri preferențiale. Discountul Fidel/VIP se **cumulează** cu punctele |

### De ce acordare automată, nu manuală cu revocare

Ai propus și varianta „acordăm la livrare și retragem manual dacă face retur". **Recomand ferm varianta automată**, din trei motive:

1. **Retragerea manuală se uită.** Nu o dată, ci sistematic. Peste un an ai zeci de clienți cu puncte pentru produse returnate și nu mai știi care.
2. **Retururile parțiale devin un coșmar.** Client returnează 1 din 3 produse — cineva trebuie să calculeze manual câte puncte se retrag. Automat, punctele pur și simplu nu se acordă pentru liniile returnate. Mult mai simplu.
3. **Nu creezi niciodată sold negativ.** Dacă acorzi și apoi retragi, clientul poate cheltui punctele între timp și ajungi să-i datorezi bani.

**Dar păstrăm și ajustarea manuală**, în fișa clientului, cu motiv obligatoriu și audit — pentru excepții, gesturi comerciale sau corecții.

Clientul vede punctele ca „în așteptare" din momentul livrării, cu data la care devin disponibile. Psihologic funcționează la fel de bine.

### ⚠️ Utilizare fără plafon procentual — patru cazuri tratate explicit

Ai ales să nu pui plafon procentual (configurabil din admin, dacă vrei mai târziu). E o decizie comercială validă la 1%, dar deschide patru situații care **trebuie rezolvate în cod**, altfel se sparge ceva:

**A. Comandă de 0 lei — nu poate apărea.** ✅ **Regula dură (decizia utilizatorului):** suma de plătit în bani nu poate fi mai mică decât **costul transportului**. La comenzi fără transport (ridicare personală, doar digital) se aplică un **minim configurabil, implicit 1 leu** (`minCashAmount`). Punctele aplicabile se limitează automat la `total − max(transport, minCashAmount)`.
*Consecințe:* procesatorul de plăți nu primește niciodată 0 lei, nu există ramura `paymentMethod = 'loyalty_points'`, iar factura nu are valoare zero. Sliderul din checkout se oprește la maximul permis.

**B. Transportul.** La echipamente de piscină, transportul unei pompe de căldură poate fi 150-400 de lei. Dacă punctele acoperă și transportul, plătești curierul din buzunar.
*Recomandare: punctele se aplică **doar pe produse**, nu pe transport. Configurabil, dar implicit așa. Clientul plătește transportul cu bani.*

**C. Acumulare pe comenzi plătite cu puncte.** Dacă un client cumpără de 500 de lei folosind 500 de puncte și primește 5 puncte noi, ai creat o buclă.
*Recomandare: punctele se acumulează **doar pe suma plătită efectiv cu bani**. Comandă de 0 lei = 0 puncte noi.*

**D. Factura de 0 lei.** ✅ Rezolvat prin regula de la A: o comandă cu produse are întotdeauna o parte plătită în bani, deci factura nu are valoare zero. (Întrebarea 10 din fișierul 10 a fost închisă prin această decizie de produs.)

### Partener: nu acumulează, dar ce face cu punctele existente?

Un client obișnuit strânge 200 de puncte, apoi îl promovezi la Partener. *Recomandare: **își păstrează și își poate folosi soldul existent**, dar nu mai acumulează. Confiscarea a ceva câștigat produce reclamații justificate.* Setare pe grup: `earnsLoyaltyPoints = false`.

## 3. Model de date

```
LoyaltySettings          (în Setting, grup „loyalty")
  enabled
  earnRatePerCurrency    1 punct la câte bani cheltuiți → 10000 (100 lei)
  pointValue             cât valorează 1 punct la răscumpărare → 100 (1 leu)
  grantOn                'order_paid' | 'return_window_closed'
  returnWindowDays       14
  expiryMonths           12
  maxRedeemPercent       null   ← fără plafon procentual (configurabil din admin)
  redeemAppliesToShipping  false ← punctele nu acoperă transportul
  earnOnDiscountedItems  bool
  earnOnShipping         false
  earnOnlyOnCashPaid     true   ← nu acumulezi puncte pe partea plătită cu puncte
  minRedeemPoints        10
  minCashAmount          100    ← minim în bani (1 leu) când comanda nu are transport

LoyaltyAccount
  customerId
  balance                puncte disponibile
  pending                puncte în așteptare (comandă nelivrată încă)
  lifetimeEarned, lifetimeRedeemed

LoyaltyTransaction       ⚠️ registru imutabil, ca la contabilitate
  customerId, orderId?
  type      'earn' | 'redeem' | 'expire' | 'adjust' | 'revoke'
  points    (+/-)
  balanceAfter
  reason, expiresAt?, createdBy?, createdAt
```

**Regula de aur**: soldul nu se editează niciodată direct. Se scrie o tranzacție, iar soldul e recalculat. Altfel nu poți depana niciodată „de ce am 47 de puncte".

## 4. Calcul — unde intră în motorul de prețuri

**Acumularea** se calculează pe baza subtotalului **după toate reducerile și fără transport**:
```
bază = subtotal după reduceri (fără transport, fără taxă ramburs)
puncte = floor(bază / earnRatePerCurrency)
```
`floor`, nu rotunjire — 199 lei = 1 punct, nu 2.

**Acumularea se face doar dacă `CustomerGroup.earnsLoyaltyPoints = true`.** Pentru Partener 1/2/3 e `false`; Standard, Fidel și VIP acumulează.

**Răscumpărarea** intră ca ultima reducere, după cupon, și se aplică **doar pe valoarea produselor**, nu pe transport:
```
preț → salePrice → preț de grup → cupon → PUNCTE → total
```
Reducerea din puncte se afișează ca linie separată în coș, checkout și factură. Din perspectivă contabilă e o reducere comercială — **confirmă cu contabilul cum se trece pe factură**.

> 🟡 **Deschis (`10`, Partea I):** contabilul a spus „linie de discount, nu afectează baza de TVA", ambiguu. Întrebare trimisă: la 100 lei cu 10 lei plătiți în puncte, TVA se calculează pe 100 sau pe 90? Nu implementa reducerea din puncte pe factură până nu primești răspunsul.

**Regula dură a sumei în bani** (se aplică după toate reducerile și înainte de plată):
```
minim în bani = max(costul transportului, minCashAmount)
puncte aplicabile ≤ total comandă − minim în bani
```
Dacă adminul setează un plafon procentual, se aplică și acela (cel mai restrictiv câștigă). Regula dură nu se poate dezactiva.

## 5. Cazuri de tratat (aici apar bug-urile)

| Situație | Ce se întâmplă |
|---|---|
| Comandă anulată | Punctele acordate se revocă; punctele folosite se returnează în cont |
| Retur parțial | Se revocă proporțional punctele acumulate pe liniile returnate |
| Retur după ce clientul a cheltuit deja punctele | Soldul poate deveni negativ. *Recomandare: permite sold negativ, blochează răscumpărarea până se acoperă* |
| Comandă plătită parțial cu puncte, apoi rambursată | Rambursezi **doar banii**, punctele se întorc ca puncte. Nu converti puncte în bani niciodată |
| **Client vrea să acopere totul cu puncte** | Punctele se limitează la maximul permis de regula dură; restul se plătește în bani (gateway sau ramburs). Comanda de 0 lei nu poate apărea |
| Client promovat la Partener | Păstrează soldul și îl poate folosi, dar nu mai acumulează |
| Guest checkout | Fără puncte. Afișează „Creează cont și primești X puncte" — e un motiv bun de înregistrare |
| Puncte expirate în timp ce comanda e în curs | Blochează expirarea punctelor rezervate într-o comandă activă |

## 6. Interfață

**Cont client**: sold, puncte în așteptare cu data la care devin disponibile, istoric complet, data de expirare a următorului lot, cât valorează în lei.
**Coș/checkout**: „Ai 47 de puncte (47 lei). Folosește-le?" cu slider sau câmp de cantitate. Fără plafon procentual; transportul rămâne de plătit cu bani, iar sliderul se oprește la maximul permis de regula dură.
**Pagina de produs**: „Primești 12 puncte la această achiziție" — crește conversia.
**Admin**: sold per client, ajustare manuală cu motiv obligatoriu, istoric, raport de datorie totală în puncte (cât „datorezi" clienților).

## 7. Deciziile din 2026-11-25 (Faza 15b; au prioritate față de textul de mai sus unde diferă)

- **Structura:** Faza 15b = doar punctele (Partea A). Voucherele (Partea B) sunt Faza 15c.
- **TVA pe reducerea din puncte (2026-11-26):** în Faza 15b se construiește DOAR `base_reduced`: reducerea scade baza de TVA; factura are o linie separată de reducere, TVA pe suma după reducere. `loyalty.vatMode` acceptă doar gol și `base_reduced`; valoarea implicită e goală, iar cât timp e goală punctele nu se pot folosi în checkout (acumularea și soldul funcționează). În admin setarea spune «Cere confirmarea contabilului înainte de a o seta». Răspuns primit de la utilizator, 2026-11-25 (după ce a întrebat contabilul): «Punctele reprezintă o reducere de preț». Seed-ul magazinului folosește `base_reduced`; seed-ul de pachet o lasă goală. **`base_full` e AMÂNAT** (mini-fază separată, doar dacă contabilul confirmă TVA pe suma înainte de puncte; cere schimbări în stornoul returului și în totalul facturii).
- **Câte puncte se pot folosi (2026-11-26):** `min(valoarea produselor după reduceri, totalul comenzii − max(transport, minCashAmount))`; totalul comenzii include transportul; taxa de ramburs nu intră în calcul; punctele acoperă doar produsele; plafonul procentual, dacă e setat, câștigă când e mai restrictiv. Exemplu: produse 100 lei, transport 20 lei, 200 de puncte → maximum 100 de puncte, 20 lei în bani.
- **Retur cu 0 lei de rambursat (2026-11-26):** o linie returnată plătită integral cu puncte se închide fără rambursare de plată: punctele se întorc ca puncte, iar stornoul se pune în coadă. Returul ajunge în aceeași stare «rambursat» (nu există un al doilea fel de retur închis).
- **Reguli de bani (2026-11-26):** (a) TVA pe reducere pe fiecare rând de factură: TVA(rândul produsului) − TVA(rândul reducerii); (b) reducerea se împarte exact, la ban, pe produse, iar la retur parțial punctele întoarse = reducerea cumulată pe liniile returnate / valoarea punctului, rotunjită în jos (la retur integral toate); (c) punctele întoarse își păstrează data inițială de expirare, dar nu expiră mai devreme de `loyalty.releasedGraceDays` zile (implicit 30) de la întoarcere; (d) punctele de primit = `floor(banii rămași plătiți pentru produse / rată)`: scad la orice rambursare de bani pentru produse și la o rambursare fără retur, nu și la transportul rambursat într-un retur.
- **Produsele la promoție acumulează puncte** (`loyalty.earnOnDiscountedItems`, implicit da; baza rămâne suma plătită după reduceri).
- **Pragul de transport gratuit** se calculează pe valoarea produselor înainte de reducerea din puncte; costul transportului nu se schimbă.
- **Limita de ramburs** se compară cu suma încasată de la curier după reducerea din puncte.
- **Se aplică așa cum sunt scrise:** sold negativ permis doar după un retur făcut după ce punctele au fost cheltuite, cu răscumpărarea blocată până se acoperă; la anulare, punctele acordate se revocă și cele folosite se întorc; la retur parțial se revocă proporțional punctele de pe liniile returnate, iar rambursarea în bani = brutul liniei minus partea ei de reducere din puncte, partea de puncte întorcându-se ca puncte; expirarea nu atinge punctele rezervate într-o comandă activă.
- **Comenzi doar digitale:** fereastra de retur pentru acordare se numără de la acordarea accesului (confirmarea plății), cu aceeași setare `returns.windowDays`; la comenzi mixte, data acordării e cea mai târzie dintre fereastra de la livrare și cea de la acordarea accesului.
- **Fereastra de retur** e setarea existentă `returns.windowDays`; `returnWindowDays` din modelul de la §3 nu se creează.
- **Setări (`Setting`, grup `loyalty`):** `enabled` (pachet: nu; seed magazin: da), `earnRate` (10000 bani = 1 punct la 100 lei), `pointValue` (100 bani), `expiryMonths` (12), `expiryWarningDays` (30), `maxRedeemPercent` (gol), `minRedeemPoints` (10), `minCashAmount` (100 bani), `earnOnDiscountedItems` (da), `vatMode` (gol). Transportul în bani și acumularea doar pe suma plătită în bani sunt reguli fixe, nu setări; momentul acordării e mereu expirarea ferestrei de retur.

## 8. Implementare (Faza 15b)

- **Unde stau regulile:** motorul (`pricing/points.ts`: maximul de folosit, repartizarea reducerii, partea returnată, punctele întoarse, punctele de primit), registrul (`loyalty/ledger.ts`: singurul cod care scrie în registru și loturi), comenzile (`loyalty/order-loyalty.ts`, apelat din `addOrderEvent`, deci din orice cale care schimbă o comandă).
- **Repartizarea reducerii pe produse:** în bani, proporțional cu totalul fiecărei linii, cu metoda restului cel mai mare (`allocateMinor`, ca la cupoanele cu sumă fixă); egalitățile le decide ordinea liniilor. Totalul și TVA-ul liniei rămân cele dinaintea punctelor; reducerea are TVA-ul extras din brutul ei (`order_line.loyaltyDiscountMinor` și `loyaltyDiscountTaxMinor`).
- **Loturi:** se cheltuie întâi lotul care expiră primul; un lot expirat, dar nescăzut încă de job, nu se poate cheltui. La întoarcere se refac întâi cele cu valabilitatea cea mai lungă. Revocarea ia întâi din lotul comenzii. Un lot nou acoperă întâi un sold negativ.
- **Acordarea** așteaptă: livrarea (la digital, accesul), expirarea ferestrei de retur, banii încasați (la ramburs, după «Marchează încasat») și închiderea oricărui retur deschis. Conturile anonimizate nu primesc puncte. Cu programul oprit joburile nu fac nimic.
- **Rambursări fără retur** (pe plata principală) scad baza de acumulare; rambursarea integrală fără retur întoarce toate punctele folosite.
- **«La promoție»** pentru `earnOnDiscountedItems` = linia cu preț promoțional aplicat.
- **Cumpărătorul comenzii** pentru puncte e `Order.loyaltyCustomerId`, pus la plasare doar pentru cumpărătorul autentificat; o comandă de oaspete legată ulterior de un cont nu aduce puncte. Valoarea punctului, rata și tratamentul TVA se păstrează pe comandă.
- **Interfață:** cursorul de puncte e la pasul de plată din checkout (maximul depinde de transport); coșul arată doar câte puncte se pot folosi. Pagina de produs cere textul pe loc, în afara cache-ului. Motivul ajustărilor manuale nu se arată clientului.
- **Factura SmartBill:** rândul de reducere se trimite ca serviciu cu cantitate negativă. Formatul NU e documentat de furnizor și e probat doar pe răspunsuri simulate; se verifică în contul SmartBill înainte de lansare.
- **De confirmat cu contabilul:** TVA pe reducere calculat pe fiecare rând (exemplu: produs 100,00 lei cu reducere 33,33 lei → TVA 11,58 lei).

---

# PARTEA B — Vouchere cadou

## 1. Ce ai stabilit
~~Voucher sub formă de **cod de reducere**.~~ **DEPĂȘIT (2026-11-30):** voucherul e **metodă de plată cu sold**, nu cod de reducere (vezi §7).

## 2. ⚠️ O întrebare importantă

Un voucher de 500 de lei folosit la o comandă de 300 de lei. Ce se întâmplă cu restul de 200?

| Variantă | Consecință |
|---|---|
| **A. Se pierde** — cod de reducere clasic, o singură utilizare | Simplu, dar la produse scumpe e o sursă sigură de reclamații |
| **B. Rămâne pe cod** — voucher cu sold, utilizabil de mai multe ori | Mai mult de construit, dar e ce așteaptă clientul |

*Recomandare fermă: **B**. Vinzi echipamente de câteva mii de lei — un voucher care „arde" 200 de lei îți costă mai mult în reputație decât dezvoltarea lui.*

## 3. Model de date

```
Voucher
  code               unic, generat, cu prefix configurabil
  initialValue       suma inițială, în bani
  balance            soldul rămas
  currency
  status             'active' | 'used' | 'expired' | 'cancelled'
  issuedTo?          email destinatar
  issuedBy?          userId dacă e emis din admin
  purchasedOrderId?  dacă a fost cumpărat ca produs pe site
  message?           mesaj personalizat pentru destinatar
  expiresAt?
  isTransferable     poate fi folosit de oricine are codul

VoucherTransaction
  voucherId, orderId, amount, balanceAfter, createdAt
```

## 4. Diferența față de un cupon (importantă)

| | Cupon | Voucher |
|---|---|---|
| Ce e | Instrument de marketing | **Instrument de plată** — clientul a dat bani pe el |
| Se cumulează cu alte reduceri | Depinde de reguli | **Da, întotdeauna** — e ca și cum ar plăti cu bani |
| Se aplică pe transport | De obicei nu | **Da** — acoperă întregul total |
| TVA | Reduce baza de TVA | ⚠️ **Nu reduce baza de TVA** — e o metodă de plată |
| Expiră | De obicei da | Termen legal minim — verifică |
| Contabil | Reducere comercială | **Datorie** în bilanț până la utilizare |

⚠️ **Asta e diferența cea mai des greșită.** Un voucher nu e o reducere, e o plată anticipată. Pe factură apare ca metodă de plată, nu ca discount. **Întrebare obligatorie pentru contabil** — am adăugat-o în lista din fișierul 10.

Deci în motorul de prețuri: voucherul **NU** intră în lanțul de reduceri. Intră la **plată**, alături de card și ramburs:
```
Total de plată: 1.850 lei
  - Voucher CADOU-4F2A:  -500 lei
  - De plătit cu cardul: 1.350 lei
```

> 🟡 **Deschis (`10`, Partea I):** contabilul a spus „reducere din comandă", dar proiectul tratează voucherul ca **metodă de plată**. Rămâne metodă de plată până lămurește contabilul diferența dintre **voucher cumpărat** (plată anticipată) și **cod de reducere gratuit**. Termenul legal minim de valabilitate: contabilul se interesează. Un voucher poate acoperi integral o comandă; regula „în bani ≥ transport" privește punctele, nu voucherele, iar tratamentul plății fără gateway se stabilește odată cu acest răspuns.

## 5. Emitere
- **Din admin**: creezi un voucher cu valoare, destinatar, mesaj, expirare. Se trimite pe email cu design.
- **Vândut ca produs pe site**: produs de tip special, cu valoare la alegere sau valori fixe (200/500/1000 lei). La confirmarea plății se generează codul și se trimite pe email destinatarului, cu mesajul cumpărătorului.
- Generare în masă pentru campanii.

## 6. Admin
Listă cu status, sold, valoare inițială, cine l-a folosit și când. Anulare cu motiv. Ajustare de sold cu audit. **Raport de datorie**: valoarea totală a voucherelor neutilizate — cifra pe care ți-o va cere contabilul.

---

Ambele se fac într-o fază proprie, **după ce comenzile și plățile funcționează complet** (adică după Faza 13). Nu le construi mai devreme — depind de fluxul de comandă, retur și rambursare.

## 7. Deciziile din 2026-11-30 (Faza 15c; au prioritate față de textul de mai sus unde diferă)

Textul complet, numerotat D1–D22, e în `06` Faza 15c. Ce diferă de §1–§6:

- **Voucherul e metodă de plată cu sold**, nu cod de reducere (rândul din §1 e depășit); sold rămas pe același cod (varianta B din §2). Nu intră în motorul de prețuri; se aplică după reduceri și puncte, acoperă produsele și transportul, cel mult tot totalul. Un voucher nu plătește alt voucher.
- **TVA:** `vouchers.taxMode` acceptă doar gol sau `single_purpose`. Implementat: voucher cumpărat = cupon cu utilizare unică, TVA la vânzare, linie negativă la folosire; activ doar după setarea `taxMode`; **de confirmat în scris de contabil**. Rândul «TVA: nu reduce baza de TVA — e o metodă de plată» din §4 și mențiunea «pe factură apare ca metodă de plată, nu ca discount» sunt depășite de această regulă pentru factură. Cu `taxMode` gol, voucherul nu se vinde și nu se folosește.
- **Valori de vânzare fixe** 200 / 500 / 1.000 lei (editabile din admin), nu «la alegere»; valabilitate 365 de zile; voucherul expirat își pierde valoarea.
- **Retur și rambursare:** partea plătită cu voucher se întoarce pe soldul aceluiași voucher (dacă n-a expirat), niciodată în bani; împărțirea voucher / bani e proporțională, exactă la ban. Retragerea în 14 zile pentru un voucher cumpărat și neatins se rambursează în bani.
- **Amânat:** voucherele gratuite — «emitere din admin» și «generare în masă» din §5 NU se construiesc în Faza 15c.
- **Admin:** ajustarea de sold din §6 e doar în minus; anularea cere motiv; raportul de datorie din registru.
- **Puncte:** fără puncte pe voucherul cumpărat și pe partea plătită cu voucher; la o comandă cu voucher, voucherul se împarte proporțional între produse și transport, iar punctele de primit se calculează pe banii plătiți efectiv pe produse.
- **Ramburs:** la un coș cu voucher aplicat, rambursul nu se oferă (în Faza 15c).
- **Factura:** linia negativă de voucher se împarte pe fiecare rând acoperit (produse și transport), fiecare cu TVA din brutul ei; la un singur rând acoperit e o singură linie.
- **Rambursarea din ecranul plăților:** clientul nu primește niciodată înapoi mai mult decât a plătit pe comandă. O rambursare parțială merge doar pe card, exact suma tastată; voucherul nu se atinge. Când sumele libere (sau un retur după ele) ajung la tot cardul, se stornează toată factura, iar voucherul revine integral, o singură dată, cu data lui de expirare; dacă a expirat, valoarea nu se restituie, iar clientul și adminul văd cazul.
- **Puncte sau voucher (2026-11-30):** pe aceeași comandă se folosesc fie puncte, fie voucher, niciodată amândouă (verificat pe server, cu mesaj în română; în interfață cealaltă variantă e dezactivată cu explicație). Combinația e amânată într-o mini-fază, după testele din sandbox-ul SmartBill.
- **Retragerea în 14 zile dintr-o comandă mixtă:** storno parțial doar pe voucher și rambursarea prețului lui.

## 8. Implementare (Faza 15c)

- **Unde stau regulile:** `packages/core/src/vouchers`. Registrul (`voucher-ledger.ts`) e singurul cod care creează vouchere și scrie mișcări; soldul și starea le ține triggerul bazei, care refuză un sold negativ, o folosire pe un voucher inactiv sau expirat și orice mișcare pe unul anulat. Împărțirea pe linii și transport: `voucher-split.ts`. Legătura cu comenzile (eliberare, reluare, restituire): `order-vouchers.ts`, apelat din `addOrderEvent`.
- **Reprezentarea pe comandă:** totalul și TVA-ul comenzii rămân cele dinaintea voucherului; `order.voucherAmountMinor` (din care `voucherShippingMinor` pe transport) și `order_line.voucherShareMinor` spun ce a acoperit. Suma de plată în bani = total − voucher. O comandă acoperită integral are metoda `voucher` și niciun rând de plată.
- **Rezervarea urmează rezervarea cardului:** soldul se reține în tranzacția de plasare (UPDATE condiționat); se eliberează la plată eșuată sau nepornită, la expirarea rezervării (jobul `voucher-card-holds`) și la anulare; se ia din nou la reîncercare sau la o plată sosită târziu. Dacă atunci soldul nu mai ajunge, comanda se anulează, iar cardul se rambursează automat prin mecanismul existent.
- **Factura:** rând de tip `voucher`, negativ spre furnizor, pe fiecare rând acoperit, cu TVA extras din suma lui; documentul iese pe suma de plată (poate fi 0,00). Stornourile parțiale și cel pe rest tratează rândurile de voucher ca pe cele de reducere (după valoare).
- **Retur:** banii = brutul bucăților returnate − partea lor de voucher, cu regula cumulativă (ultima bucată ia restul); transportul rambursat se împarte în aceeași proporție în care a fost plătit. Partea de voucher revine pe sold doar la confirmarea rambursării (sau imediat, când nu există bani de întors).
- **Comandă «rambursată parțial»:** dacă retururile golesc cardul, dar clientul păstrează produse sau transport plătite cu voucherul (posibil doar când pe card au fost câțiva bani), comanda nu devine «rambursată integral»: factura nu se stornează toată, accesul digital rămâne și voucherul primește doar partea returului.
- **Voucherul cumpărat:** produs digital de sistem «Voucher cadou», creat de admin («Activează vânzarea de vouchere»); câte un voucher pe linie, creat de jobul `voucher-issue` după confirmarea plății, cu termen la sfârșitul zilei locale. Cât e valabil, banii lui nu se pot rambursa liber (se întorc doar prin retragerea în 14 zile, care îl anulează), iar anularea comenzii de cumpărare îl anulează doar dacă e neatins.
- **Codul:** 16 caractere aleatorii din 32 de simboluri (plus prefix opțional); apare doar în emailul destinatarului și la «Arată codul» (permisiune proprie, audit fără cod). Nu intră în loguri, audit, adrese, coada de emailuri sau ciorna din browser. Încercările de coduri greșite sunt limitate pe IP și pe sesiune.
- **Puncte sau voucher:** pe aceeași comandă una singură; punctele de primit se calculează pe banii plătiți pentru produse. Combinația e amânată.
- **Cu funcția oprită sau `taxMode` gol** voucherele nu se pot cumpăra și nu se pot folosi; crearea celor deja plătite, expirarea, eliberările și restituirile merg în continuare.
- **De confirmat înainte de LIVE:** tratamentul fiscal (în scris, de contabil), formatul rândului negativ și al facturii cu total 0,00 în SmartBill real (probate doar pe răspunsuri simulate) și textul bifei de la cumpărare (avocat).
