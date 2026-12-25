# Probele pachetului (Faza 21, 2026-12-24)

Făcute pe calculatorul de dezvoltare, cu un «server» Ubuntu 24.04 într-un container (2 nuclee, 2,8 GB de RAM, Docker
propriu), care a primit **doar folderul `server/`** din pachet, prin `ssh`/`scp`, ca în instrucțiuni.

## Ce s-a dovedit

| Probă | Rezultat |
| --- | --- |
| `prepare-server.sh` de două ori la rând | a doua oară nu strică nimic; SSH rămâne deschis; conectarea ca `magazin` cu cheia merge |
| instalare de la zero din pachet | 87–90 s; toate serviciile «healthy»; fără cod sursă și fără construire pe server |
| asistentul `/install` | toate cerințele «În regulă»; după final, `/install` dă 404 |
| drepturile utilizatorului `ecom_app` | nu poate modifica, șterge sau goli `audit_log`, nu poate goli versiunile legale, nu poate schimba schema |
| porturi publicate | doar 80 și 443 (Caddy); Postgres și Redis doar în rețeaua Docker |
| actualizare 0.1.0 → 0.1.1 (imagini construite real) | 30 s; produsele, fișierele (aceeași sumă) și jurnalul păstrate |
| actualizare stricată intenționat (0.1.2: o migrare reușește, a doua eșuează) | revenire automată în 27 s: tabelul adăugat dispare, datele modificate revin, fișierele identice |
| `descarca-copia` și `restaureaza-copia` | copie verificată, cheia în alt folder; confirmare greșită = nicio schimbare |
| ștergerea completă, instalare nouă, restaurare | produsele, poza, contul, fișierele și `APP_KEY` identice; folderul temporar cu cheia nu rămâne pe server |
| copia zilnică pornită de `cron` | arhivă, sumă și cheie, cu permisiuni `600` |

## Încărcare și memorie, cu 1.000 de produse

- Import de 1.000 de produse din CSV: verificarea sub 1 s, aplicarea de către worker în 14 s.
- Memorie proprie a serviciilor după probe: aplicația 434 MB, worker 166 MB, Postgres 68 MB, Caddy 25 MB, Redis 4 MB.
  Tot «serverul»: 1,3–1,7 GB, vârf 2,1 GB cu tot cu cache-ul de fișiere. Nicio oprire din lipsă de memorie.
- Timpi de încărcare în browser (ms; prima / mediana din 5–7):

| Pagină | Prima | Mediana |
| --- | --- | --- |
| acasă | 252 | 48 |
| categorie (100 de produse) | 420 | 148 |
| produs | 178 | 48 |
| căutare | 172–190 | 83–89 |
| coș / checkout | 166 / 205 | 99 / 123 |
| admin: panou / produse / comenzi | 283 / 275 / 201 | 211 / 188 / 144 |

- 20 de cereri simultane (terminate toate în): acasă 150 ms, produs 130 ms, categorie 0,9 s, căutare 1,6 s.

## Ce NU se poate dovedi pe calculator (se vede la instalarea pe VPS)

- **viteza reală**: nucleele calculatorului sunt mai rapide decât niște vCPU de VPS, iar rețeaua era locală;
- certificatul Let's Encrypt, domeniul și DNS-ul reale (în probă: certificat intern, `--local-certs`);
- `systemd`: pornirea Docker după repornirea serverului (în probă Docker a fost pornit de mână; serviciile au repornit
  singure după el), crearea swap-ului (sărită cu `--no-swap`), firewall-ul pe un nucleu real;
- ecranele Cloudflare, Brevo și ale furnizorului de VPS; emailul real;
- dublu-clicul din Explorer (scripturile au fost pornite din linia de comandă) și parola cheii SSH;
- o bază mare de comenzi și multe fișiere (copia din probă are 0,6 MB).

## Avertismentul pentru copia zilnică (mini-faza `alerta-copie`, 2026-12-25)

