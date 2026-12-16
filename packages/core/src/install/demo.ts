/**
 * Datele demo (Faza 18c): create prin serviciile de catalog (aceleași validări, adrese și audit ca în administrare), cu
 * id-urile ținute în `install.demoData`, și șterse printr-o singură acțiune. Un produs cu istoric (comenzi, oferte, mișcări
 * de stoc, recenzii) nu se șterge: se arhivează. O categorie se șterge doar dacă a rămas goală.
 */
import type { PrismaClient } from "@ecom/db";
import type { AuditService } from "../audit/audit-service";
import type { CategoryService } from "../catalog/category-service";
import type { ProductLifecycleService } from "../catalog/product-lifecycle";
import type { ProductService } from "../catalog/product-service";
import type { PermissionSubject } from "../rbac/can";
import type { SettingsService } from "../settings/settings-service";
import { DEMO_CATEGORIES, demoEan } from "./demo-constants";
import type { InstallDb } from "./gate";
import { lockInstall, readInstallValue, writeInstallValue } from "./state";

export interface DemoDeps {
  db: InstallDb &
    Pick<
      PrismaClient,
      "product" | "category" | "orderLine" | "orderOfferLine" | "stockMovement" | "review"
    >;
  categories: Pick<CategoryService, "create" | "delete">;
  products: Pick<ProductService, "create">;
  lifecycle: Pick<ProductLifecycleService, "archive" | "softDelete" | "purge">;
  audit: AuditService;
  settings: SettingsService;
}

export interface DemoRemoval {
  deletedProducts: number;
  archivedProducts: number;
  deletedCategories: number;
  keptCategories: number;
}

/** Cine creează datele demo în timpul instalării, când încă nu există niciun cont. */
export const DEMO_INSTALLER: PermissionSubject = {
  userId: "installer",
  email: "installer",
  // un rol de sistem doar pentru verificarea permisiunilor serviciilor; nu există în bază
  roles: ["installer"],
  permissions: new Set(["admin.access", "products.write"]),
};

export async function hasDemoData(db: InstallDb): Promise<boolean> {
  return (await readInstallValue(db, "demoData")) !== null;
}

/** Creează datele demo, o singură dată. Ce s-a creat se notează pe parcurs, ca să poată fi șters și după o întrerupere. */
export async function createDemoData(
  deps: DemoDeps,
  subject: PermissionSubject = DEMO_INSTALLER,
): Promise<{ categories: number; products: number }> {
  if (await hasDemoData(deps.db)) return { categories: 0, products: 0 };
  const created = { categoryIds: [] as string[], productIds: [] as string[] };
  const note = async () => {
    await writeInstallValue(deps.db, "demoData", created);
  };
  // garanția implicită a magazinului (se pune altfel doar la activarea din editor)
  const warrantyMonths = await deps.settings.get("catalog.defaultWarrantyMonths");
  let index = 0;
  for (const category of DEMO_CATEGORIES) {
    const record = await deps.categories.create(subject, { name: category.name });
    created.categoryIds.push(record.id);
    await note();
    for (const product of category.products) {
      index += 1;
      const { product: saved } = await deps.products.create(subject, {
        title: product.title,
        description: "<p>Produs demonstrativ. Poate fi șters din «Setări» → «Date demo».</p>",
        status: "active",
        manageStock: false,
        stockStatus: "instock",
        categoryIds: [record.id],
        variants: [
          {
            sku: `DEMO-${String(index).padStart(3, "0")}`,
            ean: demoEan(index),
            warrantyMonths,
            price: product.price,
          },
        ],
      });
      created.productIds.push(saved.id);
      await note();
    }
  }
  await deps.settings.invalidate();
  await deps.audit.record({
    actorId: subject.userId,
    actorLabel: subject.email,
    action: "install.demo_created",
    entity: "setting",
    entityId: "install.demoData",
    after: { categories: created.categoryIds.length, products: created.productIds.length },
  });
  return { categories: created.categoryIds.length, products: created.productIds.length };
}

async function hasHistory(deps: DemoDeps, productId: string): Promise<boolean> {
  const variant = { productId };
  const counts = await Promise.all([
    deps.db.orderLine.count({ where: { variant } }),
    deps.db.orderOfferLine.count({ where: { variant } }),
    deps.db.stockMovement.count({ where: { variant } }),
    deps.db.review.count({ where: { productId } }),
  ]);
  return counts.some((count) => count > 0);
}

export async function removeDemoData(
  deps: DemoDeps,
  subject: PermissionSubject,
): Promise<DemoRemoval> {
  const result: DemoRemoval = {
    deletedProducts: 0,
    archivedProducts: 0,
    deletedCategories: 0,
    keptCategories: 0,
  };
  await lockInstall(deps.db);
  const data = await readInstallValue(deps.db, "demoData");
  if (!data) return result;

  const existing = await deps.db.product.findMany({
    where: { id: { in: data.productIds } },
    select: { id: true, slug: true, status: true, deletedAt: true },
  });
  for (const product of existing) {
    const one = { ids: [product.id], confirm: true, expectedCount: 1 };
    if (await hasHistory(deps, product.id)) {
      if (!product.deletedAt && product.status !== "archived") {
        await deps.lifecycle.archive(subject, one);
      }
      result.archivedProducts += 1;
      continue;
    }
    if (!product.deletedAt) await deps.lifecycle.softDelete(subject, one);
    await deps.lifecycle.purge(subject, {
      id: product.id,
      confirmSlug: product.slug,
      confirm: true,
    });
    result.deletedProducts += 1;
  }

  const categories = await deps.db.category.findMany({
    where: { id: { in: data.categoryIds } },
    select: { id: true, _count: { select: { products: true, children: true } } },
  });
  for (const category of categories) {
    if (category._count.products > 0 || category._count.children > 0) {
      result.keptCategories += 1;
      continue;
    }
    await deps.categories.delete(subject, category.id);
    result.deletedCategories += 1;
  }

  await deps.db.setting.deleteMany({ where: { key: "install.demoData" } });
  await deps.settings.invalidate();
  await deps.audit.record({
    actorId: subject.userId,
    actorLabel: subject.email,
    action: "install.demo_removed",
    entity: "setting",
    entityId: "install.demoData",
    after: { ...result },
  });
  return result;
}
