import { revalidateTag } from "next/cache";
import {
  AttributeService,
  BrandService,
  CategoryService,
  CollectionService,
  PartsDiagramService,
  ProductAttributesService,
  ProductRelationsService,
  ProductAssignmentsService,
  ProductLifecycleService,
  ProductListService,
  ProductService,
  createPrismaAttributeStore,
  createPrismaPartsDiagramStore,
  createPrismaBrandStore,
  createPrismaCategoryStore,
  createPrismaProductAttributeStore,
  createPrismaProductRelationStore,
  createPrismaProductAssignmentStore,
  createPrismaProductLifecycleStore,
  createPrismaProductListStore,
  createPrismaProductStore,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import { getLogger } from "@ecom/shared";
import { getAudit } from "./admin-writes";
import { getStorage } from "./media";
import { getFeatureFlags, getSettings } from "./services";

const globalForCatalog = globalThis as unknown as {
  __ecomCategories?: CategoryService;
  __ecomBrands?: BrandService;
  __ecomCollections?: CollectionService;
  __ecomProducts?: ProductService;
  __ecomProductList?: ProductListService;
  __ecomLifecycle?: ProductLifecycleService;
  __ecomAssignments?: ProductAssignmentsService;
  __ecomAttributes?: AttributeService;
  __ecomProductAttributes?: ProductAttributesService;
  __ecomRelations?: ProductRelationsService;
  __ecomPartsDiagrams?: PartsDiagramService;
};

/**
 * Invalidarea de cache a catalogului: nucleul (`@ecom/core`) nu știe de Next și cheamă acest callback
 * cu etichetele afectate. Un eșec (ex. în afara unei cereri) nu anulează scrierea: serviciile îl loghează.
 */
async function invalidate(tags: readonly string[]): Promise<void> {
  for (const tag of tags) revalidateTag(tag);
}

/** Categoriile (arbore, mutări, ștergere). Un singur serviciu per proces. */
export function getCategoryService(): CategoryService {
  globalForCatalog.__ecomCategories ??= new CategoryService({
    store: createPrismaCategoryStore(getDb()),
    audit: getAudit(),
    invalidate,
    logger: getLogger(),
  });
  return globalForCatalog.__ecomCategories;
}

/** Brandurile. Un singur serviciu per proces. */
export function getBrandService(): BrandService {
  globalForCatalog.__ecomBrands ??= new BrandService({
    store: createPrismaBrandStore(getDb()),
    audit: getAudit(),
    invalidate,
    logger: getLogger(),
  });
  return globalForCatalog.__ecomBrands;
}

/** Colecțiile (Faza 16c). Un singur serviciu per proces. */
export function getCollectionService(): CollectionService {
  globalForCatalog.__ecomCollections ??= new CollectionService({
    db: getDb(),
    audit: getAudit(),
    invalidate,
  });
  return globalForCatalog.__ecomCollections;
}

/**
 * Serviciul de produse (creare, modificare prin `ProductUpdateGuard`, variante, editare în masă).
 * `manageStock` implicit pentru produse noi vine din setarea `inventory.manageStock`.
 */
export function getProductService(): ProductService {
  globalForCatalog.__ecomProducts ??= new ProductService({
    store: createPrismaProductStore(getDb()),
    audit: getAudit(),
    defaultManageStock: async () => (await getSettings().getGroup("inventory")).manageStock,
    defaultWarrantyMonths: async () =>
      (await getSettings().getGroup("catalog")).defaultWarrantyMonths,
    invalidate,
    logger: getLogger(),
  });
  return globalForCatalog.__ecomProducts;
}

/**
 * Ciclul de viață al produsului: duplicare, arhivare, coș de gunoi, ștergere definitivă. Fișierele
 * documentelor unui produs șters definitiv se șterg din storage după tranzacție.
 */
export function getProductLifecycleService(): ProductLifecycleService {
  globalForCatalog.__ecomLifecycle ??= new ProductLifecycleService({
    store: createPrismaProductLifecycleStore(getDb()),
    products: createPrismaProductStore(getDb()),
    audit: getAudit(),
    deleteFiles: async (keys) => {
      const storage = getStorage();
      for (const key of keys) await storage.delete(key);
    },
    invalidate,
    logger: getLogger(),
  });
  return globalForCatalog.__ecomLifecycle;
}

/** Lista de produse din admin (căutare, filtre, paginare; doar `thumb`, fără cost). */
export function getProductListService(): ProductListService {
  globalForCatalog.__ecomProductList ??= new ProductListService({
    store: createPrismaProductListStore(getDb()),
    storage: getStorage(),
  });
  return globalForCatalog.__ecomProductList;
}

/** Categoriile și imaginile unui produs (taburile Categorii și Media din editor). */
export function getProductAssignmentsService(): ProductAssignmentsService {
  globalForCatalog.__ecomAssignments ??= new ProductAssignmentsService({
    store: createPrismaProductAssignmentStore(getDb()),
    audit: getAudit(),
    storage: getStorage(),
    invalidate,
    logger: getLogger(),
  });
  return globalForCatalog.__ecomAssignments;
}

/** Definițiile atributelor (pagina Atribute). Un singur serviciu per proces. */
export function getAttributeService(): AttributeService {
  globalForCatalog.__ecomAttributes ??= new AttributeService({
    store: createPrismaAttributeStore(getDb()),
    audit: getAudit(),
    invalidate,
    logger: getLogger(),
  });
  return globalForCatalog.__ecomAttributes;
}

/** Valorile atributelor pe produs (tabul Atribute). */
export function getProductAttributesService(): ProductAttributesService {
  globalForCatalog.__ecomProductAttributes ??= new ProductAttributesService({
    store: createPrismaProductAttributeStore(getDb()),
    attributes: createPrismaAttributeStore(getDb()),
    audit: getAudit(),
    invalidate,
    logger: getLogger(),
  });
  return globalForCatalog.__ecomProductAttributes;
}

/** Relațiile dintre produse (tabul Asociate). */
export function getProductRelationsService(): ProductRelationsService {
  globalForCatalog.__ecomRelations ??= new ProductRelationsService({
    store: createPrismaProductRelationStore(getDb()),
    audit: getAudit(),
    invalidate,
    logger: getLogger(),
  });
  return globalForCatalog.__ecomRelations;
}

/**
 * Fișele explodate. Serviciul verifică singur flag-ul `partsDiagrams` la fiecare operație (oprit =
 * `FEATURE_DISABLED`), în plus față de meniu și rute (404), ca nicio cale de cod să nu ocolească regula.
 */
export function getPartsDiagramService(): PartsDiagramService {
  globalForCatalog.__ecomPartsDiagrams ??= new PartsDiagramService({
    store: createPrismaPartsDiagramStore(getDb()),
    storage: getStorage(),
    audit: getAudit(),
    isEnabled: () => getFeatureFlags().isEnabled("partsDiagrams"),
    invalidate,
    logger: getLogger(),
  });
  return globalForCatalog.__ecomPartsDiagrams;
}
