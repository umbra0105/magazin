# Oblio API: ce spune documentația și ce am presupus

**Sursa:** documentația publică <https://www.oblio.eu/api>, citită la 2026-12-23. **Nu există cont Oblio**: adaptorul e testat doar pe răspunsuri simulate, scrise după această pagină. Nimic de aici nu e dovedit pe un cont real. LIVE rămâne blocat pe server până confirmă Owner testul real (`verifiedInSandboxAt`).

## Din documentație (citit)

### Autentificare și limite

- `POST https://www.oblio.eu/api/authorize/token`, `application/x-www-form-urlencoded`: `client_id` = emailul contului, `client_secret` = tokenul din Setări → Date cont (se regenerează la resetarea parolei).
- Răspuns: `{ access_token, expires_in: "3600", token_type: "Bearer", scope, request_time }`. Cererile următoare: `Authorization: Bearer …`.
- Limite: **30 de cereri la 100 de secunde** pentru cele care generează documente; **30 la 10 secunde** pentru celelalte.
- Răspunsuri JSON `{ status, statusMessage, data }`; `200` succes, `400` sau `401` cu mesaj la eșec.

### Nomenclatoare (GET, parametrul `cif`)

| Adresă (după `https://www.oblio.eu/api/`) | Ce dă |
| --- | --- |
| `nomenclature/companies` | `[{ cif, company, userTypeAccess }]` |
| `nomenclature/vat_rates` | `[{ name, percent, default }]` |
| `nomenclature/series` | `[{ type: "Factura" \| "Proforma", name, start, next, default }]` |
| `nomenclature/management` | `[{ management, workStation, managementType }]`; doar cu stocurile activate |
| `nomenclature/products` | produsele, vezi mai jos |

`nomenclature/products`: filtre `name`, `code`, `management`, `workStation`, `includeUnsalable` (implicit 0), `offset` (cel mult 250 pe pagină, multiplu de 250). Un produs: `{ name, code, description, measuringUnit, productType, price, currency, vatName, vatPercentage, vatIncluded, stock: [{ workStation, management, quantity, price, currency, vatName, vatPercentage, vatIncluded }] }`. Serviciile nu au `stock`. **Cu parametrul `management`, produsele apar ca serviciile (fără `stock`)**: de aceea magazinul NU îl folosește și filtrează gestiunile la el.

### Documente

- `POST docs/proforma` și `POST docs/invoice`, corp JSON. Document: `cif`, `client`, `issueDate`, `dueDate`, `seriesName`, `language`, `precision` (2–4, implicit 2), `currency`, `products`, `internalNote`, `mentions`, `workStation` (implicit «Sediu»), `sendEmail`, `orderNumber` (BT-13), **`idempotencyKey`** («cheie unică pentru a evita dublarea»). Factura, în plus: `deliveryDate`, `collectDate`, `referenceDocument`, `collect`, `useStock` (0 sau 1), `spvExtern`.
- Client: `cif`, `name` (obligatoriu), `rc`, `code`, `address`, `state`, `city`, `country`, `email`, `phone`, `vatPayer` (0/1), `save` (implicit 0), `autocomplete` (implicit 0).
- Produs: `name`, `code`, `price`, `measuringUnit` (implicit «buc»), `vatName`, `vatPercentage`, `vatIncluded` (implicit 1), `quantity`, `management` (doar cu stocuri, nu la servicii), `productType` («Marfa», «Serviciu», …; doar cu stocuri), `save` (salvează prețul de listă, **implicit 1**).
- Referință: `{ type: "Factura" | "Proforma" | "Aviz", seriesName, number, refund }`; `refund` = «șterge încasarea asociată cu factura stornată».
  - Factură din proformă: `{ cif, seriesName, referenceDocument }`.
  - Storno total: la fel, cu referință de tip «Factura».
  - Storno parțial: la fel, plus `products` cu **cantități negative**.
- Încasare (`collect`): `type` («Card», «Ordin de plata», «Ramburs», …), `documentNumber` (obligatoriu dacă nu e chitanță), `value` (implicit totalul), `issueDate`.
- Răspunsul emiterii: `data: { seriesName, number, link }`.
- `GET docs/invoice|proforma?cif&seriesName&number` → `{ documentType, seriesName, number, link, collects }`.
- `GET docs/invoice/list?cif&seriesName&number` → între altele `total` (text, de exemplu `"51.2700"`), `useStock`, `canceled`. **Nu există listă pentru proforme** și nici totalul unei proforme.
- `PUT docs/proforma/cancel` (formular `cif`, `seriesName`, `number`).
- **Nu există endpoint de PDF**: doar `link`-ul (`https://www.oblio.eu/utils/show_file/?…`), care conține un hash.
- e-Factura: `POST docs/einvoice` trimite în SPV. **Magazinul nu îl folosește** (decizia 10).

