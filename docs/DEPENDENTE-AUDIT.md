# Auditul dependențelor (Faza 20b)

Data: 2026-12-22. **Nu s-a actualizat nimic**; `package.json` și `pnpm-lock.yaml` sunt neschimbate.

## Cum s-a rulat

`pnpm audit` (pnpm 12.10.1) într-un container `node:24-bookworm-slim`, cu repo-ul montat **doar pentru citire**:

```
docker run --rm -v "<repo>:/repo:ro" -w /repo node:24-bookworm-slim sh -c "corepack enable && pnpm audit --json"
```

Rezultat pe tot arborele: **2 critice, 8 ridicate, 14 medii, 2 scăzute**. Cu `--prod`: 2 / 8 / 13 / 2. `--prod` nu înseamnă
„rulează pe server”: include și dependențe opționale ale bibliotecilor și unelte Prisma care nu se execută la rulare.

## Pe pachete

„Vede date de clienți?” este o apreciere din folosirea pachetului în proiect, nu o analiză a fiecărui aviz.

| Pachet (versiune)     | Gravitate           | Cine îl aduce                        | Când rulează                          | Vede date de clienți? | Versiune reparată | Verdict                          |
| --------------------- | ------------------- | ------------------------------------ | ------------------------------------- | --------------------- | ----------------- | -------------------------------- |
| `next` 15.5.28        | medie (3 avize)     | aplicația                            | **la rulare**                         | **da**                | 15.5.29           | **actualizat în `actualizare-next` (15.5.31, vezi mai jos)** |
| `postcss` 8.4.31      | ridicată, medie (4) | `next`                               | la build, pe CSS-ul nostru            | nu                    | 8.5.23            | urmărit                          |
| `mysql2` 3.15.3       | ridicată, medie (3) | `better-auth`, `prisma` (opțional)   | nefolosit (baza e PostgreSQL)         | nu                    | 3.25.0            | urmărit                          |
| `deepmerge-ts` 7.1.5  | ridicată            | `prisma` → `@prisma/config`          | unealta Prisma (migrații)             | nu                    | 8.0.0             | urmărit                          |
| `effect` 3.20.0       | ridicată            | `@prisma/config`, `@hookform/resolvers` | unealta Prisma                     | nu                    | 3.22.1            | urmărit                          |
| `fast-uri` 3.1.8      | medie, scăzută (4)  | `ajv` (`@prisma/dev`, `@hookform/resolvers`) | nefolosit la rulare           | nu                    | 3.1.9             | urmărit                          |
| `cross-spawn` 7.0.6   | critică, ridicată   | `@prisma/dev` → `foreground-child`   | unealtă de dezvoltare; doar Windows   | nu                    | 7.1.1             | urmărit                          |
| `vite` 8.3.3          | critică             | `vitest`                             | doar teste (serverul de dezvoltare)   | nu                    | 8.3.7             | urmărit                          |
| `glob` 13.0.6         | medie (2)           | `@sentry/nextjs`                     | la build                              | nu                    | 14.0.6            | urmărit                          |
| `minimatch` 10.2.6    | medie (2)           | `glob`, `eslint`                     | la build și la lint                   | nu                    | 11.0.8            | urmărit                          |
| `semver` 7.8.5, 6.3.1 | medie               | `sharp`, `bullmq`, unelte de lint    | la rulare, pe versiuni, nu pe intrări | nu                    | 7.8.6, 6.3.2      | urmărit                          |

## `next`: cele trei avize, pe proiectul nostru

| Aviz                  | Ce cere ca să fie exploatat                                                                 | La noi                                                            |
| --------------------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `GHSA-f3mh-rxg3-f5g2` | rute cu runtime Edge care pun cookie-uri                                                    | nicio rută nu declară runtime Edge                                |
| `GHSA-pc58-hwjq-p385` | rute care întorc neschimbat un răspuns luat cu `fetch`, în spatele unui proxy HTTP/1.1      | niciun `route.ts` nu cheamă `fetch`                               |
| `GHSA-7qx7-33qx-rqx2` | ocolirea refuzului de SVG în optimizatorul de imagini                                       | aplicația nu folosește `next/image`; endpoint-ul Next există totuși |

Verificarea „la noi” este o căutare în cod, nu o dovadă. Actualizarea la 15.5.29 este una mică.

