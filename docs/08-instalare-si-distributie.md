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
- **Checklistul de «primii pași»** din panou: făcut în Faza 18d (cardul «Primii pași» din Panou).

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

> **Construit în Faza 19** (ghid pas cu pas: `docs/package/ACTUALIZARE.md`). Ce s-a schimbat față de planul inițial: fără buton «Verifică actualizări»
> către exterior (nicio verificare online; versiunea disponibilă se înregistrează dintr-un manifest local cu `update.sh --check`), imaginile vin dintr-o
> **arhivă** (`docker load`), nu dintr-un `docker compose pull` (registrul privat vine în Faza 21), aplicația și worker-ul se OPRESC în timpul actualizării,
> iar `.env`, `extensions/` și `storage` nu se ating (apar doar în copie).

### Principii
1. **Nu modifici niciodată core-ul per client.** Fără excepții. Prima excepție e începutul sfârșitului.
2. **Migrațiile sunt versionate, idempotente și niciodată distructive** într-un release minor.
3. **Versiune semantică** stocată în `packages/config/src/version.ts` și în baza de date (`Setting` cheia de sistem `system.appVersion`; planul spunea `app_version`, dar registrul cere forma `grup.nume`). Comparația de versiuni e scrisă în proiect (`packages/config/src/semver.ts`, cu o copie în bash verificată pe aceleași perechi), fără dependență nouă.
4. **Backup automat înainte de orice update.**

### Fluxul real de update
```bash
./scripts/update.sh --archive ecom-release-<versiune>.tar.gz     # (--dry-run întâi)
  1. verifică arhiva (sume de control), versiunea curentă vs. cea din arhivă (refuză retrogradarea; salt major doar cu --allow-major), spațiul pe disc
  2. oprește aplicația și worker-ul (între copie și verificare nu intră comenzi: un rollback nu pierde nicio comandă)
  3. backup.sh: baza + fișierele + folderul extensions/ (APP_KEY separat); dacă eșuează: nicio modificare, repornește versiunea veche
  4. marchează imaginile curente «rollback», încarcă imaginile noi din arhivă
  5. rulează migrările (serviciul migrate), pornește aplicația și worker-ul
  6. /api/health: versiunea nouă și «ok», cu timp limită
  7. la orice eșec sau întrerupere: imaginile vechi + restaurarea copiei, apoi verifică din nou sănătatea
  8. scrie intrarea în istoric (system.updateHistory) și arată jurnalul de modificări
```
Imaginile au etichete stabile (`ecom-app:current`, `ecom-worker:current`, `:rollback`); `scripts/release-pack.sh` face arhiva din imaginile construite.

### În admin: «Sistem» → «Actualizări»
- Versiune instalată, versiune disponibilă (doar dacă `update.sh --check` a înregistrat una dintr-un manifest local), jurnalul de modificări (`CHANGELOG.md`)
- Istoric de actualizări cu stare (reușită, revenită, eșuată, refuzată)
- **Verificare de integritate** (SHA-256 al fișierelor de cod din imagine, manifest generat la construire): doar avertisment, cu lista fișierelor; nu oprește niciodată magazinul
- Doar Owner (permisiunea existentă `settings.security.write`)

### Compatibilitate
- Documentează **breaking changes** în `CHANGELOG.md` la fiecare release major
- Migrațiile de date (nu doar de schemă) rulează ca joburi, cu progres
- Testul de actualizare de la fiecare versiune minoră anterioară, în CI: **nu e scris în Faza 19** (există o singură versiune, 0.1.0); scriptul și testele locale cu docker simulat există, iar jobul de CI intră într-o mini-fază de proces separată

---

## 4. Sistem de extensii (personalizare fără fork)

> **Construit în Faza 19** (ghid: `docs/EXTENSII.md`). Ce s-a schimbat față de planul inițial: **nu există `price.calculate`** și niciun hook care poate anula, bloca sau
> modifica o comandă, o plată sau un total (decizia utilizatorului, 2026-12-17: extensiile ating doar ce nu e bani); evenimentele sunt notificări DUPĂ commit, filtrele sunt doar de
> prezentare; lista e mică (3 evenimente, 2 filtre); `checkout.fields` nu s-a făcut (ar cere schimbare de schemă). Extensiile sunt **cod de încredere al operatorului, nu un sandbox**.

### 4.1 Feature flags
Prima linie de apărare. 80% din cereri sunt „vreau/nu vreau funcția asta".

### 4.2 Extensii de comportament (la rulare, fără rebuild)
Folderul `extensions/<nume>/` cu `extension.json` (manifest validat cu Zod: nume, versiune, versiunea de aplicație compatibilă, intrare, hook-urile declarate) și un fișier de intrare.
Se încarcă la pornire, în aplicație și în worker, din folderul montat doar-citire; o extensie nevalidă, incompatibilă sau care aruncă se dezactivează și se raportează, iar aplicația pornește oricum.
Registrul de hook-uri stă pe `globalThis` (copii separate ale modulului în build-ul de producție ar vedea altfel registre diferite).
```js
export default function register(api) {
  api.on("order.placed", async (payload) => { /* notificare după commit */ });
  api.filter("storefront.tagline", (value) => ({ text: value.text })); // doar prezentare
}
```
Evenimente: `order.placed`, `order.paid`, `order.shipped` (din jurnalul comenzii, prin coadă BullMQ, în worker, izolate, cu timp limită). Filtre: `storefront.tagline`, `storefront.announcement`.
**Mod sigur**: o setare de sistem (și scoaterea montării din Compose) pornește magazinul fără nicio extensie.

