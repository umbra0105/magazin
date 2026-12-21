# Performanța vitrinei (Faza 20b)

> **Cifrele de pe `localhost` sunt orientative.** Cele care contează se iau pe staging (Faza 21/22), prin rețea reală, cu
> datele reale ale magazinului. Aici se compară doar „înainte” cu „după” pe aceeași mașină.

## Condiții de măsurare

- PC Windows 11, Intel i5-10400F (12 fire), 16 GB RAM; Postgres și Redis în Docker.
- Build de producție (`next build` + `next start`), pe o bază de probă separată, cu produse demonstrative (18 active, în
  stoc), o pagină CMS și un articol de blog de probă.
- Lighthouse 13.9.1, profilul implicit de telefon (rețea și procesor încetinite simulat), Chromium headless.
- Fiecare pagină rulează de 3 ori; se notează **mediana**. Rapoartele HTML: `local-data/perf-20b/` (nu sunt în git), în
  folderele `inainte`, `dupa`, `inainte-cu-consimtamant`, `dupa-cu-consimtamant`, `inchisa`.
- „Prima vizită” = fără cookie de consimțământ (apare bannerul de cookie-uri). „Cu răspuns salvat” = vizitator care a
  răspuns deja la banner.
- Checkoutul e măsurat cu un produs în coș, până la pasul de plată, fără plată.

## Scoruri (mediana: performanță / accesibilitate / bune practici / SEO)

### Prima vizită, temă deschisă

| Pagină             | Înainte              | După                 | LCP după |
| ------------------ | -------------------- | -------------------- | -------- |
| Acasă              | 99 / 100 / 100 / 92  | 99 / 100 / 100 / 92  | 1,2 s    |
| Categorie          | **87** / 98 / 100 / 92  | **89** / 98 / 100 / 92  | 3,6 s    |
| Produs             | 99 / 100 / 100 / 100 | 99 / 100 / 100 / 100 | 1,1 s    |
| Coș                | **76** / 100 / 100 / 58 | **89** / 100 / 100 / 58 | 3,6 s    |
| Checkout           | **88** / 100 / 100 / 54 | **87** / 100 / 100 / 54 | 3,8 s    |
| Pagină CMS         | 91 / 100 / 100 / 92  | 91 / 100 / 100 / 92  | 3,3 s    |
| Articol de blog    | 99 / 100 / 100 / 100 | 99 / 100 / 100 / 100 | 1,2 s    |
| Pagină 404         | **82** / 100 / 96 / 45  | **83** / 100 / 96 / 45  | 3,4 s    |

### Cu răspunsul la cookie-uri salvat, temă deschisă

| Pagină          | Înainte                 | După                    | LCP după |
| --------------- | ----------------------- | ----------------------- | -------- |
| Acasă           | 99 / 100 / 100 / 92     | 99 / 100 / 100 / 92     | 1,9 s    |
| Categorie       | 99 / 98 / 100 / 92      | 99 / 98 / 100 / 92      | 1,2 s    |
| Produs          | 99 / 100 / 100 / 100    | 99 / 100 / 100 / 100    | 1,1 s    |
| Coș             | **73** / 100 / 100 / 58 | **88** / 100 / 100 / 58 | 3,8 s    |
| Checkout        | 99 / 100 / 100 / 54     | 99 / 100 / 100 / 54     | 1,2 s    |
| Pagină CMS      | 99 / 100 / 100 / 92     | 99 / 100 / 100 / 92     | 1,1 s    |
| Articol de blog | 99 / 100 / 100 / 100    | 99 / 100 / 100 / 100    | 1,2 s    |
| Pagină 404      | 91 / 100 / 96 / 45      | 92 / 100 / 96 / 45      | 0,6 s    |

Diferențele de 1–2 puncte între „înainte” și „după” (în afara coșului) sunt zgomot de măsurare.

### Prima vizită, temă închisă (doar „după”)

Acasă 99/100/100/92 · Categorie **89**/98/100/92 · Produs 99/100/100/100 · Coș **89**/100/100/58 · Checkout
**89**/100/100/54 · CMS 91/100/100/92 · Blog 99/100/100/100 · 404 **84**/100/96/45.

## Ce s-a reparat