## Lista urmărită din `docs/06`

- `deepmerge-ts`, `mysql2`, `fast-uri`, `postcss`: încă au avize (tabelul de mai sus). Concluzia din 12b rămâne.
- `deepmerge` 4.3.1 (din `html-to-text`, prin `@react-email/render`): instalat, fără aviz în această rulare.
- Noi față de listă: `next`, `effect`, `cross-spawn`, `vite`, `glob`, `minimatch`, `semver`.

## Propunere pentru o mini-fază de actualizări

1. `next` 15.5.31 (cu verificarea completă): **făcut** în mini-faza `actualizare-next` (secțiunea de mai jos).
2. `vitest` / `vite` și `prisma` la ultimele versiuni minore, apoi `pnpm audit` din nou.
3. Ce rămâne (`postcss` din `next`) se reevaluează la trecerea la `next` 16.

## Actualizarea `next` 15.5.31 (mini-faza `actualizare-next`)

Data: 2026-12-22. `next` de la **15.5.28** la **15.5.31**; nimic altceva nu s-a actualizat. Ținta inițială era 15.5.29 (cele trei
avize medii de mai sus); la pornire s-a văzut că 15.5.31 (publicată la 2026-12-15) acoperă și cinci avize ridicate și trei medii
pe care 15.5.29 nu le acoperă, iar utilizatorul a ales 15.5.31. **15.5.30 nu e publicată** (nu există nici în registrul npm,
nici ca lansare pe GitHub; în Git există doar commit-ul ei de versiune, cu toate corecțiile din 15.5.31 mai puțin o corecție de CI).

### Note de lansare, pe scurt

Sursa: paginile de lansare `v15.5.28`, `v15.5.29` și `v15.5.31` din `vercel/next.js` și lista celor 22 de commit-uri dintre
`v15.5.28` și `v15.5.31` (`gh api repos/vercel/next.js/compare/v15.5.28...v15.5.31`).

- **15.5.29** (2026-11-03): cele trei avize medii. Commit-uri: cookie-urile interne de middleware scoase din răspunsurile Edge,
  antetele de lungime ale răspunsurilor `fetch` redirecționate, verificarea tipului de imagine (AVIF/HEIC).
- **15.5.31** (2026-12-15): cinci avize ridicate și trei medii. Commit-uri: antetele platformei nu mai ies în lanțurile de
  redirecționare din Server Actions; corpurile răspunsurilor la `HEAD` se anulează; matcher-ele de middleware testează **fiecare**
  valoare a unei chei de query repetate; un `distDir` care se suprapune peste o rădăcină servită static e respins; cererile de
  prefetch rămân pe originea curentă; optimizatorul de imagini ocolește TIFF, limitează dimensiunile PNG, curăță EXIF și validează
  blocurile PNG; `webpki-roots` actualizat.
- **Schimbări de comportament care ne ating?** Nicio schimbare declarată în nonce-ul CSP, în `Cache-Control` sau în ordinea
  antetelor; cele de mai sus sunt corecții de securitate. Singura care poate atinge configurația noastră: `distDir` e respins
  dacă se suprapune cu o rădăcină servită static; la noi `distDir` e `.next` (sau `NEXT_DIST_DIR`: `.next-probe`, `.next-e2e`),
  în afara lui `public/`. Că antetele și cache-ul nu s-au mișcat se dovedește prin testele existente și prin proba de antete de
  mai jos, nu prin note.

### Avizele din 15.5.29 și 15.5.31, cu sursa lor oficială

Sursa fiecărui aviz: avizul de securitate GitHub al proiectului (`https://github.com/vercel/next.js/security/advisories/<id>`),
citit prin `gh api repos/vercel/next.js/security-advisories/<id>` (gravitate, interval vulnerabil, versiune reparată, descriere).
Toate cele 11 s-au putut confirma dintr-o sursă oficială; **«neconfirmat»** apare doar acolo unde nu s-a putut. Coloana «La noi» e o
căutare în cod, **nu o dovadă**.

