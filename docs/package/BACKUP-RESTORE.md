# Copii de siguranță și restaurare

## Copia: `scripts/backup.sh`

```bash
./scripts/backup.sh --out /var/backups/magazin --key-out /root/chei-magazin
```

Baza de date trebuie să ruleze (aplicația poate fi pornită sau oprită: la o actualizare, `update.sh` o oprește înainte de copie). Scriptul face într-o singură arhivă `ecom-backup-<data>.tar.gz`:
- `db.dump`: baza de date (`pg_dump -Fc`), verificată cu `pg_restore --list`;
- `storage.tar`: **volumul de fișiere** (imagini, documente), nu doar baza;
- `extensions.tar`: **folderul `extensions/`** al clientului (`--extensions-dir` dacă nu e cel implicit, `./extensions`);
- `MANIFEST.txt`: sumele de control ale celor trei.

Apoi verifică arhiva (conține exact cele patru fișiere) și scrie `ecom-backup-<data>.tar.gz.sha256`. La final tipărește și linia `ARHIVA=<cale>`, pe care o citește `update.sh`.

### ⚠️ APP_KEY, păstrat separat

`APP_KEY` NU intră în arhivă: se scrie într-un fișier propriu, `app-key-<data>.txt` (permisiuni `600`), în `--key-out`.
**Fără această cheie, credențialele criptate din bază (plăți, curieri, facturare, SMTP) devin ilizibile, chiar dacă arhiva e întreagă.**
Păstrează cheia într-un loc DIFERIT de cel al arhivei (manager de parole, alt server): cine are arhiva și cheia are credențialele.
O copie făcută doar pe același server nu te ajută dacă serverul se pierde: copiază arhiva în afara lui (copia zilnică în afara serverului vine în Faza 21).

Redis (sesiuni, cozi, limite) nu intră în copie; se reface singur, iar utilizatorii se autentifică din nou după o restaurare.

## Restaurarea: `scripts/restore.sh`

Pe o instalare NOUĂ, făcută cu `install.sh --skip-owner` (alte secrete, bază goală):

```bash
./scripts/restore.sh --archive /var/backups/magazin/ecom-backup-20261215-091702.tar.gz \
                     --app-key-file /root/chei-magazin/app-key-20261215-091702.txt
```

Restaurarea ÎNLOCUIEȘTE baza, fișierele și folderul `extensions/` al instanței țintă (o arhivă veche, fără extensii, lasă folderul neatins; `--no-extensions` îl lasă neatins oricum; `--keep-env` nu atinge `.env`, doar pentru revenirea automată din `update.sh`), de aceea cere să scrii «da» (sau `--yes`). Scriptul:
verifică suma de control și cheia, pune `APP_KEY`-ul din copie în `.env` (păstrează vechiul fișier ca `.env.inainte-de-restaurare`), oprește aplicația,
**creează o bază nouă** și o umple din dump (nu dezactivează triggere și nu modifică constrângeri), refă volumul de fișiere, apoi pornește stiva
(migrările și seed-ul rulează o dată).

## Ce s-a dovedit pe o instanță de probă

Date create în instanța sursă: un produs, o imagine (14 fișiere cu variantele), o comandă cu ramburs, o parolă SMTP criptată. După `backup.sh`,
ștergerea instanței (cu volumele) și o instalare nouă cu `install.sh`, `restore.sh` a adus înapoi: produsul, imaginea (aceeași sumă de control a fișierelor,
servită în browser), comanda, cele 18 rânduri de audit și parola SMTP, care se decriptează cu `APP_KEY`-ul păstrat separat. Fără ea, în instanța nouă
decriptarea eșuează. Autentificarea cu Owner-ul din copie funcționează.
