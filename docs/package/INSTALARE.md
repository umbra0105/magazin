# Instalarea pachetului de producție pe un VPS curat

Pachetul pornește un magazin pe un server Linux cu Docker: aplicația, worker-ul, Postgres, Redis și Caddy (SSL automat). O instalare = un magazin.
Acest ghid acoperă pregătirea serverului, `scripts/install.sh` și asistentul din browser `/install`. **Calea standard e `install.sh` cu Caddy** (hotărât la 2026-12-16: fără dependență de Coolify); fișierele stau pe discul serverului (`STORAGE_DRIVER=local`). Varianta în spatele unui panou e opțională (`COOLIFY.md`); pentru copii de siguranță,
`BACKUP-RESTORE.md`; pentru memoria necesară build-ului, `BUILD-MEMORIE.md`.

**Ce nu e dovedit încă** (se dovedește la prima instalare reală, Faza 21–22): certificatul Let's Encrypt real (în probă: certificat intern),
instalarea pe un VPS real și pe Coolify real, build-ul pe un VPS mic, copia de siguranță în afara serverului.

## 1. Pregătirea serverului

1. Un VPS cu Ubuntu 24.04, minim 2 vCPU, 4 GB RAM și 40 GB disc. Serverul doar RULEAZĂ magazinul: imaginile se construiesc pe calculatorul tău (§4). Pe un Ubuntu gol, pașii 2–4 de mai jos îi face `prepare-server.sh` din pachet (`bash prepare-server.sh`, ca root; dacă root nu are o cheie SSH — server primit cu parolă — cere cheia publică înainte de orice modificare, iar `--ask-key` o cere și când root are una); restul listei e pentru cine pregătește serverul de mână.
2. Un utilizator fără drepturi de root, cu `sudo`, și autentificare SSH doar cu chei:
   ```bash
   adduser deploy && usermod -aG sudo deploy
   # pune cheia ta publică în /home/deploy/.ssh/authorized_keys, apoi în /etc/ssh/sshd_config:
   #   PasswordAuthentication no
   #   PermitRootLogin no
   systemctl reload ssh
   ```
3. Firewall: doar SSH, HTTP și HTTPS (portul 443 și pe UDP, pentru HTTP/3).
   ```bash
   ufw default deny incoming && ufw default allow outgoing
   ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 443/udp
   ufw enable
   ```
   Postgres și Redis nu publică niciun port pe gazdă; nu le deschide.
