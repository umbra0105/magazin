# Autentificarea în doi pași (2FA) pentru administratori — Faza 20c

Document de securitate: ce cale poate da o sesiune, cum e închisă și ce test o dovedește. Se completează odată cu codul.
Versiunea de `better-auth` pe care s-a făcut inventarul: **1.7.7** (plugin `twoFactor`). La orice actualizare a ei, inventarul
se reface, iar testele de mai jos trebuie să treacă.

## 1. Inventarul căilor care creează o sesiune

Metoda: toate apelurile `createSession` / `setSessionCookie` din `better-auth/dist/api/routes` și din pluginul `two-factor`,
plus căile aplicației (server actions, rute proprii, comenzi de server).

| #   | Calea                                                             | Ce face în `better-auth` 1.7.7                                                                                            | Cum e închisă pentru un cont cu 2FA                                                                                  |
| --- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| 1   | `POST /sign-in/email` (formularul de autentificare)               | Creează sesiunea, apoi pluginul o șterge și cere codul                                                                    | Pluginul; test: cookie-urile din răspuns nu dau nicio sesiune                                                        |
| 2   | `POST /sign-in/username`, `/sign-in/phone-number`                 | Rute ale unor pluginuri neinstalate                                                                                       | Nu există (404); test                                                                                                |
| 3   | `POST /sign-in/social`, `GET /callback/:id`                       | Creează sesiune la întoarcerea de la un furnizor extern                                                                   | Niciun furnizor configurat; regula din §2 o refuză oricum                                                            |
| 4   | `POST /sign-up/email`                                             | Creează sesiune pentru contul NOU (fără verificare de email)                                                              | Un cont nou nu are 2FA; pentru emailul unui cont existent nu se creează sesiune; test                                |
| 5   | `GET /verify-email`                                               | Ramurile de «schimbare de email» creează o sesiune doar din token                                                         | Ruta e dezactivată (aplicația folosește propriul `/api/verify-email`, care nu creează sesiune); regula din §2; test  |
| 6   | `POST /change-email`                                              | Pornește schimbarea de email (ramura de la punctul 5)                                                                     | Ruta e dezactivată; test                                                                                             |
| 7   | `POST /request-password-reset`, `/reset-password`                 | Nu creează sesiune                                                                                                        | Test: după resetare, conectarea cere tot codul                                                                       |
| 8   | `POST /change-password`                                           | Cu sesiune: șterge sesiunile și creează una nouă pentru același cont                                                      | Cere deja o sesiune (obținută cu cod); permisă de regula din §2                                                      |
| 9   | `POST /two-factor/verify-totp`, `/two-factor/verify-backup-code`  | Creează sesiunea după provocare                                                                                           | Singura cale normală; cu paza de încercări și fără refolosirea codului                                               |
| 10  | `POST /two-factor/disable`                                        | Cu sesiune: oprește 2FA și reface sesiunea curentă                                                                        | Cere parola ȘI un cod; refuzată cât timp 2FA e obligatorie                                                           |
| 11  | `POST /two-factor/enable`                                         | Cu sesiune: pregătește secretul, fără sesiune nouă                                                                        | Doar conturile cu acces la administrare                                                                              |
| 12  | `GET /get-session`, `POST /update-session`, `/update-user`        | Reîmprospătează sesiunea existentă                                                                                        | Nu creează sesiuni                                                                                                   |
| 13  | Acceptarea invitației (`/admin/invitatie/<token>`, server action) | Creează contul, fără sesiune; refuză un email care există                                                                 | Test existent + test nou                                                                                             |
| 14  | Asistentul `/install`                                             | Cookie propriu de instalare; nu creează sesiune de autentificare                                                          | Nimic de închis                                                                                                      |
| 15  | `admin:create`, `admin:set-password` (comenzi de server)          | Fără sesiune; `admin:set-password` închide sesiunile                                                                      | Nimic de închis; `set-password` anulează și dispozitivele de încredere                                               |
| 16  | `GET /reset-password/:token`, `/delete-user*`, `/link-social`     | Nu creează sesiune                                                                                                        | Nimic de închis                                                                                                      |

Rutele pluginului pe care aplicația nu le folosește sunt dezactivate: `/two-factor/get-totp-uri` (ar arăta secretul din nou),
`/two-factor/send-otp`, `/two-factor/verify-otp` (decizia 6: doar TOTP și coduri de rezervă).

## 2. Plasă de siguranță: sesiune refuzată implicit

Un cont cu 2FA primește o sesiune NOUĂ doar pe căile de la punctele 1 (ștearsă imediat de plugin), 8 și 9. Orice altă cale,
inclusiv una apărută într-o versiune viitoare de `better-auth`, este refuzată înainte ca sesiunea să fie scrisă
(`databaseHooks.session.create.before`).

## 3. Migrația (doar aditivă)

`packages/db/prisma/migrations/20261222120000_admin_two_factor/migration.sql`. Se aplică pe baza de dezvoltare DOAR de utilizator, după o copie de siguranță.