## Presupuneri (nedocumentate, de verificat cu un cont real)

1. **Idempotență:** magazinul trimite `idempotencyKey` = identificatorul rândului din coada de facturare (același la reîncercare). Documentația nu spune ce întoarce Oblio la o cerere repetată cu aceeași cheie, deci **rezultatul nesigur nu se reîncearcă singur** (regula dinainte); cheia e doar o a doua plasă.
2. **Factură din proformă:** corpul cu `referenceDocument` preia liniile proformei; magazinul nu retrimite `products`, ca să nu se dubleze.
3. **Storno și stoc:** magazinul cere repunerea în Oblio (`useStock: 1`) doar la storno total pentru o comandă anulată sau refuzată, a cărei factură a descărcat stocul. La rambursare sau cerere manuală nu cere repunerea (`useStock: 0`): marfa poate fi la client, iar o repunere ar duce la supravânzare. Ce face Oblio fără `useStock` pe un storno nu e documentat. **Restul după o rambursare de bani** (singura excepție de la «fără mișcare» pentru o factură cu cantități negative): dacă înainte s-au stornat numai bani și comanda e anulată sau refuzată, factura de rest (marfa cu cantități negative plus rândul «Deja rambursat») pleacă cu `useStock: 1`, punct de lucru și gestiune pe marfă. **Presupunere neverificată:** cantitățile negative cu `useStock: 1` repun marfa. Dacă Oblio nu o repune, stocul citit rămâne mai mic decât cel real (nu duce la supravânzare). După un retur, restul pleacă fără mișcare de stoc, ca până acum.
4. **`refund`** nu se trimite: ar șterge încasarea din Oblio. De confirmat cu contabilul.
5. **Totalul** unei facturi emise se citește din `docs/invoice/list`; o diferență de 1 ban ridică alerta existentă. La proforme totalul nu se poate citi: se compară cu ochiul (`docs/FACTURARE-VERIFICARE-ROTUNJIRE.md`).
6. **PDF:** magazinul descarcă `link`-ul doar de la `https://www.oblio.eu` și acceptă doar un răspuns care începe cu `%PDF`. Dacă linkul duce la o pagină web, adminul primește un mesaj și deschide linkul direct. Linkul nu se scrie în loguri.
7. **Stoc:** un produs fără `stock`, fără intrare pentru gestiunile alese sau fără cod potrivit **nu e zero**: stocul din magazin rămâne și produsul apare în lista «fără stoc din Oblio». Nu știm cum întoarce Oblio un produs cu stoc zero (intrare cu `0` sau nicio intrare). Dacă îl omite, magazinul păstrează ultima cantitate: supravânzare posibilă, **vizibilă în listă**. De verificat cu `scripts/facturare/citeste-oblio.ts` pe un cont real.
8. **e-Factura:** după documentație, `spvExtern` pare să fie condiția ca o factură emisă prin API să plece automat în SPV. Magazinul **nu** îl trimite (decizia 10). **De verificat la primul cont real** că facturile emise de magazin ajung în SPV din setările contului; altfel se trimit manual din Oblio.
9. **Unități:** `measuringUnit` trebuie să fie cea din nomenclatorul Oblio; magazinul folosește aceeași mapare de unități ca înainte.
10. **Cantitate:** cel mult 2 zecimale (regula dinainte, păstrată). Documentația nu spune câte zecimale acceptă Oblio.
11. **Limita de apeluri:** la depășire, forma răspunsului nu e documentată; magazinul tratează `429` sau un mesaj de limită ca «prea multe cereri».

## Cum citește magazinul stocul

- `GET nomenclature/products`, pagini de 250, cu `includeUnsalable=1`, **fără** `management`; gestiunile alese în admin se filtrează în magazin.
- **Totul sau nimic:** o pagină eșuată, limita de apeluri, un răspuns neînțeles, o pagină repetată, peste 200 de pagini, o listă goală sau o gestiune aleasă care nu mai există opresc citirea fără nicio scriere de stoc.
- Ora pozei este **începutul** citirii; regulile «angajat / oglindit în poză» sunt cele dinainte.
- Potrivirea: `code` = SKU. Cantitățile gestiunilor alese se adună; un total negativ devine 0, cu avertisment; o conversie care nu iese exact se rotunjește în jos, cu avertisment.
- Automat la `inventory.oblioSyncMinutes` (implicit 15), plus butonul «Sincronizează acum»; alerta de stoc vechi după `inventory.snapshotStaleHours` (implicit 2 ore).
- Stocul **DEMO** (doar în dezvoltare) folosește același drum, cu cantități inventate și un produs lăsat intenționat fără stoc.

## Ce nu se folosește

Webhook-uri, anulare, restaurare și ștergere de facturi, avize, `clients`, `languages`, trimiterea și descărcarea e-Facturii.
