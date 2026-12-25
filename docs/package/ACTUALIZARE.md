# Actualizarea la o versiune nouă (Faza 19)

Actualizarea se face **de pe server**, cu `scripts/update.sh`, dintr-o **arhivă de imagini** pregătită dinainte. Magazinul nu verifică
niciodată online dacă există o versiune nouă și nu sună nicăieri «acasă»; un registru privat de imagini vine în Faza 21.

**Ce nu e dovedit încă:** actualizarea pe un VPS real și cu imagini transferate între două mașini (Faza 21); cu imagini reale (două versiuni)
se verifică pe stiva de probă, la verificarea Fazei 19 (`docs/VERIFICARI.md`, «Faza 19»). Scriptul e probat cu un `docker` simulat (succes, fiecare
eșec, fiecare întrerupere, mutanți).

## Versiuni

Versiune semantică `major.minor.patch` (în `packages/config/src/version.ts`, în `/api/health`, în «Sistem» → «Actualizări»). Baza de date
ține și ea versiunea (`system.appVersion`), aliniată cu codul la fiecare pornire a stivei. Regulile `update.sh`:

- aceeași versiune sau una **mai veche** (retrogradare): **refuzat**, nimic modificat (migrările nu se pot da înapoi);
- salt de versiune **majoră** (prima cifră): refuzat fără `--allow-major`; citește mai întâi `CHANGELOG.md` din arhivă;
- migrările din versiunile minore și patch nu șterg date.

## 1. Pregătirea arhivei (pe mașina de build, nu pe server)

Construiești imaginile pe calculatorul tău (recomandat: Docker Desktop cu 6 GB, `BUILD-MEMORIE.md`) și le împachetezi:

```bash
docker compose -p ecom -f docker/docker-compose.prod.yml --env-file docker/.env build app worker
./scripts/release-pack.sh --notes "Ce aduce versiunea, într-o frază"
# => releases/ecom-release-<versiune>.tar.gz și .sha256
```

`release-pack.sh` NU construiește nimic; verifică că versiunea din cod, din imagini și din `CHANGELOG.md` coincid. Arhiva conține
`release.json`, `images.tar` (`docker save`), `SHA256SUMS` și `CHANGELOG.md`. Copiaz-o pe server împreună cu fișierul `.sha256`:

```bash
scp releases/ecom-release-0.2.0.tar.gz* deploy@server:magazin/
```

Cu folderul de instalare (`build-package.mjs`), arhiva e deja în `server/images/`, iar scripturile și fișierele Compose din
același folder se copiază peste cele de pe server **înainte** de actualizare (pașii exacți: capitolul «Actualizarea
magazinului» din instrucțiunile generate). `.env`, copiile și datele nu se ating. Fișierele Compose și imaginile trebuie să
vină din același pachet.

## 2. Verifică înainte (nu modifică nimic)

```bash
./scripts/update.sh --archive ecom-release-0.2.0.tar.gz --dry-run
```

Verifică: arhiva (suma de control, conținutul, `release.json`), versiunea curentă vs. cea din arhivă, spațiul pe disc (de trei ori mărimea
arhivei plus 1 GB), că aplicația rulează și răspunde «ok». Arată ce ar face și iese fără să atingă stiva.

Opțional: `./scripts/update.sh --archive ... --check` înregistrează versiunea ca «disponibilă» în ecranul «Actualizări» (din fișierul
local, fără rețea).

## 3. Actualizarea

```bash
./scripts/update.sh --archive ecom-release-0.2.0.tar.gz
```

Ce vezi, în ordine: arhivă validă → versiunile → **oprește aplicația și worker-ul** (magazinul nu răspunde până la sfârșit; între copie și
verificare nu mai intră comenzi, deci o revenire nu pierde nicio comandă) → copia de siguranță (baza și fișierele; `APP_KEY` într-un fișier
separat) → imaginile vechi marcate `rollback` → imaginile noi încărcate → migrările → pornirea → verificarea de sănătate (`/api/health` cu
versiunea nouă și «ok», cel mult 300 de secunde) → «✅ Actualizare reușită» și jurnalul de modificări al versiunii.

Un jurnal complet se scrie în `backups/update-<data>.log`. **`.env` și `storage` nu se modifică în nicio fază.**

### Dacă ceva nu merge: revenirea automată

La orice eșec sau întrerupere (Ctrl+C, sesiune SSH căzută) după ce a început să schimbe ceva, scriptul revine singur:

| Unde s-a oprit | Ce face |
| --- | --- |
| copia de siguranță a eșuat | nicio modificare; repornește versiunea veche |
| încărcarea imaginilor a eșuat | revine la imaginile vechi; baza nu s-a atins |
| migrarea, pornirea sau sănătatea au eșuat | revine la imaginile vechi **și restaurează copia** (baza și fișierele; fără să atingă `.env`) |

Apoi verifică din nou sănătatea versiunii vechi și scrie în istoric «revenit». Ieșire `1` = actualizarea nu s-a făcut, versiunea veche rulează, nicio dată
pierdută. Ieșire `3` = revenirea automată a eșuat.

### Dacă revenirea automată eșuează (ieșire 3)

NU șterge nimic. Copia de siguranță e pe disc (calea e în ultimele rânduri și în jurnal), imaginile vechi sunt marcate `rollback`.

```bash
# 1. vezi starea
docker compose -p ecom -f docker/docker-compose.prod.yml --env-file docker/.env ps
# 2. pune la loc imaginile vechi
docker tag ecom-app:rollback ecom-app:current && docker tag ecom-worker:rollback ecom-worker:current
# 3. restaurează copia (baza și fișierele), fără să atingi .env
./scripts/restore.sh --archive backups/ecom-backup-<data>.tar.gz --keep-env --yes
```

Dacă nici așa nu merge, păstrează arhiva și cheia `app-key-<data>.txt` și cere ajutor: cu ele, magazinul se reface pe orice server.

## După actualizare

«Sistem» → «Actualizări»: versiunea nouă, jurnalul de modificări, istoricul (reușită/revenit/eșuată) și **integritatea fișierelor**: compară
fișierele de cod din imagine cu sumele de la construire. E **doar avertisment**: dacă arată fișiere modificate, înseamnă că cineva a umblat în cod
în loc să folosească setările, tema sau blocurile CMS; nu oprește niciodată magazinul. În dezvoltare nu există manifest (se generează la construirea imaginii).

Imaginile vechi rămân pe disc marcate `rollback` până la următoarea actualizare; le poți șterge cu `docker rmi` când ești sigur.

## Ce NU face `update.sh`

Nu construiește imagini, nu trage nimic din rețea, nu schimbă `.env` sau `storage`, nu șterge copii de siguranță. Conducta de imagini, registrul privat, probele pe un VPS real și jobul de CI «actualizare de la fiecare versiune minoră» sunt în fazele următoare.
