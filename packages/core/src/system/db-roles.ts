/**
 * Utilizatorul de bază de date cu care rulează aplicația și worker-ul în pachetul de producție (Faza 21). Proprietarul bazei
 * rulează doar migrările, copiile și restaurarea; aplicația are drepturile de care are nevoie și nimic peste: NU poate
 * modifica, șterge sau goli `audit_log` (triggerul nu îl oprește pe proprietar) și nu poate schimba schema.
 * Se rulează după fiecare `migrate deploy` (serviciul `migrate`), deci și după o actualizare sau o restaurare. Idempotent.
 */
export const APP_DB_ROLE = "ecom_app";

export interface RawExecutor {
  $executeRawUnsafe(query: string): Promise<unknown>;
  $queryRawUnsafe<T>(query: string): Promise<T>;
}

/** Numele și parola intră în SQL (CREATE ROLE nu primește parametri): doar caractere care nu pot ieși din ghilimele. */
const ROLE_NAME = /^[a-z_][a-z0-9_]{0,62}$/;
const PASSWORD = /^[A-Za-z0-9]{24,128}$/;

/** Tabele pe care aplicația le citește și în care adaugă, dar pe care nu le modifică. */
const APPEND_ONLY = ["audit_log"] as const;

export async function ensureAppDbRole(
  db: RawExecutor,
  input: { role?: string; password: string },
): Promise<void> {
  const role = input.role ?? APP_DB_ROLE;
  if (!ROLE_NAME.test(role)) throw new Error("Numele de rol al bazei de date nu e valid.");
  if (!PASSWORD.test(input.password)) {
    throw new Error("Parola bazei pentru aplicație trebuie să aibă 24–128 de litere și cifre.");
  }

  const existing = await db.$queryRawUnsafe<unknown[]>(
    `select 1 from pg_roles where rolname = '${role}'`,
  );
  const attributes = "LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS";
  await db.$executeRawUnsafe(
    `${existing.length > 0 ? "ALTER" : "CREATE"} ROLE "${role}" ${attributes} PASSWORD '${input.password}'`,
  );

  const [current] = await db.$queryRawUnsafe<{ name: string }[]>(
    `select current_database()::text as name`,
  );
  const statements = [
    `GRANT CONNECT ON DATABASE "${current!.name.replaceAll('"', '""')}" TO "${role}"`,
    `GRANT USAGE ON SCHEMA public TO "${role}"`,
    `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO "${role}"`,
    `GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO "${role}"`,
    `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO "${role}"`,
    `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO "${role}"`,
    ...APPEND_ONLY.map((table) => `REVOKE UPDATE, DELETE, TRUNCATE ON "${table}" FROM "${role}"`),
    // istoricul migrărilor îl scrie doar proprietarul; aplicația îl citește (asistentul /install)
    `REVOKE INSERT, UPDATE, DELETE ON "_prisma_migrations" FROM "${role}"`,
  ];
  for (const statement of statements) await db.$executeRawUnsafe(statement);
}