| Aviz (CVE)                                           | Gravitate | Vulnerabil → reparat (linia 15.x) | Ce cere ca să fie exploatat                                                                                   | La noi                                                                                         |
| ---------------------------------------------------- | --------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `GHSA-f3mh-rxg3-f5g2` (CVE-2026-119346)              | medie     | ≤ 15.5.28 → 15.5.29               | rute cu runtime Edge (route handlers, API Pages Edge) care pun cookie-uri cu `NextResponse`                   | nicio rută nu declară runtime Edge; middleware-ul nu pune cookie-uri                           |
| `GHSA-pc58-hwjq-p385` (CVE-2026-119348)              | medie     | ≤ 15.5.28 → 15.5.29               | rută care întoarce neschimbat un răspuns luat cu `fetch`, în spatele unui proxy HTTP/1.1 cu răspunsuri în coadă | niciun `route.ts` nu cheamă `fetch`                                                            |
| `GHSA-7qx7-33qx-rqx2` (CVE-2026-119347)              | medie     | ≤ 15.5.28 → 15.5.29               | optimizatorul de imagini `/_next/image` pe un SVG trimis de atacator                                          | niciun import `next/image`, fără `images` în configurație; endpoint-ul Next există totuși      |
| `GHSA-4f2j-f7g9-g3gf` (CVE-2026-154798)              | ridicată  | ≤ 15.5.29 → 15.5.31               | aplicație găzduită pe Vercel, cu Server Action care redirecționează spre o rută care redirecționează în afară | găzduire proprie, nu Vercel; nu s-a căutat un astfel de lanț (lipsa lui nu e dovedită)        |
| `GHSA-rq6j-fh97-5944` (CVE-2026-154808)              | ridicată  | ≤ 15.5.29 → 15.5.31               | `distDir` care se suprapune peste un director servit static (ex. `public/`)                                   | `distDir` e `.next` sau `NEXT_DIST_DIR` (`.next-probe`, `.next-e2e`): în afara lui `public/`   |
| `GHSA-88fg-wmqf-r2vf` (CVE-2026-154801)              | ridicată  | ≤ 15.5.29 → 15.5.31               | Route Handler cu răspuns în flux (SSE) care exportă `GET` dar nu `HEAD`                                       | niciun `text/event-stream`, `ReadableStream` sau `TransformStream` în `apps/web/src`           |
| `GHSA-8887-pcm3-cj28` (CVE-2026-154800)              | ridicată  | ≤ 15.5.29 → 15.5.31               | `/_next/image` cu o imagine TIFF servită de aceeași origine (avatar, încărcare)                               | nu folosim optimizatorul; media proprie (`/media/…`) trece prin `sharp`, nu prin Next          |
| `GHSA-7v27-pfr2-q832` (CVE-2026-154799)              | ridicată  | ≤ 15.5.29 → 15.5.31               | `images.remotePatterns` către o gazdă a atacatorului                                                          | fără `images` în configurație, deci fără gazde la distanță                                     |
| `GHSA-v7pf-f7p7-pj9g` (CVE-2026-154810)              | medie     | ≤ 15.5.29 → 15.5.31               | `<Link href>` influențat de atacator; pe Next 15 doar cu `experimental.clientSegmentCache`                    | `clientSegmentCache` nu e activat (în `experimental` e doar `middlewareClientMaxBodySize`)     |
| `GHSA-v3w4-h9c5-whmh` (CVE-2026-154809)              | medie     | ≤ 15.5.29 → 15.5.31               | autorizare în middleware cu matcher cu condiții pe query și un parametru repetat                              | matcher-ul nostru e doar pe cale (fără `has`/`missing` pe query); accesul se verifică în rute  |
| `GHSA-ccxq-p9j9-rxm5` (CVE-2026-154807)              | medie     | ≤ 15.5.29 → 15.5.31               | `next/font/google` **cu Turbopack**                                                                           | folosim `next/font/google`, dar fără Turbopack (`next build` și `next dev` obișnuite)          |

### Ce s-a schimbat în `pnpm-lock.yaml`

Un singur pachet «mare» și cele aduse de aceeași versiune; nimic altceva nu și-a schimbat versiunea (verificat: după ce în
fișierul nou se înlocuiește `15.5.31` cu `15.5.28`, singurele linii rămase diferite sunt cele de integritate ale pachetelor de mai jos).

