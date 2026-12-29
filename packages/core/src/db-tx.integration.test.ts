import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { getDb } from "@ecom/db";
import { afterAll, describe, expect, it } from "vitest";
import { inTx } from "./db-tx";

/**
 * `inTx` pe Postgres real. Prisma 7 scrie în obiectul de opțiuni al unei tranzacții IMBRICATE identificatorul tranzacției
 * părinte; un obiect comun tuturor apelurilor ar face ca, după prima imbricare, orice tranzacție nouă din proces să pice.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const one = (tx: Parameters<Parameters<typeof inTx>[1]>[0]) => tx.$queryRaw`SELECT 1`;

describe("inTx", () => {
  it("după o tranzacție imbricată, tranzacțiile noi merg în continuare", async () => {
    await inTx(db, (tx) => inTx(tx, one));
    await expect(inTx(db, one)).resolves.toHaveLength(1);
    await expect(Promise.all([inTx(db, one), inTx(db, one)])).resolves.toHaveLength(2);
  });

  it("o eroare în tranzacția imbricată anulează doar ce a făcut ea", async () => {
    const rows = await inTx(db, async (tx) => {
      await expect(
        inTx(tx, async () => {
          throw new Error("anulare");
        }),
      ).rejects.toThrow("anulare");
      return one(tx);
    });
    expect(rows).toHaveLength(1);
  });

  it("nicio sursă nu dă lui `$transaction` un obiect de opțiuni comun mai multor apeluri", () => {
    const root = dirname(fileURLToPath(import.meta.url));
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory()
          ? walk(join(dir, entry.name))
          : entry.name.endsWith(".ts") && !entry.name.includes(".test.")
            ? [join(dir, entry.name)]
            : [],
      );
    const shared = walk(root)
      .filter((file) =>
        /\$transaction\([^()]*,\s*[A-Z][A-Z_]*\s*\)/.test(readFileSync(file, "utf8")),
      )
      .map((file) => relative(root, file).replaceAll("\\", "/"));
    expect(shared).toEqual([]);
  });
});
