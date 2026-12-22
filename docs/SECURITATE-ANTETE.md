# Antetele de securitate: audit local (Faza 20b)

Măsurat pe un **build de producție** (director de build separat, port propriu, bază de probă), pe clase de rute, cu cererile
făcute de un script local. Adresa de probă e `http://localhost`, deci **HSTS și `Secure` pe cookie-ul de coș nu se pot vedea
aici**; ce ține de `https` e acoperit de teste și rămâne de verificat pe staging (lista de la final).

Testul care păzește tabelul: `apps/web/src/response-headers.test.ts` (plus `middleware-security.test.ts`, `csp-routes.test.ts`,
`admin-headers.test.ts`). Pică dacă o clasă de rute își pierde antetele.

## Antetele fixe (pe orice răspuns, `next.config.ts`)

| Antet | Valoare | Verdict |
|---|---|---|
| `X-Content-Type-Options` | `nosniff` | corect |
| `X-Frame-Options` | `SAMEORIGIN` | corect |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | corect |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` | corect |
| `X-Powered-By` | era `Next.js` pe pagini (fără versiune) | **reparat** (`poweredByHeader: false`) |
| `Server` | nu se trimite de aplicație (în instalare îl pune proxy-ul) | corect aici; de verificat pe staging |
| `Access-Control-Allow-*` | nu există pe nicio rută | corect |

## Pe clase de rute

| Clasă (exemple) | Politică de conținut | `Cache-Control` | Verdict |
|---|---|---|---|
| Pagini din cache: `/`, `/produs/…`, pagină CMS, 404 | fără `script-src` și `default-src` (decizia din 2026-12-14); `frame-ancestors`, `object-src 'none'`, `base-uri`, `form-action` | `s-maxage=60, stale-while-revalidate=…` | **decizie** (rămâne; securityheaders poate semnala lipsa restricției de scripturi) |
| Pagini dinamice: `/magazin`, `/categorie/…`, `/blog`, articol, `/contact`, autentificare | strictă, cu nonce | `private, no-store` | corect |
| Private: `/cos`, `/checkout`, `/cont`, `/comanda/…` | strictă, cu nonce (404: varianta din cache) | `private, no-store` | corect |
| Fără sesiune: `/cont`, `/admin` (redirecționare), `/api/admin/*` (401) | — | `private, no-store` | corect |
| Admin autentificat: `/admin`, `/admin/comenzi` | strictă, cu nonce | `no-store, max-age=0` + `X-Robots-Tag: noindex` | corect |
| API de admin (export, șabloane, încărcare) | — | `no-store` | corect |
| API private: export cont, factură, descărcare, acces digital, previzualizare | — | `no-store` pe răspunsul reușit | corect |
| API private, răspunsuri de eroare (401/404 fără date) | — | fără antet pe câteva | corect (nu conțin date) |
| API publice: `/api/maintenance`, `/api/contact`, webhook de plată, `security-policy` | — | `no-store` | corect |
| API publice: `/api/search/suggest` | — | `private, max-age=30` | corect |
| API publice: `/api/monitoring/config` | — | `public, max-age=300` | corect (configurație publică) |
| `/api/health` | — | fără antet | corect (fără date) |
| Fișiere statice `/_next/static` | — | `public, max-age=31536000, immutable` | corect |
| Media `/media/…` | varianta din cache | `public, max-age=31536000, immutable` | corect |
| `/storage/signed/…` | varianta din cache | `no-store` (refuz) | corect |
| `robots.txt`, `sitemap.xml`, `llms.txt`, `theme.css` | — | publice, cu termen | corect |

Rutele de API nu primesc politică de conținut: întorc JSON sau fișiere, iar `nosniff` și `X-Frame-Options` sunt puse.

## Cookie-uri

| Cookie | `HttpOnly` | `SameSite` | `Secure` | Verdict |
|---|---|---|---|---|
| Sesiune (`__Secure-better-auth.session_token`) | da | `Lax` | da (în producție) | corect |
| Coș (`ecom_cart`) | da | `Lax` | când adresa publică e `https` | corect |
| Confirmare comandă | da | `Lax` | când adresa publică e `https` | corect |
| Consimțământ | nu (îl citește și scrie bannerul) | `Lax` | pe `https` | corect (nu e secret) |
| Asistentul de instalare | da | `Strict` | când adresa e `https` | corect |

## Nu s-a schimbat (decizia fazei)

Politica de conținut a paginilor din cache, HSTS (doar producție cu `https`, fără `includeSubDomains` și `preload`) și nu s-a
adăugat niciun antet `Cross-Origin-*` (pot strica redirecționări de plată, 3-D Secure sau încorporări).

## De verificat pe staging (Faza 21/22), cu securityheaders.com

1. Scanează acasă, o pagină de produs, `/cos`, `/checkout` și `/autentificare` pe adresa publică `https`.
2. `Strict-Transport-Security` apare pe pagini (`max-age` de 180 de zile).
3. Cookie-urile de sesiune, coș și confirmare au `Secure`.
4. `Server` (pus de proxy) nu arată versiunea; `X-Powered-By` lipsește.
5. Nota pentru paginile din cache: dacă securityheaders cere restricție de scripturi, e decizia de mai sus, nu o eroare nouă.
6. O plată reală de probă (card, cu 3-D Secure) funcționează cu antetele de mai sus.

## Control după `next` 15.5.31 (mini-faza `actualizare-next`)

Același script de probă ca în 20b (44 de rute, pe clase, cu cont proprietar, client și coș), pe un build de producție cu `next`
15.5.31, pe o bază de probă nouă. Față de fișierul din 20b, **singurele diferențe** sunt: `X-Powered-By` (acel fișier e de dinaintea
reparației din 20b: acum lipsește peste tot, cum cere tabelul de mai sus) și `x-nextjs-cache` (`HIT` → `MISS` la două pagini din
cache, pentru că serverul de probă era proaspăt pornit; nu e un antet de politică). **Politica de conținut (CSP, cu nonce pe
paginile dinamice și fără `script-src` pe cele din cache), `Cache-Control`, antetele fixe, cookie-urile și codurile de stare
sunt identice pe toate cele 44 de rute.** Tabelul de mai sus rămâne valabil neschimbat. Testele care îl păzesc
(`response-headers.test.ts`, `middleware-security.test.ts`, `csp-routes.test.ts`, `admin-headers.test.ts` și testele de arhitectură
de proxy) rulează nemodificate în `verify:full`.

Notele de lansare nu declară nicio schimbare de nonce, `Cache-Control` sau ordine a antetelor; singura corecție pe antete este scoaterea
antetelor interne de middleware din răspunsurile Edge (nu avem rute Edge) și a antetelor platformei din lanțurile de redirecționare ale
Server Actions (doar Vercel).
