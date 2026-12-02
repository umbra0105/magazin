import { Prisma } from "@ecom/db";
import { z } from "zod";
import { inTx, type Db } from "../db-tx";
import { assertCan, type PermissionSubject } from "../rbac/can";
import { normalizeBlocks, parseStoredBlocks, rawMediaIds } from "./blocks/content";
import type { Block } from "./blocks/definitions";
import { BLOCK_PRESET_NAME_MAX } from "./constants";
import { CmsError, cmsIssuesOf, cmsValidationError } from "./errors";
import type { CmsDeps } from "./page-service";
import { assertMediaUsable, parseInput } from "./page-support";
import { newBlockId } from "./templates/registry";

/**
 * Blocurile salvate (Faza 16b): o COPIE a datelor unui bloc, inserată apoi tot prin copiere, deci fără nicio legătură între
 * pagini și blocul salvat. Citirea listei cere `content.read`; salvarea, inserarea, redenumirea și ștergerea cer
 * `content.write`, verificate AICI. Jurnalul de audit primește identificatorul, tipul și numele, niciodată conținutul.
 */

export interface PresetListItem {
  id: string;
  name: string;
  type: string;
  /** Blocul, citit ca la afișare; `null` când datele salvate nu mai trec schema de azi (nu se mai poate insera). */
  block: Block | null;
  authorName: string | null;
  updatedAt: Date;
}

const presetName = z
  .string({ error: "Numele este obligatoriu." })
  .trim()
  .min(1, { error: "Numele este obligatoriu." })
  .max(BLOCK_PRESET_NAME_MAX, {
    error: `Numele are cel mult ${BLOCK_PRESET_NAME_MAX} de caractere.`,
  });

const createSchema = z.object({
  name: presetName,
  block: z.object({ type: z.unknown(), data: z.unknown() }, { error: "Bloc invalid." }),
});

const renameSchema = z.object({ name: presetName });

const notFound = () => new CmsError("CMS_PRESET_NOT_FOUND", "Blocul salvat nu mai există.");
const nameTaken = (name: string) =>
  new CmsError(
    "CMS_PRESET_NAME_TAKEN",
    `Există deja un bloc salvat de acest tip cu numele «${name}». Alege alt nume.`,
  );

/** Datele unui bloc, validate și curățate ca la salvarea ciornei, cu un identificator nou. */
function copyOf(type: unknown, data: unknown): Block {
  try {
    return normalizeBlocks([{ id: newBlockId(), type, data }])[0]!;
  } catch (error) {
    const issues = cmsIssuesOf(error);
    if (issues.length === 0) throw error;
    // căile vorbesc despre blocul trimis, nu despre o listă de blocuri
    throw cmsValidationError(
      issues.map((issue) => ({ ...issue, path: issue.path.replace(/^blocks\.0/, "block") })),
    );
  }
}

/** Legăturile blocului salvat cu biblioteca media (pe ele stă refuzul ștergerii fișierului). */
async function linkMedia(tx: Prisma.TransactionClient, presetId: string, data: unknown) {
  const mediaIds = rawMediaIds(data);
  if (mediaIds.length === 0) return;
  await tx.blockPresetMedia.createMany({
    data: mediaIds.map((mediaId) => ({ presetId, mediaId })),
    skipDuplicates: true,
  });
}

export class PresetService {
  constructor(private readonly deps: Pick<CmsDeps, "db" | "audit">) {}

