# 08 — Instalare, distribuție și actualizări

**Acesta e fișierul care lipsea complet din planul inițial.** E ceea ce transformă un magazin online într-un *produs* pe care îl poți instala de 20 de ori.

---

## 1. Realitatea: Next.js nu e PHP

„Urc arhiva pe server și gata" funcționează la WordPress pentru că PHP e interpretat de Apache. Next.js are nevoie de: Node.js 24 LTS (Node 20 nu mai primește actualizări de securitate din 30 aprilie 2026), un proces care rulează permanent, un build, PostgreSQL, Redis, un reverse proxy și un process manager. Nu merge pe hosting partajat.

### Trei variante reale de distribuție

#### 🥇 Varianta A — Pachet Docker (recomandată)
Livrezi un folder cu: `docker-compose.yml`, `.env.example`, `install.sh`, `update.sh`, `backup.sh` + imaginile aplicației (din registry privat sau ca `.tar` exportat).

```
magazin-package-v1.4.2/
├─ docker-compose.yml
├─ .env.example
├─ install.sh
├─ update.sh
├─ backup.sh
├─ Caddyfile
├─ extensions/          ← personalizările clientului, nu se suprascriu
└─ README.md
```
Client: `./install.sh` → răspunde la 3 întrebări → deschide `https://domeniu.ro/install` → wizard.

- ✅ Reproductibil, identic peste tot, actualizare într-o comandă
- ✅ Postgres + Redis + app + Caddy cu SSL automat, într-un bloc
- ✅ Rollback la versiunea anterioară e trivial
- ❌ Necesită un VPS cu Docker (nu e o problemă reală în 2026)

#### 🥈 Varianta B — Arhivă cu build standalone
`next build` cu `output: 'standalone'` produce un folder auto-conținut. Arhivezi `.next/standalone` + `.next/static` + `public` + `prisma` + scripturi. Clientul rulează cu PM2 sau systemd.

- ✅ Fără Docker, arhivă „clasică"
- ❌ Trebuie să instalezi manual Node, Postgres, Redis, PM2, Nginx
- ❌ Diferențe între servere → suport greu

#### 🥉 Varianta C — Repo Git privat + script de deploy
Cel mai simplu pentru tine, dar clientul vede codul sursă. Bun dacă vinzi „la cheie", nu ca produs.

### 👉 Recomandare
**A pentru livrare, B ca fallback pentru clienții care refuză Docker.** Construiește pentru A; B iese aproape gratis dintr-un `output: 'standalone'` bine configurat.

---

## 2. Wizard de instalare (`/install`)

Prima impresie a produsului tău. Trebuie să dureze sub 5 minute.

Rulează după `scripts/install.sh` (Faza 18b), care a pornit deja stiva Docker: baza, migrațiile și seed-ul de bază sunt făcute de pachet. Asistentul configurează magazinul; nu instalează servicii. Deciziile de mai jos sunt ale utilizatorului (2026-12-15 și 2026-12-16) și înlocuiesc planul inițial acolo unde acesta spunea altceva.

### Pași

```
Poarta          Instalat = indicatorul «instalare încheiată» SAU există un Owner SAU personal de
                administrare → 404 permanent (pagina, acțiunile și rutele API), verificat la
                fiecare cerere
0. Cod          INSTALL_CODE din .env (generat și afișat o singură dată de install.sh)
1. Cerințe      doar stare: Node 24.7+, Postgres (și versiunea), extensiile pg_trgm și unaccent,
                migrațiile aplicate din cele existente (dacă lipsesc: comanda de rulat), Redis,
                stocare scriibilă, APP_KEY, APP_URL, proxy-uri de încredere
                Roșu blochează; galben (de exemplu APP_URL fără https) lasă să continui
2. Magazin      nume, URL (din APP_URL, doar afișat), monedă RON și limbă RO (fixe), fus orar
                (implicit Europe/Bucharest), cota TVA standard (implicit din registru, 21%),
                țări permise la vânzare (implicit RO)
3. Firmă        denumire, formă juridică, CUI, Reg. Com., sediu, capital social, email, telefon,
                IBAN, bancă; aceeași validare și același serviciu ca «Setări» → «Datele firmei»
4. Aspect       preset (Minimal / Bold / Editorial), culoare de accent, logo și favicon,
                previzualizare live
5. Email        opțional: SMTP și «Trimite un email de test» (formularul din Setări); se poate sări
6. Conținut     [ ] ciornele paginilor legale (rămân nepublicate)
                [ ] meniurile implicite (doar dacă lipsesc)
                [ ] date demo (5 categorii, circa 20 de produse), nebifat
7. Administrator nume, email, parolă de două ori (regulile din setări); un singur Owner. În aceeași
                tranzacție: contul, indicatorul de instalare, revocarea sesiunii asistentului, auditul;
                pagina de încheiere duce la autentificare
```