```sql
-- Faza 20c: autentificarea în doi pași pentru conturile de administrare. DOAR aditiv: o coloană nouă pe "user", cu valoare
-- implicită, și o tabelă nouă (two_factor). Nicio coloană, constrângere sau trigger existent nu se schimbă.
-- AlterTable
ALTER TABLE "user" ADD COLUMN     "twoFactorEnabled" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "two_factor" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "backupCodes" TEXT NOT NULL,
    "verified" BOOLEAN NOT NULL DEFAULT true,
    "failedVerificationCount" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "lastTotpStep" BIGINT,
    "trustValidFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "two_factor_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "two_factor_userId_key" ON "two_factor"("userId");

-- AddForeignKey
ALTER TABLE "two_factor" ADD CONSTRAINT "two_factor_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
```

## 4. Paza de încercări și codurile

- Limitele sunt cele de conectare, din Setări → Securitate. Un cont are cel mult `loginMaxAttempts` încercări de cod în
  fereastra `loginWindowMinutes`; numărul se rezervă ÎNAINTE de verificare, într-un contor atomic, deci și o rafală de
  cereri simultane ajunge la verificare de cel mult atâtea ori. Apoi contul e blocat (durata se dublează la repetare, cel
  mult 24 de ore), se scrie în jurnal și pleacă un email de alertă. Separat există o limită pe adresă.
- Contul e cunoscut la pasul de cod doar după parolă corectă: un străin fără parolă nu poate bloca pe nimeni.
- Un cod din aplicație e acceptat din pasul curent ± 1 (30 de secunde) și o singură dată: pasul lui se revendică atomic
  (`two_factor.lastTotpStep`), deci nici el, nici unul mai vechi nu mai intră. Un cod de rezervă se consumă la folosire.
- Teste: `two-factor.integration.test.ts` (blocare, rafală, cod folosit, două conectări simultane), `totp.test.ts`.

## 5. Unde stau secretele

- Secretul TOTP și codurile de rezervă sunt criptate în `two_factor` cu secretul de autentificare (`APP_KEY`).
- Secretul se vede o singură dată, la configurare (QR generat pe server, cu `uqr`, și cheia de tastat). Codurile de
  rezervă se văd o singură dată, la activare sau la regenerare (cere parola). Ruta care ar arăta secretul din nou e închisă.
- Nu ajung în jurnal, loguri sau adrese. Jurnalul ține doar cine și ce s-a întâmplat (`auth.two_factor.*`).

## 6. Dispozitivele de încredere

Bifa «Ține minte dispozitivul 30 de zile» e nebifată implicit. Termenul se numără de la introducerea codului și nu se
prelungește la conectările următoare. Toate dispozitivele unui cont sunt anulate la schimbarea sau resetarea parolei, la
dezactivarea ori resetarea 2FA și la «Închide toate sesiunile» (`two_factor.trustValidFrom`).

## 7. Comutatorul «obligatorie pentru toți administratorii»

Implicit oprit. Se schimbă cu `settings.security.write` și poate fi pornit doar de un cont care are deja 2FA activă. Cu el
pornit, un administrator fără 2FA ajunge la `/admin/doi-pasi` și nu poate face altceva în administrare: poarta e în
`getAdminAccess`, prin care trec paginile, acțiunile de server și rutele de API de admin. Nici nu își poate dezactiva 2FA.
Clienții magazinului nu sunt atinși.

## 8. Recuperarea

1. Cod de rezervă, la pasul de cod.
2. Resetare din Setări → Utilizatori: un Owner pentru oricine; `users.manage` doar pentru conturi care nu sunt Owner; nu
   pe contul propriu. Închide sesiunile și anulează dispozitivele contului. Scrie în jurnal.
3. Ultimul Owner blocat: comanda de pe server `admin:reset-2fa` (în pachetul de producție, vezi `docs/package/INSTALARE.md`
   §6). Nu cere `APP_KEY` pentru că nu decriptează nimic; nu schimbă parola; lasă rând de audit.

## 9. Schimbarea `APP_KEY` și restaurarea dintr-o copie

Copia de siguranță are baza de date, fișierele și manifestul, **nu** și `.env`. Dacă `APP_KEY` se schimbă sau copia se
restaurează pe o instalare cu altă cheie, secretele și codurile de rezervă nu mai pot fi citite: conectarea cu 2FA spune
că datele nu se pot citi (`TWO_FACTOR_UNREADABLE`), fără să dea sesiune și fără să consume încercări. Calea de întoarcere e
comanda de pe server de la punctul 8.3, care merge și atunci; apoi fiecare cont își configurează 2FA din nou. De aceea
`APP_KEY` se păstrează împreună cu copiile, în alt loc.

## 10. Riscuri rămase

- Încercările de parolă pe «activează 2FA» și «coduri noi», dintr-o sesiune deja autentificată, nu sunt limitate (la fel
  ca la schimbarea parolei). Notat în `docs/FINISAJE.md`.
- Un atacator care are deja sesiunea unui administrator fără 2FA îi poate configura 2FA, dar îi trebuie parola.
- 2FA apără conectarea, nu o sesiune deja furată.
