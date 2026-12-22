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
