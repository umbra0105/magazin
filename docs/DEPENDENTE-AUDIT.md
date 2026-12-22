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
| `next` 15.5.28        | medie (3 avize)     | aplicația                            | **la rulare**                         | **da**                | 15.5.29           | **de actualizat înainte de lansare** |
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

1. `next` 15.5.29 (cu verificarea completă).
2. `vitest` / `vite` și `prisma` la ultimele versiuni minore, apoi `pnpm audit` din nou.
3. Ce rămâne (`postcss` din `next`) se reevaluează la trecerea la `next` 16.
