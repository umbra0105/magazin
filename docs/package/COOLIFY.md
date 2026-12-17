# Pachetul în spatele unui panou de tip Coolify (profilul fără Caddy)

**Variantă opțională, nu calea principală** (hotărât la 2026-12-16: nu ne bazăm pe Coolify). Calea standard e `INSTALARE.md`: `install.sh` cu Caddy.
La această variantă pune și `INSTALL_CODE` (din `panou.env`) în variabilele panoului, pentru serviciul `app`, ca asistentul `/install` să se deschidă.

Un panou (Coolify) are propriul proxy și propriul SSL. Pachetul rulează și așa: fără profilul `caddy`, serviciile `caddy` și `caddy-init` nu pornesc,
iar aplicația nu publică niciun port pe gazdă (doar `expose: 3000`); proxy-ul panoului o preia pe rețeaua Docker.

**Nedovedit încă:** instalarea pe un Coolify real. Local s-a dovedit rolul panoului cu un Caddy de probă (`docker/probe-panel.Caddyfile`), care termină TLS-ul
în amonte și trimite `X-Forwarded-Proto: https` și adresa clientului: stiva a pornit, limitele de autentificare s-au ținut pe adresa clientului dată de proxy
(nu pe una falsificată în `X-Forwarded-For`), mentenanța a dat 503 și antetul HSTS a ajuns la client.

## Variabile de mediu (în panou, nu în fișier)

Se pun în ecranul de variabile al aplicației. Poți obține valori generate (cu `APP_KEY` și parolele) pe orice calculator, fără Docker:

```bash
./scripts/install.sh --write-env-only --no-caddy --domain magazin.exemplu.ro --env-file panou.env
```

| Variabilă | Valoare |
| --- | --- |
| `APP_URL` | URL-ul public real, `https://…`, fără slash final (altfel `INVALID_ORIGIN`) |
| `APP_KEY` | cheia generată; păstreaz-o SEPARAT (vezi `INSTALARE.md`) |
| `POSTGRES_PASSWORD`, `REDIS_PASSWORD` | cele generate (doar litere și cifre) |
| `COMPOSE_PROFILES` | **gol** (fără Caddy) |
| `SENTRY_DSN` | opțional |

`SITE_ADDRESS` și `CADDY_GLOBAL_OPTIONS` nu se folosesc fără Caddy.

## Pași în panou

1. Sursa: depozitul pachetului; **Docker Compose**, fișierul `docker/docker-compose.prod.yml`. Contextul de build din fișier e `..` (rădăcina depozitului), relativ la fișierul Compose: dacă panoul rezolvă căile față de alt director («Base Directory»), setează-l astfel încât `docker/docker-compose.prod.yml` să fie găsit din rădăcina depozitului (nedovedit pe Coolify).
2. Domeniul magazinului se leagă în panou de serviciul `app`, portul **3000**; panoul ține certificatul.
3. Volumele `postgres_data`, `redis_data` și `storage_data` sunt persistente (fișierele încărcate stau în `storage_data`: nu le șterge la redeploy).
4. `migrate` rulează o dată și iese cu 0; dacă panoul îl privește ca pe un serviciu căzut, exclude-l din verificările de sănătate. `app` și `worker` așteaptă terminarea lui (`service_completed_successfully`).
5. **`auth.trustedProxyHops = 1`**: fără el, limitele de autentificare și înregistrare nu văd adresa clientului. Instalarea cu `install.sh` îl setează; într-un panou îl setezi tu, o singură dată, în «Setări» → «Securitate» → «Proxy-uri de încredere» = 1 (după crearea contului Owner). Verifică: sus pe acel ecran nu apare avertismentul «Aplicația nu vede adresa vizitatorilor».
6. Un singur strat de proxy între client și aplicație (cel al panoului). Dacă mai pui unul în față (de exemplu Cloudflare), valoarea devine 2 și proxy-urile trebuie să adauge adresa în `X-Forwarded-For`.
7. Contul Owner: în asistentul `https://<domeniu>/install` (cere `INSTALL_CODE`; vezi `INSTALARE.md` §5) sau, fără asistent, în terminalul serverului,
   ```bash
   docker compose -p <proiect> -f docker/docker-compose.prod.yml run --rm migrate node --import tsx /app/packages/core/scripts/admin-create.ts
   ```
   (cere emailul, numele și parola; parola nu se dă în comandă).

## Memorie la build

Panoul construiește imaginile pe același server: vezi `BUILD-MEMORIE.md`. Pe 4 GB de RAM, adaugă swap sau construiește în altă parte.

## Extensii și actualizări într-un panou (Faza 19)

Fișierul Compose montează `../extensions` (folderul de lângă `docker/`) în aplicație și în worker, doar-citire. Dacă panoul clonează depozitul, creează folderul `extensions/` în rădăcina lui înainte
de primul deploy (altfel Docker îl creează ca root). `scripts/update.sh` presupune că stiva se pornește cu `docker compose` pe aceleași imagini (`ecom-app:current`, `ecom-worker:current`) și nu se
potrivește cu un panou care construiește singur imaginile: într-un panou, actualizezi prin redeploy, iar «Sistem» → «Actualizări» arată doar versiunea. Vezi `ACTUALIZARE.md` și `docs/EXTENSII.md`.