  async list(subject: PermissionSubject | null): Promise<PresetListItem[]> {
    assertCan(subject, "content.read");
    const rows = await this.deps.db.blockPreset.findMany({
      orderBy: [{ name: "asc" }, { id: "asc" }],
      include: { author: { select: { name: true } } },
    });
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      type: row.type,
      block:
        parseStoredBlocks([{ id: newBlockId(), type: row.type, data: row.data }]).blocks[0] ?? null,
      authorName: row.author?.name ?? null,
      updatedAt: row.updatedAt,
    }));
  }

  /** «Salvează ca bloc salvat»: o copie a datelor, validată și curățată. */
  async create(subject: PermissionSubject | null, input: unknown): Promise<{ id: string }> {
    assertCan(subject, "content.write");
    const { name, block } = parseInput(createSchema, input);
    const copy = copyOf(block.type, block.data);
    const row = await this.unique(name, () =>
      inTx(this.deps.db, async (tx) => {
        await this.assertNameFree(tx, copy.type, name, null);
        await assertMediaUsable(tx, [copy]);
        const created = await tx.blockPreset.create({
          data: {
            name,
            type: copy.type,
            data: copy.data as unknown as Prisma.InputJsonValue,
            authorId: subject.userId,
          },
        });
        await linkMedia(tx, created.id, copy.data);
        return created;
      }),
    );
    await this.record(subject, "cms.preset.create", row.id, {
      after: { type: row.type, name },
    });
    return { id: row.id };
  }

  /**
   * «Inserează bloc salvat»: o copie NOUĂ, re-validată cu schema de azi a tipului. Ce nu mai trece validarea se refuză; nu
   * se inserează niciodată un bloc stricat. Pagina se schimbă abia la salvarea ciornei.
   */
  async instantiate(subject: PermissionSubject | null, id: string): Promise<Block> {
    assertCan(subject, "content.write");
    const row = await this.deps.db.blockPreset.findUnique({ where: { id } });
    if (!row) throw notFound();
    try {
      const copy = copyOf(row.type, row.data);
      await assertMediaUsable(this.deps.db, [copy]);
      return copy;
    } catch (error) {
      const issues = cmsIssuesOf(error);
      if (issues.length === 0) throw error;
      throw new CmsError(
        "CMS_PRESET_INVALID",
        `Blocul salvat «${row.name}» nu mai poate fi inserat: ${issues[0]!.message} Șterge-l și salvează blocul din nou.`,
      );
    }
  }

  async rename(subject: PermissionSubject | null, id: string, input: unknown): Promise<void> {
    assertCan(subject, "content.write");
    const { name } = parseInput(renameSchema, input);
    const change = await this.unique(name, () =>
      inTx(this.deps.db, async (tx) => {
        const row = await this.lock(tx, id);
        if (row.name === name) return null;
        await this.assertNameFree(tx, row.type, name, id);
        await tx.blockPreset.update({ where: { id }, data: { name } });
        return { before: { name: row.name }, after: { type: row.type, name } };
      }),
    );
    if (change) await this.record(subject, "cms.preset.rename", id, change);
  }

  /** Paginile în care a fost inserat rămân neschimbate: au copiile lor. */
  async delete(subject: PermissionSubject | null, id: string): Promise<void> {
    assertCan(subject, "content.write");
    const before = await inTx(this.deps.db, async (tx) => {
      const row = await this.lock(tx, id);
      await tx.blockPreset.delete({ where: { id } });
      return { type: row.type, name: row.name };
    });
    await this.record(subject, "cms.preset.delete", id, { before });
  }

  // ---------------------------------------------------------------- interne

  private async lock(tx: Prisma.TransactionClient, id: string) {
    await tx.$queryRaw`SELECT id FROM block_preset WHERE id = ${id} FOR UPDATE`;
    const row = await tx.blockPreset.findUnique({ where: { id } });
    if (!row) throw notFound();
    return row;
  }

  private async assertNameFree(db: Db, type: string, name: string, ownId: string | null) {
    const other = await db.blockPreset.findFirst({
      where: { type, name, ...(ownId !== null && { id: { not: ownId } }) },
      select: { id: true },
    });
    if (other) throw nameTaken(name);
  }

  /** Unicitatea impusă de bază (două cereri simultane) iese cu același mesaj ca verificarea de dinainte. */
  private async unique<T>(name: string, write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw nameTaken(name);
      }
      throw error;
    }
  }

  private async record(
    subject: PermissionSubject,
    action: string,
    presetId: string,
    data: { before?: unknown; after?: unknown },
  ): Promise<void> {
    await this.deps.audit.record({
      actorId: subject.userId,
      actorLabel: subject.email,
      action,
      entity: "block_preset",
      entityId: presetId,
      ...data,
    });
  }
}
