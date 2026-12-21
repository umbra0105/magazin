# Accesibilitate (Faza 20b)

## Ce s-a verificat și cum

- axe-core 4.14.1 (prin `@axe-core/playwright`), regulile WCAG 2.0 și 2.1, nivelurile A și AA.
- 22 de ecrane: acasă, listă, categorie, produs, coș, checkout, cont, comenzile contului, autentificare, înregistrare,
  contact, 404, pagină CMS, blog, articol; în administrare: Panou, lista de comenzi, o comandă, un produs în editor,
  Rapoarte, Colete întârziate, Setări.
- Ambele teme (deschisă și închisă), la 390 px și 1440 px: 88 de rulări, pe build de producție cu date demonstrative.
- Separat de axe (nu e regulă WCAG 2.1 AA): țintele de atingere sub 44 px la 390 px.
- axe prinde doar o parte dintre probleme. Nu înlocuiește o probă cu cititor de ecran și una doar cu tastatura.

## Reguli încălcate

| Regulă (impact)                          | Unde                                   | Elemente | Verdict                                                                                          |
| ---------------------------------------- | -------------------------------------- | -------- | ------------------------------------------------------------------------------------------------ |
| `label-content-name-mismatch` (serios)   | Panou: cele 3 carduri de stoc          | 3        | **Reparat**: numele accesibil e textul vizibil plus «Vezi variantele» / «Vezi starea…»            |
| `label-content-name-mismatch` (serios)   | toate ecranele de admin: meniul de cont | 1       | **Reparat** (numele conține emailul). axe încă îl semnalează: vezi mai jos                        |
| `scrollable-region-focusable` (serios)   | Rapoarte la 390 px: tabelul            | 1        | **Reparat**: regiune cu nume, focalizabilă de la tastatură                                        |
| două elemente `<main>` (în afara axe)    | Setări → Aspect (previzualizarea)      | 1        | **Reparat**                                                                                       |
| contrast                                 | niciunul, în ambele teme               | 0        | -                                                                                                 |

După reparații rămâne o singură semnalare, la 1440 px, pe meniul de cont: butonul are numele «Meniul utilizatorului:
email», iar axe numără în textul vizibil și inițiala din avatar, care e decorativă (`aria-hidden`). Este un fals
pozitiv; regula e una experimentală a axe.

## Ținte de atingere (telefon)

**Reparate (cel puțin 44 px pe telefon):** numele magazinului în antet (vitrină, checkout, autentificare), firimiturile,
«Setările cookie-urilor» din subsol, «Ai uitat parola?», legăturile spre comenzi și «Toate comenzile» din cont (erau între
20 și 28 px).

**Rămase:**

- «Sari la conținut» (40×24): vizibil doar la focalizare cu tastatura, nu e o țintă de atingere.
- Administrare (S3, `docs/FINISAJE.md`): firimiturile (20 px), bifele din liste și din editor (16–20 px), filtrele din
  lista de comenzi (20 px). Țin de mărimile din sistemul de design al adminului (`docs/17`).

## Garda

`e2e/accessibility.spec.ts` păzește reparațiile, fără axe în dependențele repo-ului. Pentru o rulare completă cu axe
(manual, fără să intre în `package.json`): se instalează `@axe-core/playwright` într-un folder din afara repo-ului și se
rulează pe ecranele de mai sus un `new AxeBuilder({ page }).withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa"])`.
Adăugarea lui ca dependență de dezvoltare, cu un test de fum, este o propunere (S3): decizia proprietarului.
