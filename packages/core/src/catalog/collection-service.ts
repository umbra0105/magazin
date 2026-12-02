import { Prisma } from "@ecom/db";
import { getLogger, ValidationError } from "@ecom/shared";
import { z } from "zod";
import type { AuditService } from "../audit/audit-service";
import {
  readContentProducts,
  searchContentProducts,
  type ContentProductOption,
} from "../cms/content-products";
import { inTx, type Db } from "../db-tx";
import { assertCan, type PermissionSubject } from "../rbac/can";
import { CATALOG_TAG, CatalogError } from "./catalog-support";
import { parseInput } from "./product-schemas";
import { generateUniqueSlug, SLUG_MAX_LENGTH, SLUG_PATTERN } from "./slug";

/**
 * Colecțiile în admin (Faza 16c): nume, adresă unică (fără diferență de majuscule), descriere în text simplu, SEO și
 * produse atașate manual, în ordine. Citirea cere `products.read`, orice scriere `products.write`, verificate AICI.
 * Din admin se creează doar colecții `manual`; cele `automated` existente se pot edita, dar tipul și regulile nu se ating
 * (motorul de reguli e amânat). Jurnalul de audit primește doar identificatori și numere.
 */

export const COLLECTION_NAME_MAX = 150;
export const COLLECTION_DESCRIPTION_MAX = 5000;
export const COLLECTION_SEO_TITLE_MAX = 255;
export const COLLECTION_SEO_DESCRIPTION_MAX = 500;
/** Limită tehnică a listei salvate dintr-o dată. */
export const COLLECTION_MAX_PRODUCTS = 500;

const SLUG_MESSAGE = "Adresa poate conține doar litere mici, cifre și cratime";

const name = z
  .string({ error: "Numele e obligatoriu" })
  .trim()
  .min(1, "Numele e obligatoriu")
  .max(COLLECTION_NAME_MAX, `Numele are cel mult ${COLLECTION_NAME_MAX} de caractere`);
const slug = z
  .string({ error: SLUG_MESSAGE })
  .trim()
  .min(1, "Adresa e obligatorie")
  .max(SLUG_MAX_LENGTH, `Adresa are cel mult ${SLUG_MAX_LENGTH} de caractere`)
  .regex(SLUG_PATTERN, SLUG_MESSAGE);
/** Gol sau doar spații = lipsă. */
const text = (max: number) =>
  z
    .string({ error: "Valoare invalidă" })
    .trim()
    .max(max, `Cel mult ${max} de caractere`)
    .nullable()
    .transform((value) => (value === "" ? null : value))
    .optional();

const content = {
  description: text(COLLECTION_DESCRIPTION_MAX),
  seoTitle: text(COLLECTION_SEO_TITLE_MAX),
  seoDescription: text(COLLECTION_SEO_DESCRIPTION_MAX),
};
const createSchema = z.strictObject({
  name,
  /** Lipsă sau gol = propusă din nume. */
  slug: z.union([z.literal(""), slug]).optional(),
  ...content,
});
const updateSchema = z.strictObject({ name: name.optional(), slug: slug.optional(), ...content });
const productsSchema = z.strictObject({
  productIds: z
    .array(z.string().min(1).max(40), { error: "Listă de produse invalidă" })
    .max(COLLECTION_MAX_PRODUCTS, `O colecție are cel mult ${COLLECTION_MAX_PRODUCTS} de produse`)
    .refine((ids) => new Set(ids).size === ids.length, "Un produs e ales de două ori"),
});

export interface CollectionListItem {
  id: string;
  name: string;
  slug: string;
  type: "manual" | "automated";
  productCount: number;
  updatedAt: Date;
}

export interface CollectionDetail extends CollectionListItem {
  description: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  /** În ordinea din magazin; și cele șterse (rămân atașate până le scoate cineva). */
  products: ContentProductOption[];
}

export interface CollectionServiceDeps {
  db: Db;
  audit: AuditService;
  /** Invalidare de cache (în aplicație: `revalidateTag`); un eșec nu anulează scrierea. */
  invalidate?: (tags: readonly string[]) => Promise<void> | void;
}