| Pachet                                                                                                               | De la    | La       |
| -------------------------------------------------------------------------------------------------------------------- | -------- | -------- |
| `next`                                                                                                               | 15.5.28  | 15.5.31  |
| `@next/env`                                                                                                          | 15.5.28  | 15.5.31  |
| `@next/swc-*` (8 pachete: darwin arm64 și x64, linux arm64 și x64 gnu și musl, win32 arm64 și x64)                   | 15.5.28  | 15.5.31  |

Referințele către `next@15.5.31` (cheile de peer ale `@sentry/nextjs` și `better-auth`, `importers`, `snapshots`) s-au mutat odată cu
el. `apps/web/package.json`: `next` de la `^15.5.28` la `^15.5.31`. Lockfile-ul s-a produs într-un container `node:24-bookworm-slim`
cu repo-ul montat doar pentru citire (`pnpm install --lockfile-only`, pnpm 12.10.1), apoi s-au copiat în repo doar cele două fișiere.

### `pnpm audit`, din nou (aceeași metodă ca în 20b: container, repo doar pentru citire)

| Moment                          | Critice | Ridicate | Medii | Scăzute |
| ------------------------------- | ------- | -------- | ----- | ------- |
| Înainte (`next` 15.5.28)        | 2       | 8        | 14    | 2       |
| După (`next` 15.5.31)           | 2       | 8        | 11    | 2       |

Cele trei avize `next` (`GHSA-f3mh-rxg3-f5g2`, `GHSA-pc58-hwjq-p385`, `GHSA-7qx7-33qx-rqx2`) **au dispărut**; **niciun aviz nou** a apărut,
iar lista celorlalte pachete e identică cu cea de mai sus. **Atenție:** baza folosită de `pnpm audit` **nu conține** cele opt avize
din 15.5.31 (nu le raporta nici pe 15.5.28), deci «audit curat pentru `next`» nu dovedește absența altor avize apărute după 15.5.31;
sursa celor opt rămâne avizul GitHub din tabel. Versiunea 15.5.31 este ultima 15.5.x publicată la data aceasta.

### Ce rămâne neactualizat (de reevaluat)

`postcss` 8.4.31 (adus de `next`; avizele lui se reevaluează la trecerea la `next` 16), `eslint-config-next`, `@next/eslint-plugin-next`,
`@sentry/nextjs`, `vite`, `vitest`, `prisma`, `mysql2`, `deepmerge-ts`, `effect`, `fast-uri`, `cross-spawn`, `glob`, `minimatch`, `semver`:
neatinse, cu verdictele din tabelul de la început.

## Dependență nouă: `uqr` (Faza 20c, 2026-12-22)

Aprobată de utilizator în promptul fazei («o singură dependență nouă, o bibliotecă de coduri QR»). Folosită doar pe server, la
configurarea 2FA, ca să deseneze codul QR cu adresa `otpauth://`; nimic nu pleacă din magazin.

| Câmp                | Valoare                                                                                              |
| ------------------- | ---------------------------------------------------------------------------------------------------- |
| Nume și versiune    | `uqr` **0.1.3** (versiune fixată, fără `^`), în `apps/web`                                           |
| Licență             | MIT                                                                                                  |
| Sursă               | `github.com/unjs/uqr` (întreținători `pi0`, `antfu`); publicată la 2026-04-03                        |
| Dependențe proprii  | niciuna                                                                                              |
| Mărime despachetată | 79 278 de octeți                                                                                     |
| Scripturi de instalare | niciunul                                                                                          |
| Rețea               | niciun apel (cod de calcul; verificat în `dist/`)                                                    |
| Ce aduce            | `encode` (matricea codului) și randare SVG / text                                                    |

`pnpm-lock.yaml` a fost produs într-un container `node:24.21.0-bookworm-slim`, cu repo-ul montat doar pentru citire
(`pnpm install --lockfile-only --ignore-scripts`); diferența față de lockfile-ul dinainte e doar `uqr@0.1.3` (8 linii), cu
integritatea identică cu cea din registru. Local s-a instalat cu `pnpm install --frozen-lockfile`.

Cealaltă candidată: `qrcode-generator` 2.0.4 (MIT, fără dependențe, 555 539 de octeți), respinsă pentru mărime.

## Actualizări mici din mini-faza `finisaje-b`