### 4.3 Extensii de interfață (la construirea imaginii)
Fiind componente React, se includ la `next build`: cer o imagine proprie a clientului (conducta de imagini e a Fazei 21).
- **Înlocuirea componentelor** vitrinei, dintr-o listă închisă (`ProductCard`, `StoreFooter`), din `extensions/overrides/`, cu aceleași proprietăți ca originalul;
- **Blocuri CMS noi** din `extensions/blocks/`, cu câmpuri dintr-o listă închisă (text, număr, alegere, legătură, imagine, text îmbogățit); orice HTML trece prin `sanitizeRichHtml`.

### 4.4 CSS custom
Câmp în Setări → Aspect (există din Faza 6). Scripturile custom din setări sunt AMÂNATE (decizia utilizatorului, 2026-12-14).

### 4.5 Webhook-uri și API v1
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

### Rezultatul auditului (Faza 18d, 2026-12-17)

**Metoda:** o instalare proaspătă (bază nouă, doar migrată și cu seed-ul de bază, fără asistentul completat, fără date demo, fără setări), pornită din build-ul de producție cu `npm.cmd run dev:install-probe` (port propriu, bază de probă ștearsă la final); paginile vitrinei descărcate cu `curl` DUPĂ ce s-au șters din build paginile pre-randate și memoria cache de date (altfel prima cerere arată datele bazei cu care s-a făcut build-ul: vezi FINISAJE), apoi citite ca text (titlu, metadate, Open Graph, atribute `alt` și `aria-label`, legături, cuvinte englezești). Plus căutări în sursă și testul de arhitectură durabil `storefront-neutrality`. Nicio valoare reală (nume, domeniu, email) nu apare în teste, documente sau capturi.

| Linia | Rezultat | Cum |
| --- | --- | --- |
| 1. Numele companiei, legături către site-ul propriu, emailuri către cineva | **trecut** (2026-12-17) | Nicio adresă externă scrisă în sursa vitrinei și a emailurilor în afara a trei excepții motivate (spațiu de nume XML, legătura «hartă» construită din adresa firmei din setări, încărcătorul GA4 cu ID din setări și cu acord); niciun email real, niciun `bcc` sau destinatar scris în cod; în HTML-ul randat, nicio legătură externă și niciun `mailto:`. Căutarea de termeni personali (`npm.cmd run dev:neutrality`) a fost pregătită, dar `local-data/neutralitate-termeni.txt` nu exista: nu s-au căutat termeni personali |
| 2. Logo neutru, titlul «Magazin online», culori neutre | **trecut** (2026-12-17); favicon lipsă **inventariat în FINISAJE** | Titlul și `og:site_name` sunt «Magazin online», fără logo (antetul arată denumirea), culorile sunt cele ale presetului implicit; fără favicon și fără manifest (neutru). Emailurile și paginile legale folosesc denumirea din setări |
| 3. Niciun ID de analytics hardcodat | **trecut** (2026-12-17) | Sursa, build-ul (282 de fișiere) și HTML-ul randat: doar modelul de câmp «G-XXXXXXXXXX»; GA4 se încarcă doar din setări și cu acord. Garda durabilă pică la un ID nou |
| 4. Niciun text în engleză pentru clientul final | **trecut** (2026-12-17); un text vizibil trimitea la o fază: **reparat** în Faza 18d | Paginile vitrinei, 404, autentificare și formulare, metadate, `alt` și `aria-label`, emailurile și erorile de autentificare (mapate pe cod): nicio engleză. Două mesaje vizibile spuneau «în Faza 13/14»: corectate, cu testul `no-phase-references` scris întâi. 404-ul fără text în HTML: inventariat în FINISAJE |
| 5. Textele adminului într-un fișier de traduceri | **inventariat în FINISAJE** (cel puțin ~25 de locuri scrise în cod); textul depășit «Faza 13» de la «Coș și transport»: **reparat** | Numărate euristic (text în JSX, atribute, mesaje de eroare din acțiuni); sunt în română. Lista exactă e în FINISAJE |
| 6. Creditul «Powered by» dezactivabil din setări | **inventariat în FINISAJE** | `general.showPoweredBy` (implicit pornit) nu e citit de nicio pagină: pe o instalare proaspătă nu apare niciun credit, deci nu e nimic de oprit; un comutator acum ar fi un element mort. Nu s-a adăugat niciun credit |
| 7. Un test de arhitectură durabil | **făcut** (2026-12-17) | `test/architecture/storefront-neutrality.architecture.test.ts`: pică la o adresă externă, la un email sau la un ID de analytics nou în sursa vitrinei și a emailurilor; 4 mutanți pe regulile lui, toți uciși |
| 8. Rezultatul | **acest tabel** | Intrare în `docs/PROGRESS.md` și linii în `docs/FINISAJE.md` |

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
