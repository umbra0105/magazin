# Copii de siguranță și restaurare

## Copia zilnică (pornită de instalare)

`install.sh` programează în crontab `scripts/backup-daily.sh`, la 03:17 după ceasul serverului. Copiile stau în
`backups/zilnice` (cheile în `backups/zilnice/chei`), se păstrează ultimele 3, iar cele vechi se șterg numai după ce
copia nouă a reușit. Jurnalul: `backups/zilnice/jurnal.log`. Altă oră: `bash scripts/schedule-backups.sh --time 02:40`;
oprire: `bash scripts/schedule-backups.sh --remove`.

### Avertismentul

Linia din crontab rulează `backup-daily.sh --scheduled`, care anunță aplicația (prin comanda internă din containerul
`migrate`, fără nicio cale deschisă din internet) dacă a reușit sau a eșuat; `schedule-backups.sh`, `restore.sh` și
`update.sh` anunță programarea, restaurarea și sfârșitul actualizării. Aplicația avertizează în administrare și pe email
când ultima copie programată a eșuat sau când nu există una reușită de peste 26 de ore: un email la apariție, apoi cel
mult unul pe zi. Avertismentul dispare la următoarea copie programată reușită. Copiile cerute de pe calculator și cele
de dinaintea unei actualizări sau restaurări nu contează. Un server căzut cu totul nu poate trimite nimic: pentru asta e
nevoie de o monitorizare din afară a adresei `/api/health`.

## Google Drive (opțional): `scripts/drive.sh`

Fără configurare, magazinul merge ca înainte. `drive.sh conecteaza` autorizează un cont Google (cu `rclone`, dreptul
restrâns `drive.file`, client OAuth propriu) și de atunci copia programată pleacă și în Drive, după cea de pe server.
Restul comenzilor: `trimite`, `stare`, `restaureaza`, `preia`, `deconecteaza` (`--help` le descrie).

- **Criptare:** «crypt» din rclone, cu parole derivate din `APP_KEY` (definite doar prin variabile de mediu). `APP_KEY`
  nu pleacă; cine o pierde nu mai poate citi copiile.
- **Ce e în folder:** `db/ecom-db-<data>.dump`, `liste/<data>.lista` (scrisă ultima: fără ea copia nu există),
  `fisiere/<2>/<sha256>` (fiecare conținut o dată), `server.txt` (serverul care are voie să scrie și să șteargă).
- **Păstrare:** ultimele 30 de copii; un fișier se șterge abia când nu îl mai cere nicio listă păstrată, și numai după
  ce toate listele au fost citite. Ștergerile sunt definitive (`--drive-use-trash=false`).
- **Gărzi:** un folder criptat cu altă cheie sau trimis de alt server nu e atins.
- **Restaurare pe server nou:** `drive.sh restaureaza` aduce baza și fișierele aceleiași date, verifică fiecare sumă,
  reface arhiva standard în `backups/din-drive/` și o dă lui `restore.sh`.
- **Avertisment:** eșec, nicio copie de peste 36 de ore sau sub 10% spațiu liber, pe «Panou» și pe email.
- Autorizarea stă în `docker/.env.drive`, setările în `docker/.env.drive-setari` (lângă `.env`; nu intră în copii).

Neprobat cu un cont Google real: autorizarea, ecranele consolei Google, limitele și vitezele Drive.

## De pe calculatorul tău (Windows)

Folderul `pc/` din pachet are două scripturi de dublu-clic (folosesc `ssh` cu cheia ta; nu țin parole):

- `descarca-copia.cmd`: face o copie nouă pe server și o aduce pe calculator, cu suma de control verificată. Arhiva
  merge într-un folder de copii, iar `APP_KEY` în ALT folder, cu avertisment să o ții și în altă parte.
- `restaureaza-copia.cmd`: alegi o copie de pe calculator, scrii confirmarea cerută, se face întâi o copie a stării
  curente și abia apoi se restaurează. Cheia încărcată temporar pe server se șterge la sfârșit.

O copie care stă doar pe server nu te ajută dacă serverul se pierde: pornește Google Drive sau descarc-o periodic.

## Copia: `scripts/backup.sh`

```bash
./scripts/backup.sh --out /var/backups/magazin --key-out /root/chei-magazin
```

Baza de date trebuie să ruleze (aplicația poate fi pornită sau oprită: la o actualizare, `update.sh` o oprește înainte de copie). Scriptul face într-o singură arhivă `ecom-backup-<data>.tar.gz`:
- `db.dump`: baza de date (`pg_dump -Fc`), verificată cu `pg_restore --list`;
- `storage.tar`: **volumul de fișiere** (imagini, documente), nu doar baza;
- `MANIFEST.txt`: sumele de control ale celor două.

Apoi verifică arhiva (conține exact cele trei fișiere) și scrie `ecom-backup-<data>.tar.gz.sha256`. La final tipărește și linia `ARHIVA=<cale>`, pe care o citește `update.sh`.

### ⚠️ APP_KEY, păstrat separat

`APP_KEY` NU intră în arhivă: se scrie într-un fișier propriu, `app-key-<data>.txt` (permisiuni `600`), în `--key-out`.
**Fără această cheie, credențialele criptate din bază (plăți, curieri, facturare, SMTP) devin ilizibile, chiar dacă arhiva e întreagă.**
Păstrează cheia într-un loc DIFERIT de cel al arhivei (manager de parole, alt server): cine are arhiva și cheia are credențialele.
O copie făcută doar pe același server nu te ajută dacă serverul se pierde: copiaz-o în afara lui.

Redis (sesiuni, cozi, limite) nu intră în copie; se reface singur, iar utilizatorii se autentifică din nou după o restaurare.

## Restaurarea: `scripts/restore.sh`

Pe o instalare NOUĂ, făcută cu `install.sh` (alte secrete, bază goală):

```bash
./scripts/restore.sh --archive /var/backups/magazin/ecom-backup-20261215-091702.tar.gz \
                     --app-key-file /root/chei-magazin/app-key-20261215-091702.txt
```

Restaurarea ÎNLOCUIEȘTE baza și fișierele instanței țintă (`--keep-env` nu atinge `.env`, doar pentru revenirea automată din `update.sh`), de aceea cere să scrii «da» (sau `--yes`). Scriptul:
verifică suma de control și cheia, pune `APP_KEY`-ul din copie în `.env` (păstrează vechiul fișier ca `.env.inainte-de-restaurare`), oprește aplicația,
**creează o bază nouă** și o umple din dump (nu dezactivează triggere și nu modifică constrângeri), refă volumul de fișiere, apoi pornește stiva
(migrările și seed-ul rulează o dată).

## Ce s-a dovedit pe o instanță de probă

Date create în instanța sursă: un produs, o imagine (14 fișiere cu variantele), o comandă cu ramburs, o parolă SMTP criptată. După `backup.sh`,
ștergerea instanței (cu volumele) și o instalare nouă cu `install.sh`, `restore.sh` a adus înapoi: produsul, imaginea (aceeași sumă de control a fișierelor,
servită în browser), comanda, cele 18 rânduri de audit și parola SMTP, care se decriptează cu `APP_KEY`-ul păstrat separat. Fără ea, în instanța nouă
decriptarea eșuează. Autentificarea cu Owner-ul din copie funcționează.