Data: 2026-12-30. Aceeași metodă (`pnpm audit` în container `node:24-bookworm-slim`, repo doar pentru citire). Lockfile-ul s-a produs
în container (`pnpm install --lockfile-only`, apoi `pnpm update -r --depth 100` doar pentru `vite`, `cross-spawn`, `fast-uri`,
`es-toolkit`, `semver`, `domutils`), local s-a instalat cu `pnpm install --frozen-lockfile`.

| Moment                  | Critice | Ridicate | Medii | Scăzute |
| ----------------------- | ------- | -------- | ----- | ------- |
| Înainte (2026-12-30)    | 2       | 12       | 16    | 2       |
| După                    | 0       | 2        | 8     | 0       |

Doar versiuni mici (patch sau minor) la ce folosim direct și **nicio dependență nouă în `package.json`**.

| Pachet                                   | De la   | La      | Cum                                        | Observații                                                                                                                                  |
| ---------------------------------------- | ------- | ------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `better-auth` (și `@better-auth/*`)      | 1.7.7   | 1.7.32  | `apps/web`, `packages/core`                | **la rulare.** Printre avizele închise: sesiuni revocate care puteau rămâne valabile cu `secondaryStorage` (`GHSA-fvxx-76fc-893x`)          |
| `sanitize-html`                          | 2.18.1  | 2.18.2  | `packages/core`                            | la rulare (descrieri de produs)                                                                                                             |
| `prisma`, `@prisma/client`, `@prisma/adapter-pg` | 7.10.0 | 7.10.1 | `packages/db`                        | aduce `deepmerge-ts` 8.0.2 (versiune majoră, tranzitivă, doar în unealta Prisma)                                                            |
| `domutils` (linia 4)                     | 4.0.2   | 4.1.0   | `overrides`                                | prin `sanitize-html`; fixat la 4.1.0, ca să nu aducă pachete tranzitive noi                                                                 |
| `postcss` (al lui `next`)                | 8.4.31  | 8.5.x   | `overrides`                                | la build                                                                                                                                    |
| `mysql2` (al lui `prisma`)               | 3.15.3  | 3.25.0  | `overrides`                                | nefolosit (baza e PostgreSQL); aduce `sql-escaper` în locul a trei pachete mici                                                             |
| `effect` (al lui `@prisma/config`)       | 3.20.0  | 3.22.1  | `overrides`                                | unealta Prisma                                                                                                                              |
| `semver` (al lui `bullmq`)               | 7.8.5   | 7.8.6   | `overrides`                                | la rulare, pe versiuni                                                                                                                      |
| `vite`                                   | 8.3.3   | 8.3.8   | `overrides` (`~8.3.8`)                     | doar teste; linia 8.4 ar fi adus un pachet nativ nou                                                                                        |
| `cross-spawn`, `es-toolkit`, `fast-uri`, `semver` 6 | | | lockfile                         | unelte de dezvoltare și de build                                                                                                            |

**Pachete tranzitive noi în lockfile:** `sql-escaper` (de la `mysql2`) și `@rolldown/binding-wasm32-wasi` cu `@emnapi/*` (de la
`vite` 8.3.8; se instalează doar pe platforme WASM).

Secțiunea `overrides` din `pnpm-workspace.yaml` se golește pe măsură ce pachetele-părinte ajung singure la aceste versiuni.

### Ce rămâne (toate cer o versiune majoră)

| Pachet                  | Gravitate           | Cine îl aduce                             | Când rulează              | De ce a rămas                                                                                                   |
| ----------------------- | ------------------- | ----------------------------------------- | ------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `domutils` 3.2.2        | 2 ridicate, 4 medii | `@react-email/render` → `html-to-text` → `htmlparser2` 8 | la trimiterea emailurilor (varianta text a HTML-ului nostru) | reparat doar în `domutils` 4: ar cere `htmlparser2` major sau `@react-email` nou |
| `glob` 13.0.6           | 2 medii             | `@sentry/nextjs`                          | la build                  | reparat doar în `glob` 14                                                                                        |
| `minimatch` 10.2.6      | 2 medii             | `glob`, `eslint`                          | la build și la lint       | reparat doar în `minimatch` 11                                                                                   |

`next` rămâne 15.5.31 (ultima 15.5.x publicată; avizele GitHub ale proiectului de după 2026-12-15 au fost verificate: niciunul nou).