/** Aceeași ordine ca vitrina la «Recomandate»: poziția din colecție, apoi ordinea obișnuită a produselor. */
const STORE_ORDER = [
  { position: "asc" },
  { product: { sortOrder: "asc" } },
  { product: { publishedAt: { sort: "desc", nulls: "last" } } },
  { productId: "asc" },
] satisfies Prisma.CollectionProductOrderByWithRelationInput[];

const LIST_SELECT = {
  id: true,
  name: true,
  slug: true,
  type: true,
  updatedAt: true,
  _count: { select: { products: true } },
} satisfies Prisma.CollectionSelect;

type ListRow = Prisma.CollectionGetPayload<{ select: typeof LIST_SELECT }>;

const listItem = (row: ListRow): CollectionListItem => ({
  id: row.id,
  name: row.name,
  slug: row.slug,
  type: row.type === "automated" ? "automated" : "manual",
  productCount: row._count.products,
  updatedAt: row.updatedAt,
});

const notFound = () => new CatalogError("COLLECTION_NOT_FOUND", "Colecția nu există");
const unknownProduct = () => {
  const message = "Un produs ales nu mai există. Reîncarcă pagina.";
  return new ValidationError(message, { issues: [{ path: "productIds", message }] });
};
const slugTaken = (value: string) =>
  new CatalogError(
    "COLLECTION_SLUG_CONFLICT",
    `Adresa «${value}» e deja folosită de altă colecție. Alege altă adresă.`,
    { slug: value },
  );

export class CollectionService {
  constructor(private readonly deps: CollectionServiceDeps) {}

  async list(subject: PermissionSubject | null): Promise<CollectionListItem[]> {
    assertCan(subject, "products.read");
    const rows = await this.deps.db.collection.findMany({
      select: LIST_SELECT,
      orderBy: [{ name: "asc" }, { id: "asc" }],
    });
    return rows.map(listItem);
  }

  async get(subject: PermissionSubject | null, id: string): Promise<CollectionDetail> {
    assertCan(subject, "products.read");
    const row = await this.deps.db.collection.findUnique({
      where: { id },
      select: { ...LIST_SELECT, description: true, seoTitle: true, seoDescription: true },
    });
    if (!row) throw notFound();
    const products = await readContentProducts(
      this.deps.db,
      await this.productIds(this.deps.db, id),
    );
    return {
      ...listItem(row),
      description: row.description,
      seoTitle: row.seoTitle,
      seoDescription: row.seoDescription,
      products,
    };
  }

  /** Căutarea produselor de atașat: unealtă de editare, deci cere `products.write`. Doar id, titlu și SKU. */
  async searchProducts(
    subject: PermissionSubject | null,
    query: string,
  ): Promise<ContentProductOption[]> {
    assertCan(subject, "products.write");
    return searchContentProducts(this.deps.db, query);
  }

  async describeProducts(
    subject: PermissionSubject | null,
    ids: readonly string[],
  ): Promise<ContentProductOption[]> {
    assertCan(subject, "products.read");
    return readContentProducts(this.deps.db, ids);
  }

  async create(subject: PermissionSubject | null, input: unknown): Promise<{ id: string }> {
    assertCan(subject, "products.write");
    const data = parseInput(createSchema, input);
    const taken = async (value: string) => (await this.slugOwner(value, null)) !== null;
    let address: string;
    if (data.slug) {
      if (await taken(data.slug)) throw slugTaken(data.slug);
      address = data.slug;
    } else {
      address = await generateUniqueSlug(data.name, taken);
    }
    const row = await this.unique(address, () =>
      this.deps.db.collection.create({
        data: {
          name: data.name,
          slug: address,
          type: "manual",
          description: data.description ?? null,
          seoTitle: data.seoTitle ?? null,
          seoDescription: data.seoDescription ?? null,
        },
        select: { id: true },
      }),
    );
    await this.record(subject, "collection.create", row.id, { after: { productCount: 0 } });
    await this.refresh(row.id);
    return row;
  }