- **Coș: subsolul nu mai sare.** Liniile coșului sosesc după încărcarea paginii și împingeau subsolul vizibil (CLS
  0,283). Pagina `/cos` le ține acum loc de la început: CLS 0, performanță de la 76 la 89. Păzit de testul E2E de CLS
  din `e2e/cart.spec.ts` (0,32 fără reparație).

## Primele probleme pe fiecare pagină

| Pagină     | 1                                                        | 2                                         | 3                                    |
| ---------- | -------------------------------------------------------- | ----------------------------------------- | ------------------------------------ |
| Acasă      | JavaScript vechi (polyfill-uri) trimis și browserelor noi | CSS care blochează prima desenare         | lipsește meta description            |
| Categorie  | LCP = textul bannerului de cookie-uri, desenat târziu    | JavaScript comun mare                     | titluri sar de la h1 la h3           |
| Produs     | JavaScript comun mare                                    | JavaScript vechi                          | CSS care blochează prima desenare    |
| Coș        | LCP = titlul produsului, adus după încărcare             | LCP la prima vizită: și bannerul          | JavaScript comun mare                |
| Checkout   | LCP = bannerul de cookie-uri                             | JavaScript comun mare                     | `noindex` (intenționat)              |
| Pagină CMS | LCP = bannerul de cookie-uri                             | JavaScript comun mare                     | lipsește meta description            |
| Blog       | JavaScript comun mare                                    | JavaScript vechi                          | CSS care blochează prima desenare    |
| 404        | LCP = bannerul de cookie-uri                             | timp de blocare (TBT 330–370 ms)          | `favicon.ico` și 404 în consolă      |

## Ce rămâne sub 90 și de ce (ținta NU e atinsă peste tot)

1. **Categorie, checkout, 404 la prima vizită (83–89), și parțial coșul:** elementul cel mai mare de pe ecran este
   textul bannerului de cookie-uri, desenat de JavaScript după încărcare. Cu răspunsul salvat, aceleași pagini au
   92–99. Reparația ar pune bannerul în HTML-ul paginii, adică ar schimba ce intră în HTML-ul din cache: nu s-a făcut
   (decizie pentru proprietar).
2. **Coș (88–89):** liniile coșului se cer de la server abia după ce pornește JavaScript-ul. Reparația ar schimba cum
   se încarcă coșul (zonă exclusă din această fază).
3. **SEO sub 90 pe coș, checkout și 404:** intenționat (`noindex`, respectiv răspuns 404).

## Bundle (JavaScript trimis la prima încărcare)

First Load JS comun tuturor rutelor: **107 kB**; middleware: 39,8 kB. Rutele de vitrină: **261–272 kB** (cea mai mare:
`/produs/[slug]`). Tabelul complet din build: `local-data/perf-20b/build-inainte.log`; pe pachete:
`local-data/perf-20b/bundle.json` (din hărțile de surse, gzip aproximat proporțional).

### Cele mai mari dependențe pe rutele de vitrină (kB gzip, pagina de produs)

| Nr. | Pachet                                  | kB   |
| --- | --------------------------------------- | ---- |
| 1   | react-dom (copia din Next)              | 54,2 |
| 2   | tailwind-merge                          | 8,9  |
| 3   | react-server-dom-webpack (copia din Next) | 6,1 |
| 4   | codul client Next                       | 4,0  |
| 5   | react (copia din Next)                  | 2,1  |
| 6   | scheduler                               | 0,9  |
| 7   | process (polyfill)                      | 0,5  |
| 8   | @swc/helpers                            | 0,3  |
| 9   | class-variance-authority                | 0,2  |
| 10  | clsx                                    | 0,1  |

### Ce se încarcă unde nu trebuie

**Textele întregii aplicații, inclusiv ale administrării, ajung în vitrină.** `messages/ro.ts` (56 kB gzip) și
fișierele `admin-*-ro.ts` importate de el (peste 25 kB gzip: comenzi, conținut, facturare și altele) intră în
JavaScript-ul fiecărei pagini de vitrină, pentru că orice componentă client cheamă `getMessages()`, care întoarce un
singur obiect. Este cea mai mare economie posibilă (circa 80 kB din 260). Nu s-a reparat: cere împărțirea mesajelor în
„vitrină” și „admin” și atinge zeci de componente client, deci nu e o reparație mică. Vezi `docs/FINISAJE.md`.
