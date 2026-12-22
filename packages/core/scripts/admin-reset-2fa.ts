/**
 * Scoate autentificarea în doi pași de pe un cont: `pnpm admin:reset-2fa <email>`. Pentru ultimul proprietar care și-a
 * pierdut telefonul și codurile de rezervă, sau după schimbarea APP_KEY. Nu schimbă parola. Închide toate sesiunile
 * contului, resetează blocarea după coduri greșite și scrie în jurnal. Merge și în pachetul de producție (serviciul
 * `migrate`); nu are nevoie de terminal interactiv, fiindcă nu primește niciun secret.
 */
import { Redis } from "ioredis";
import { z } from "zod";
import { AuthGuard } from "../src/auth/auth-guard";
import { RedisCounterStore } from "../src/auth/counter-store";
import { createRedisSecondaryStorage } from "../src/auth/redis-storage";
import { revokeCachedSessions } from "../src/auth/set-password";
import { resetTwoFactorFromCli } from "../src/auth/two-factor-reset";
import { settingGroups } from "../src/settings/registry";
import { getDb, loadRootEnv } from "./_runtime";

loadRootEnv();

const args = process.argv.slice(2);
const email = args[0]?.trim().toLowerCase();
if (args.length !== 1 || !email || !z.email().safeParse(email).success) {
  console.error("Folosire: pnpm admin:reset-2fa <email>");
  process.exit(1);
}

const db = getDb();
const redisUrl = process.env["REDIS_URL"];
const redis = redisUrl
  ? new Redis(redisUrl, { maxRetriesPerRequest: 1, connectTimeout: 3000, lazyConnect: true })
  : null;
redis?.on("error", () => undefined);

try {
  const result = await db.$transaction((tx) => resetTwoFactorFromCli(tx, email));
  // Curățarea Redis (sesiuni în cache, contoare de blocare) e best-effort, după commit.
  let redisOk = false;
  if (redis) {
    try {
      await redis.connect();
      redisOk = await revokeCachedSessions(
        createRedisSecondaryStorage(redis),
        result.userId,
        result.sessionTokens,
      );
      const guard = new AuthGuard(
        new RedisCounterStore(redis),
        z.object(settingGroups.auth).parse({}),
      );
      await guard.unlock(email);
    } catch {
      redisOk = false;
    }
  }
  if (result.hadTwoFactor) {
    console.log(
      `Autentificarea în doi pași a fost scoasă de pe ${result.email}. Sesiuni închise: ${result.sessionTokens.length}.`,
    );
    console.log(
      "Contul intră acum doar cu parola. Dacă 2FA e obligatorie, va fi dus la configurare.",
    );
  } else {
    console.log(`Contul ${result.email} nu are autentificare în doi pași; nu am schimbat nimic.`);
  }
  if (!redisOk) {
    console.warn(
      "ATENȚIE: Redis nu a răspuns. Sesiunile din cache pot rămâne valide până expiră (și o blocare nu a fost resetată). Repornește Redis și rulează `pnpm admin:unlock <email>`.",
    );
  }
} catch (error) {
  // Mesajele erorilor de domeniu și de validare nu conțin secrete.
  console.error(error instanceof Error ? error.message : "Eroare necunoscută.");
  process.exitCode = 1;
} finally {
  redis?.disconnect();
  await db.$disconnect();
}