  async update(subject: PermissionSubject | null, id: string, input: unknown): Promise<void> {
    assertCan(subject, "products.write");
    const patch = parseInput(updateSchema, input);
    const changedCount = await this.unique(patch.slug ?? "", () =>
      inTx(this.deps.db, async (tx) => {
        await this.lock(tx, id);
        const before = await tx.collection.findUniqueOrThrow({ where: { id } });
        const changes = Object.fromEntries(
          Object.entries(patch).filter(
            ([key, value]) => value !== undefined && value !== before[key as keyof typeof before],
          ),
        ) as Prisma.CollectionUpdateInput;
        const count = Object.keys(changes).length;
        if (count === 0) return 0;
        if (patch.slug !== undefined && patch.slug.toLowerCase() !== before.slug.toLowerCase()) {
          if (await this.slugOwner(patch.slug, id, tx)) throw slugTaken(patch.slug);
        }
        await tx.collection.update({ where: { id }, data: changes });
        return count;
      }),
    );
    if (changedCount === 0) return;
    await this.record(subject, "collection.update", id, { after: { changedCount } });
    await this.refresh(id);
  }

  /** Lista întreagă a produselor, în ordinea dată (poziția = locul în listă). Produsele nu se modifică. */
  async setProducts(subject: PermissionSubject | null, id: string, input: unknown): Promise<void> {
    assertCan(subject, "products.write");
    const { productIds } = parseInput(productsSchema, input);
    const change = await inTx(this.deps.db, async (tx) => {
      // două salvări simultane se fac pe rând: fiecare înlocuiește lista întreagă
      await this.lock(tx, id);
      const current = await this.productIds(tx, id);
      if (current.length === productIds.length && current.every((v, i) => v === productIds[i])) {
        return null;
      }
      const found = await tx.product.count({ where: { id: { in: productIds } } });
      if (found !== productIds.length) throw unknownProduct();
      await tx.collectionProduct.deleteMany({ where: { collectionId: id } });
      await tx.collectionProduct.createMany({
        data: productIds.map((productId, position) => ({ collectionId: id, productId, position })),
      });
      await tx.collection.update({ where: { id }, data: { updatedAt: new Date() } });
      const before = new Set(current);
      const after = new Set(productIds);
      return {
        before: { productCount: current.length },
        after: {
          productCount: productIds.length,
          added: productIds.filter((one) => !before.has(one)).length,
          removed: current.filter((one) => !after.has(one)).length,
        },
      };
    });
    if (!change) return;
    await this.record(subject, "collection.products.update", id, change);
    await this.refresh(id);
  }

  /** Șterge colecția și legăturile ei; produsele rămân. */
  async delete(subject: PermissionSubject | null, id: string): Promise<void> {
    assertCan(subject, "products.write");
    const productCount = await inTx(this.deps.db, async (tx) => {
      await this.lock(tx, id);
      const count = await tx.collectionProduct.count({ where: { collectionId: id } });
      await tx.collection.delete({ where: { id } });
      return count;
    });
    await this.record(subject, "collection.delete", id, { before: { productCount } });
    await this.refresh(id);
  }

  // ---------------------------------------------------------------- interne

  private async productIds(db: Db, collectionId: string): Promise<string[]> {
    const rows = await db.collectionProduct.findMany({
      where: { collectionId },
      orderBy: STORE_ORDER,
      select: { productId: true },
    });
    return rows.map((row) => row.productId);
  }

  private slugOwner(value: string, ownId: string | null, db: Db = this.deps.db) {
    return db.collection.findFirst({
      where: {
        slug: { equals: value, mode: "insensitive" },
        ...(ownId !== null && { id: { not: ownId } }),
      },
      select: { id: true },
    });
  }

  private async lock(tx: Prisma.TransactionClient, id: string): Promise<void> {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM collection WHERE id = ${id} FOR UPDATE`;
    if (rows.length === 0) throw notFound();
  }

  /** Unicitatea impusă de bază (două cereri simultane) iese cu același mesaj ca verificarea de dinainte. */
  private async unique<T>(address: string, write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw slugTaken(address);
      }
      throw error;
    }
  }

  private record(
    subject: PermissionSubject,
    action: string,
    id: string,
    data: { before?: unknown; after?: unknown },
  ): Promise<void> {
    return this.deps.audit.record({
      actorId: subject.userId,
      actorLabel: subject.email,
      action,
      entity: "collection",
      entityId: id,
      ...data,
    });
  }

  private async refresh(id: string): Promise<void> {
    try {
      await this.deps.invalidate?.([CATALOG_TAG, `collection:${id}`]);
    } catch (error) {
      // scrierea e deja făcută; paginile au și un timp de reîmprospătare propriu
      getLogger().warn({ err: error }, "invalidarea cache-ului colecțiilor a eșuat");
    }
  }
}
