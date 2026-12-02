import { getDb } from "@ecom/db";
import { afterAll, describe, expect, it } from "vitest";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";

/**
 * Constrângerile tabelelor blocurilor salvate (Faza 16b), pe Postgres real. Fiecare coloană obligatorie are cazul «ea
 * nulă, restul setate» (un CHECK cu rezultat NULL trece). Fiecare caz își creează datele într-o tranzacție anulată.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const uid = () => `p${Math.random().toString(36).slice(2, 12)}`;

type Row = { name: string | null; type: string | null; data: string | null };
const valid: Row = { name: "Livrare", type: "richText", data: '{"html":""}' };

const insert = (tx: TestTx, row: Row, id = uid()) =>
  tx.$executeRaw`INSERT INTO block_preset (id, name, type, data, "updatedAt")
    VALUES (${id}, ${row.name}, ${row.type}, ${row.data}::jsonb, now())`;

const attempt = (row: Row) => inRolledBackTransaction(db, (tx) => insert(tx, row));

describe("tabela block_preset", () => {
  it("acceptă un rând valid", async () => {
    await expect(attempt(valid)).resolves.toBe(1);
  });

  it.each(["name", "type", "data"] as const)(
    "refuză «%s» NULL cu restul setate",
    async (column) => {
      await expect(attempt({ ...valid, [column]: null })).rejects.toThrow(/null|block_preset/i);
    },
  );

  it("numele: între 1 și 80 de caractere, fără spații la capete", async () => {
    for (const name of ["", "   ", " Livrare", "Livrare ", "a".repeat(81)]) {
      await expect(attempt({ ...valid, name }), JSON.stringify(name)).rejects.toThrow(
        "block_preset_name_check",
      );
    }
    await expect(attempt({ ...valid, name: "a".repeat(80) })).resolves.toBe(1);
  });

  it("tipul e o cheie de bloc, iar datele un obiect", async () => {
    for (const type of ["", "rich text", "a".repeat(41), "x'; --"]) {
      await expect(attempt({ ...valid, type }), type).rejects.toThrow("block_preset_type_check");
    }
    for (const data of ["[]", '"text"', "1", "null"]) {
      await expect(attempt({ ...valid, data }), data).rejects.toThrow("block_preset_data_check");
    }
  });

  it("numele e unic pe tip, nu între tipuri", async () => {
    await expect(
      inRolledBackTransaction(db, async (tx) => {
        await insert(tx, { ...valid, name: "Unic 16b" });
        await insert(tx, { ...valid, name: "Unic 16b", type: "hero" });
        return "ok";
      }),
    ).resolves.toBe("ok");
    await expect(
      inRolledBackTransaction(db, async (tx) => {
        await insert(tx, { ...valid, name: "Unic 16b" });
        await insert(tx, { ...valid, name: "Unic 16b" });
      }),
    ).rejects.toThrow(/block_preset_type_name_key|Unique|duplicate/i);
  });

  it("un fișier folosit într-un bloc salvat nu se poate șterge din bază; ștergerea blocului îl eliberează", async () => {
    const media = (tx: TestTx) =>
      tx.media.create({
        data: {
          mime: "image/jpeg",
          sizeBytes: 5,
          checksum: uid(),
          originalName: "p.jpg",
          storageKey: `public/media/${uid()}/original.jpg`,
        },
      });
    await expect(
      inRolledBackTransaction(db, async (tx) => {
        const file = await media(tx);
        const id = uid();
        await insert(tx, valid, id);
        await tx.blockPresetMedia.create({ data: { presetId: id, mediaId: file.id } });
        await tx.media.delete({ where: { id: file.id } });
      }),
    ).rejects.toThrow(/block_preset_media_mediaId_fkey|Foreign key|violates/i);
    await expect(
      inRolledBackTransaction(db, async (tx) => {
        const file = await media(tx);
        const id = uid();
        await insert(tx, valid, id);
        await tx.blockPresetMedia.create({ data: { presetId: id, mediaId: file.id } });
        await tx.blockPreset.delete({ where: { id } });
        await tx.media.delete({ where: { id: file.id } });
        return tx.blockPresetMedia.count({ where: { presetId: id } });
      }),
    ).resolves.toBe(0);
  });
});