4. Docker Engine cu pluginul Compose v2 (https://docs.docker.com/engine/install/), apoi `usermod -aG docker deploy`. Rotația jurnalelor, ca discul să nu se umple:
   ```json
   { "log-driver": "json-file", "log-opts": { "max-size": "10m", "max-file": "5" } }
   ```
   în `/etc/docker/daemon.json`, apoi `systemctl restart docker`.
5. `openssl` și `curl` instalate (`git` nu e necesar: pe server nu ajunge codul sursă). Pentru copiile în Google Drive
   (opționale), și `rclone` (`prepare-server.sh` îl instalează).

## 2. Domeniul

Înregistrarea DNS de tip A (și AAAA, dacă ai IPv6) a domeniului magazinului trebuie să arate spre IP-ul serverului ÎNAINTE de instalare:
Caddy cere certificatul la prima pornire și are nevoie de porturile 80 și 443 deschise către internet. Folosește domeniul exact așa cum îl vor scrie clienții.

La domeniul principal (`exemplu.ro`, `exemplu.com.ro`) adaugă și «www» (CNAME `www` → domeniu sau A): Caddy îl redirecționează permanent
la domeniu, cu cale și parametri, cu certificat propriu. La un subdomeniu (`magazin.exemplu.ro`) nu se cere nimic pentru `www.`; se poate
porni cu `--www`, iar `--no-www` oprește redirecționarea. Un domeniu dat cu «www.» e refuzat (fără `--no-www`).

## 3. Restricția de ieșire (egress)

Aplicația nu are voie să ajungă oriunde: după verificările din cod (listă de domenii pentru importul de imagini, adrese publice, redirecturi revalidate),
serverul are nevoie de un firewall de ieșire care să permită DOAR traficul de mai jos. Fără el, o eroare viitoare de cod ar putea deschide servicii interne.

**La pregătirea și instalarea serverului:** depozitele Ubuntu (`archive.ubuntu.com`, `security.ubuntu.com`),
`download.docker.com` (Docker), `registry-1.docker.io` și `production.cloudflare.docker.com` (imaginile Postgres, Redis și Caddy).
Imaginile aplicației vin din pachet. Calculatorul care construiește pachetul are nevoie și de `registry.npmjs.org`,
`deb.debian.org`, `security.debian.org`, `fonts.googleapis.com` și `fonts.gstatic.com`.

**La rulare:**
- DNS (UDP/TCP 53) către resolverul serverului;
- **domeniul magazinului însuși**, pe 443: aplicația și worker-ul își apelează propriul `APP_URL` (invalidarea cache-ului vitrinei, linkurile semnate), deci ieșirea spre propriul IP public trebuie să meargă (fără ocolire NAT blocată);
- Let's Encrypt: `acme-v02.api.letsencrypt.org` și `acme-staging-v02.api.letsencrypt.org`, pe 443 (Caddy);
- plăți: `secure.mobilpay.ro` și `secure.sandbox.netopia-payments.com` (Netopia), `secure.euplatesc.ro` și `manager.euplatesc.ro` (EuPlătesc), doar ale furnizorului folosit;
- curieri: `ws.woot.ro` (agregatorul wootPRO), doar dacă e folosit;
- facturare și stoc: `www.oblio.eu` (Oblio);
- verificarea CUI: `webservicesp.anaf.ro` (ANAF);
- email: serverul SMTP ales în «Setări» → «Email», pe portul lui (587 sau 465);
- opțional: DSN-ul Sentry (gazda din DSN), `video.bunnycdn.com` și `iframe.mediadelivery.net` (video), gazdele puse în «Setări» pentru importul de imagini din adrese.

Lista se verifică la prima instalare reală (adrese ale furnizorilor se pot schimba).

## 4. Instalarea

**Din folderul pachetului (calea normală, fără cod sursă pe server).** Pe calculatorul de construire:

```bash
node scripts/package/build-package.mjs --name website-magazin
```

Rezultatul (`local-data/pachet/website-magazin`) conține `instructiuni-magazin.txt` (pașii pentru un începător pe Windows,
generați din `instructiuni.sablon.txt`), `pc/` (scripturile de dublu-clic pentru copie și restaurare) și `server/` (ce se
încarcă pe server: imaginile exportate, Compose, Caddyfile, scripturile, `.env` de exemplu, jurnalul de modificări și
notificările de licență). Construirea oprește totul dacă în imagini sau în folder ajung surse, teste, `.env`, scripturi de
dezvoltare sau date de probă. Pe server se copiază `server/`, apoi:

```bash
sha256sum -c SUME.sha256
bash scripts/install.sh --domain magazin.exemplu.ro --email admin@exemplu.ro
```

Pregătirea unui Ubuntu 24.04 gol (Docker, firewall 80/443/SSH, swap de 2 GB, utilizator): `bash prepare-server.sh`, ca root.
Serverul nu construiește nimic; imaginile de bază de date, Redis și Caddy se descarcă de pe Docker Hub, fixate pe sumă (digest).

Scriptul:
- verifică Docker, Compose și `openssl`;
- **validează domeniul** (litere mici, fără `https://`, fără `/`; `APP_URL` rezultat e `https://<domeniu>`, URL-ul public real: altfel autentificarea dă `INVALID_ORIGIN`);
- **generează local** `APP_KEY`, parolele Postgres și Redis (nu se afișează, nu pleacă nicăieri) și `INSTALL_CODE` și le scrie în `docker/.env`, cu permisiuni `600`, printr-un fișier temporar redenumit;
- încarcă imaginile din `images/` (într-o clonă a depozitului, fără arhivă, le construiește una câte una), pornește stiva, rulează migrările, creează utilizatorul de bază de date al aplicației (fără drept de modificare a jurnalului de audit) și seed-ul de bază;
- **se poate rula din nou** după o oprire la mijloc: parolele și `APP_KEY` din `.env` rămân (se actualizează doar adresele); lipsurile se completează numai cât timp nu există volumul bazei de date; dacă baza există și `.env` lipsește sau e stricat, se oprește și trimite la capitolul «Instalarea nu se poate relua» din instrucțiuni. `docker/.env.instalat` marchează o instalare terminată: la o nouă rulare nu se schimbă versiunea, `auth.trustedProxyHops` sau programarea copiei;
- programează copia zilnică (`scripts/schedule-backups.sh`, ultimele 3 în `backups/zilnice`; se sare cu `--no-schedule`);
- setează `auth.trustedProxyHops = 1` (în ambele profiluri: adresa clientului se citește din antetul pus de proxy);
- la sfârșit, după «Gata», **afișează o singură dată codul de instalare** (`INSTALL_CODE`): îl introduci în pasul 1 al asistentului. Îl găsești și în `docker/.env`. Contul Owner NU se mai cere în terminal: îl creezi în asistent (cu `--with-owner` îl poți crea în terminal, dar atunci asistentul nu se mai deschide).

Opțiuni utile: `--www` / `--no-www` (vezi §2), `--no-caddy` (panou cu proxy propriu), `--skip-build` (imaginile sunt deja în Docker), `--images FIȘIER` (altă arhivă de imagini), `--with-owner` (contul în terminal), `--write-env-only` (doar scrie `.env`, pentru un panou), `--check-only` (doar validează domeniul).

### ⚠️ APP_KEY

`APP_KEY` cripteaza credențialele din bază (plăți, curieri, facturare, SMTP). **Dacă o pierzi, acele credențiale devin ilizibile**, chiar dacă ai arhiva bazei.
Copiaz-o acum din `docker/.env` într-un manager de parole, SEPARAT de copiile de siguranță. `backup.sh` o scrie într-un fișier separat de arhivă.

## 5. Asistentul `/install`

Deschide `https://<domeniu>/install` imediat după `install.sh`. Cât nu există niciun cont de administrare, asistentul e deschis, dar **cere codul de instalare**; în producție nu se deschide deloc fără `INSTALL_CODE` (cel puțin 24 de caractere). Fiecare pas se salvează la trimitere; dacă închizi fereastra, reintri cu codul și continui de unde ai rămas.

1. **Cod de instalare.**
2. **Cerințe** (doar stare): Node, baza de date și extensiile `pg_trgm` și `unaccent`, migrațiile aplicate, Redis, stocarea, `APP_KEY`, `APP_URL`, proxy-urile de încredere. Ce e cu roșu oprește.
3. **Magazin:** denumire, fus orar, cota de TVA, țările în care vinzi.
4. **Firmă:** datele care apar în subsol, pe facturi, în emailuri și în paginile legale.
5. **Aspect:** temă, culoare de accent, siglă și iconiță (cel mult 5 MB fiecare).
6. **Email (opțional):** serverul SMTP și un email de test.
7. **Conținut:** ciornele paginilor legale (rămân nepublicate; consultă un avocat), meniurile implicite și, dacă bifezi, date demo (se șterg din «Setări» → «Date demo»).
8. **Administrator:** contul Owner. După el instalarea se închide definitiv: `/install` dă 404.

**Ce NU face asistentul:** nu cere și nu arată parole de bază de date, nu rulează migrații (le rulează serviciul `migrate` al pachetului), nu configurează plăți, curieri sau facturarea Oblio (se fac după, în administrare), nu afișează `APP_KEY`.

După finalizare poți șterge linia `INSTALL_CODE` din `docker/.env`.

## 6. După instalare

- `https://<domeniu>/admin`: intri cu Owner-ul creat (autentificarea pornită de la `/autentificare` singură duce în contul de client).
- `docker compose -f docker/docker-compose.prod.yml ps`: `app`, `worker`, `postgres`, `redis` și `caddy` trebuie să fie «healthy»; `migrate` arată «Exited (0)» (rulează o dată la fiecare pornire).
- «Setări» → «Securitate» arată `Proxy-uri de încredere = 1`, fără avertisment.
- **Tarifele de livrare, înainte de primele comenzi:** «Setări» → «Zone de livrare», pentru toate județele. O instalare reală nu arată niciodată oferte de demonstrație: fără curier activ și fără tarif pentru județul clientului, finalizarea spune «Livrarea nu e disponibilă momentan, contactează-ne» și comanda cu livrare este refuzată (ridicarea personală, dacă e pornită, și comenzile doar digitale merg). «Acasă» avertizează cât timp lipsesc tarife.
- Fișierele încărcate (imagini, documente) stau pe volumul `storage_data`, nu într-un bucket; trec și prin `backup.sh`.

### Autentificarea în doi pași: dacă ai pierdut telefonul

În administrare, meniul din dreapta sus → «Securitatea contului» → o activezi cu o aplicație de autentificare; păstrează codurile de rezervă în alt loc decât telefonul. Dacă pierzi telefonul:

1. la autentificare alegi «Folosește un cod de rezervă»;
2. fără coduri de rezervă, un Owner (sau, pentru conturi care nu sunt Owner, cine administrează utilizatorii) o resetează din «Setări» → «Utilizatori»;
3. ultimul Owner blocat rulează pe server, din folderul instalării:

```bash
docker compose -f docker/docker-compose.prod.yml --env-file docker/.env run --rm migrate node /app/dist/cli/admin-reset-2fa.mjs adresa@exemplu.ro
```

Comanda scoate 2FA de pe cont, închide sesiunile lui și lasă un rând în jurnal; parola rămâne aceeași. Aceeași comandă se folosește dacă `APP_KEY` s-a schimbat sau ai restaurat o copie fără cheia ei: secretele 2FA nu mai pot fi citite («datele nu se pot citi») și trebuie resetate.

## 7. Ce NU face acest pachet

Instalarea cronometrată pe un VPS real (încă neprobată), un registru privat de imagini și monitorizarea de uptime. Copia în afara
serverului e opțională (Google Drive, `scripts/drive.sh conecteaza`) sau de mână, de pe PC (`pc/descarca-copia.cmd`).

## Cloudflare

Vezi `CLOUDFLARE.md`.

## 8. Actualizări (Faza 19)

- Actualizarea la o versiune nouă, cu copie de siguranță și revenire automată: `ACTUALIZARE.md` (`scripts/update.sh`, dintr-o arhivă de imagini).
- Imaginile au etichete stabile (`ecom-app:current`, `ecom-worker:current`); `update.sh` păstrează versiunea veche ca `rollback`.