Pachet construit din ramură și instalat din folderul `server/` ca proiect separat, cu limite de memorie, porturi doar pe
`127.0.0.1` și un server de email de probă. `cron` a fost înlocuit cu un `crontab` de probă: s-a rulat exact comanda din
linia scrisă de `schedule-backups.sh` (pornirea de către `cron` e dovedită mai sus).

| Probă | Rezultat |
| --- | --- |
| instalare nouă | cardul «Programată», nicio alarmă, niciun email |
| copie programată reușită | «La zi», cu ora României |
| copie stricată intenționat (`--out /proc/proba`) | «Eșuată» imediat; o notificare și un singur email, și după o a doua rulare a verificării; copia bună rămasă |
| copie reușită după eșec | «La zi», notificarea ștearsă, fără alt email |
| momente mutate cu 30 de ore în urmă (doar în baza de probă) | «Întârziată», email nou |
| `schedule-backups.sh --remove` | «Oprită», fără email, notificarea ștearsă |
| restaurare din copia făcută de probă | avertismentul închis, fără email |
| chei și parole din `.env` căutate în email, jurnale și `jurnal.log` | niciuna |

Proba a arătat că după restaurare sau reprogramare cardul spunea «La zi» și cu o reușită veche; acum spune «Programată»
(reparat după probă, dovedit prin teste, nu pe o imagine nouă). Prima construire a pachetului a căzut în compilare
(legătura cu Docker închisă; cauza probabilă, memoria mașinii virtuale de 4 GB); a doua, cu aceleași setări, a reușit.

## Instalarea pentru un începător (mini-faza `ghid-instalare`, 2026-12-25)

«Server» Ubuntu 24.04 într-un container (3 GB, Docker propriu), primit **doar cu parolă** pentru root, și un al doilea
container pe post de calculator; comenzile din instrucțiuni. Fișierele serverului luate din ramură, imaginile din pachetul
existent.

| Probă | Rezultat |
| --- | --- |
| `prepare-server.sh` fără cheie la root | a cerut cheia publică înainte de orice; `magazin` intră cu ea; firewall 22, 80, 443 |
| instalare oprită la mijloc (întrerupere după 45 s) și reluată | terminată; `APP_KEY` aceeași |
| «www» (cu certificate interne) | https: 301 la domeniu, cu calea și parametrii; http: 308 |
| rulare a treia, după instalare | nu reîncarcă versiunea; `APP_KEY` aceeași |

### După îmbinare: instalare curată din folderul final

Pachet reconstruit din `main` (`fb27de61`), montat doar pentru citire pe containerul «calculator»; «server» nou, gol,
primit doar cu parolă. Comenzile din instrucțiunile din folder, tastate în sesiuni interactive.

| Capitol | Rezultat |
| --- | --- |
| 2, 4, 5 | cheie creată, conectare, `apt update && apt upgrade -y` fără erori |
| 6 | a cerut cheia publică; «Server pregătit»; `magazin` intră cu cheia, cu fereastra de root deschisă |
| 7, 8 | ambele nume se rezolvă; pachet copiat; `sha256sum -c` fără nicio linie greșită |
| 9 | «Gata», cu `/admin` și «www»; codul de instalare; comanda pentru APP_KEY o afișează (valoarea nu a fost păstrată) |
| 10 | asistentul fără cerințe roșii; butonul final duce în `/admin`; cardul: «Programată»; `www` ajunge la domeniu și în browser |
| «www» | https: 301 cu calea și parametrii; http: 308 |
| 13 | `schedule-backups.sh --time`, apoi copia pornită de `cron` (nu de probă), arhivă și jurnal corecte; cardul: «La zi» |
| 16 | cele 5 servicii «healthy» |

Abateri față de instrucțiuni, toate din lipsa unui server real: `--local-certs` (fără DNS public); calculatorul e Linux, nu
PowerShell (`cat` în loc de `Get-Content | Set-Clipboard`, căi cu `/`); fără `systemd` (Docker și `cron` pornite manual,
repornirea containerului în loc de `reboot`); asistentul completat de un script de browser printr-un redirecționator pe
`127.0.0.1`. Neparcurse: capitolele 3, 11, 12, 14, 15.