### Ce s-a schimbat față de planul inițial

- **Contul de administrator e ULTIMUL pas, nu al cincilea** (decis în Faza 18c). Regula porții spune «există un Owner → 404», fără excepții; dacă Owner-ul s-ar fi creat la mijloc, pașii de după n-ar mai fi fost accesibili. Creat odată cu finalizarea, regula rămâne literală, iar «un singur Owner» și «finalizare atomică» sunt aceeași tranzacție.
- **Fără «formă juridică» și «capital social»:** nu există în «Setări» → «Datele firmei», pe care asistentul o refolosește (se trec în denumire sau se adaugă ulterior în ambele locuri).
- **Fără pas «Bază de date».** Asistentul nu cere, nu afișează și nu scrie parametri de conexiune; ei rămân în `.env`, gestionați de pachet.
- **Fără migrații din browser.** Le rulează serviciul `migrate` al pachetului; asistentul arată doar câte sunt aplicate.
- **Fără alegerea unui kit** (kiturile sunt la final, după Faza 22).
- **Fără generare de chei în browser.** `APP_KEY` se generează la `install.sh`, nu se afișează și nu se descarcă din asistent; pagina de încheiere amintește să fie păstrată (fără ea, credențialele criptate devin ilizibile).
- **Checklistul de «primii pași»** din panou rămâne în Faza 18d.

### Detalii care contează

- **Codul de instalare** protejează o instalare nouă de cine ajunge primul la adresă. În producție asistentul nu se deschide fără el. Se compară în timp constant, încercările greșite sunt limitate, iar codul nu apare în URL, antete, jurnale, răspunsuri sau erori. După un cod corect, asistentul ține o sesiune scurtă, semnată, care se revocă la finalizare.
- **Reluabil:** fiecare pas se salvează la trimitere; la reîncărcare revii la primul pas nefăcut; pașii rămân editabili până la finalizare.
- **Fără migrație de schemă:** starea stă în `Setting`, în chei de sistem needitabile din interfața de Setări.
- **Date demo:** se șterg printr-o singură acțiune din «Setări» → «Date demo»; produsele cu istoric se arhivează, nu se șterg.
- Erorile sunt umane: «Nu mă pot conecta la baza de date. Verifică dacă serviciul rulează.», nu un stack trace.
- Paginile legale generate au bannerul existent: «Text template. Consultă un avocat înainte de lansare.»
- Asistentul nu schimbă plăți, stoc, prețuri, facturare sau comenzi.

---

## 3. Mecanism de actualizare

Fără asta, la a cincea instalare devii prizonierul propriului produs.

### Principii
1. **Nu modifici niciodată core-ul per client.** Fără excepții. Prima excepție e începutul sfârșitului.
2. **Migrațiile sunt versionate, idempotente și niciodată distructive** într-un release minor.
3. **Versiune semantică** stocată în `packages/config/version.ts` și în DB (`Setting: app_version`).
4. **Backup automat înainte de orice update.**

### Fluxul de update
```bash
./update.sh
  1. verifică versiunea curentă vs. cea disponibilă
  2. backup DB + storage → ./backups/2026-09-06-v1.4.1.tar.gz
  3. docker compose pull
  4. docker compose up -d --no-deps app worker
  5. rulează migrațiile (prisma migrate deploy)
  6. golește cache-ul, reindexează search
  7. health check → dacă eșuează: rollback automat la imaginea anterioară + restore DB
  8. scrie versiunea nouă în DB, afișează changelog-ul în admin
```

### În admin: „Sistem → Actualizări"
- Versiune instalată, versiune disponibilă, changelog
- Buton „Verifică actualizări" (opțional: ping către un endpoint al tău)
- Istoric de actualizări cu status
- Avertisment dacă există fișiere modificate în core (checksum) — semn că cineva a făcut hack

### Compatibilitate
- Documentează **breaking changes** în `CHANGELOG.md` la fiecare release major
- Migrațiile de date (nu doar de schemă) rulează ca joburi, cu progres
- Testează update-ul de la fiecare versiune anterioară minoră către cea nouă, automat în CI

---

## 4. Sistem de extensii (personalizare fără fork)

Clientul X vrea un câmp în plus la checkout. Clientul Y vrea o secțiune specială pe homepage. Dacă rezolvi asta modificând core-ul, ai terminat produsul. Soluția:

### 4.1 Feature flags
Prima linie de apărare. 80% din cereri sunt „vreau/nu vreau funcția asta".

### 4.2 Blocuri CMS custom
Homepage-ul și paginile sunt construite din blocuri. Un bloc nou = un fișier în `/extensions/blocks/`, înregistrat automat. Nu atinge core-ul.

### 4.3 Registry de hooks
```ts
// packages/extensions/registry.ts
hooks.on('order.before_place', async (ctx) => { ... })
hooks.on('order.placed', async (order) => { ... })
hooks.on('product.saved', async (product) => { ... })
hooks.filter('checkout.fields', (fields) => [...fields, customField])
hooks.filter('price.calculate', (price, ctx) => price)
hooks.filter('email.template', (tpl, key) => tpl)
```
Extensiile din `/extensions` se încarcă la boot. Folderul e exclus din update.

### 4.4 Override de componente
```ts
// extensions/overrides.ts
export default {
  'storefront/ProductCard': () => import('./MyProductCard'),
  'storefront/Footer': () => import('./MyFooter'),
}
```
Registry-ul rezolvă componenta din override dacă există, altfel folosește implicitul.

### 4.5 CSS custom + JS custom din admin
Câmp în Setări → Aspect pentru CSS și pentru scripturi în `<head>`/`<body>`. Rezolvă alte 10% din cereri fără cod.

### 4.6 Webhook-uri și API v1
Restul integrărilor specifice se fac din exterior, nu în cod.

---

## 5. Licențiere (opțional)

Dacă vinzi pachetul ca produs:
- Cheie de licență introdusă la instalare, validată online (grație de 14 zile dacă serverul tău de licențe e indisponibil — **niciodată nu opri magazinul clientului**)
- Cheia deblochează: actualizări, suport, module premium
- Fără licență validă: magazinul funcționează, dar nu primește update-uri și afișează un avertisment în admin
- ⚠️ Nu face DRM agresiv. Un magazin oprit din cauza licenței îți distruge reputația mai repede decât pirateria.

Alternativa curată: vinzi *instalarea și mentenanța*, nu codul. Abonament lunar pentru update-uri și suport.

---

## 6. Neutralitatea pachetului (checklist)

Un pachet proaspăt instalat, fără nicio setare, trebuie să:
```
[ ] Nu afișeze nicăieri numele companiei tale
[ ] Aibă un logo placeholder neutru
[ ] Aibă titlul „Magazin online" și culori neutre
[ ] Nu conțină niciun link către site-ul tău în frontend
[ ] Nu trimită niciun email către tine
[ ] Nu conțină niciun ID de analytics hardcodat
[ ] Nu aibă niciun text în engleză vizibil clientului final
[ ] Aibă toate textele din UI-ul de admin într-un fișier de traduceri
```
Un credit discret („Powered by X") e acceptabil, dar **fă-l dezactivabil din setări**.

---

## 7. Documentație de livrat cu pachetul

| Document | Pentru cine |
|---|---|
| `README.md` — cerințe server, instalare pas cu pas | Cine instalează |
| `MANUAL-ADMIN.md` — cum administrezi magazinul, cu capturi | Clientul final |
| `CHANGELOG.md` | Toți |
| `RUNBOOK.md` — ce faci când pică plata/curierul/DB-ul | Suport |
| `EXTENSIONS.md` — cum scrii o extensie, ce hooks există | Dezvoltatori |
| `LEGAL.md` — ce trebuie completat înainte de lansare | Client |
| Video de 10 min: primii pași după instalare | Client |

Documentația nu e opțională la un produs instalabil. E jumătate din valoare.

---

## 8. Configurația VPS recomandată per instalare

| Magazin | vCPU | RAM | Disk |
|---|---|---|---|
| Mic (sub 1.000 produse, sub 100 comenzi/lună) | 2 | 4 GB | 40 GB |
| Mediu | 4 | 8 GB | 80 GB |
| Mare (peste 10.000 produse) | 8 | 16 GB | 160 GB + storage separat |

Servicii pe VPS: `app` (Next.js), `worker` (BullMQ), `postgres`, `redis`, `caddy`.
Hardening obligatoriu: user non-root, SSH keys only, UFW, fail2ban, unattended-upgrades, swap, backup off-site.

> **Notă (Faza 18b, măsurat):** dimensiunile de mai sus sunt pentru RULARE. Build-ul imaginii `app` nu se termină pe 4 GB de RAM (oprit de OOM la 3,5 GB); construiește imaginile în altă parte și încarcă-le (`install.sh --skip-build`) sau folosește un server de 8 GB pentru build. Detalii: `docs/package/BUILD-MEMORIE.md`.
