/**
 * Rezultatul de eșec comun acțiunilor de produs din admin. Eroarea e clasificată după codul stabil
 * (modulele pot fi duplicate în Next: nu `instanceof`). Mesajele din nucleu sunt scrise pentru
 * administrator și nu conțin valori sensibile; la validare, doar calea și mesajul fiecărei probleme.
 */

export interface ProductActionFailure {
  ok: false;
  code: string;
  message?: string;
  /** La `VALIDATION_ERROR`: mesajul pe câmp (cheie = calea din cerere). */
  fields?: Record<string, string>;
}

const DOMAIN_CODES = new Set([
  "AUTH_FORBIDDEN",
  "CATALOG_PRODUCT_NOT_FOUND",
  "CATALOG_PRODUCT_DELETED",
  "CATALOG_VARIANT_NOT_FOUND",
  "CATALOG_NOT_SINGLE_VARIANT",
  "CATALOG_SLUG_CONFLICT",
  "CATALOG_SKU_CONFLICT",
  "CATALOG_SALE_PRICE_INVALID",
  "CATALOG_SALE_WINDOW_INVALID",
  "CATALOG_PRICE_INVALID",
  "CATALOG_MEDIA_INVALID",
  "FEATURE_DISABLED",
  "DIAGRAM_NOT_FOUND",
  "DIAGRAM_MEDIA_INVALID",
  "DIAGRAM_DELETE_MISMATCH",
  "DIAGRAM_HOTSPOT_NOT_FOUND",
  "DIAGRAM_HOTSPOT_INVALID",
  "DIAGRAM_HOTSPOT_NUMBER_TAKEN",
  "DIAGRAM_HOTSPOT_LIMIT",
  "DOCUMENT_NOT_FOUND",
  "DOCUMENT_LIMIT",
  "DOCUMENT_EMPTY",
  "DOCUMENT_TYPE_UNSUPPORTED",
  "DOCUMENT_ACTIVE_CONTENT",
  "DOCUMENT_CORRUPT",
  "DOCUMENT_STORAGE_UNAVAILABLE",
  "CATALOG_VARIANT_LAST",
  "CATALOG_VARIANT_LIMIT",
  "CATALOG_OPTIONS_LIMIT",
  "CATALOG_OPTION_VALUES_LIMIT",
  "CATALOG_OPTIONS_EMPTY",
  "CATALOG_OPTION_NAME_EMPTY",
  "CATALOG_OPTION_DUPLICATE",
  "CATALOG_OPTION_VALUES_EMPTY",
  "CATALOG_SKU_EMPTY",
  "CATALOG_RELATION_SELF",
  "CATALOG_RELATION_DUPLICATE",
  "CATALOG_RELATION_LIMIT",
  "CATALOG_RELATION_NOT_FOUND",
  "CATALOG_RELATION_MISMATCH",
  "ATTRIBUTE_NOT_FOUND",
  "ATTRIBUTE_VALUE_INVALID",
  "ATTRIBUTE_VALUE_DUPLICATE",
  "ATTRIBUTE_CODE_CONFLICT",
  "ATTRIBUTE_TYPE_LOCKED",
  "ATTRIBUTE_IN_USE",
  "ATTRIBUTE_UNIT_INVALID",
  "ATTRIBUTE_FILTERABLE_INVALID",
  "ATTRIBUTE_OPTIONS_INVALID",
  "ATTRIBUTE_OPTIONS_LIMIT",
  "ATTRIBUTE_OPTION_NOT_FOUND",
  "ATTRIBUTE_OPTION_DUPLICATE",
  "ATTRIBUTE_OPTION_IN_USE",
  "ATTRIBUTE_OPTIONS_MISMATCH",
  "CATALOG_BULK_COUNT_MISMATCH",
  "CATALOG_BULK_INVALID",
  "CATALOG_BULK_PRICE_OUT_OF_RANGE",
  "CATALOG_BULK_CONFLICT",
  "CATALOG_LIFECYCLE_INVALID",
  "CATALOG_PRODUCT_NOT_DELETED",
  "CATALOG_PURGE_CONFIRM_MISMATCH",
  "CATALOG_PRODUCT_REFERENCED",
  "IMPORT_NOT_FOUND",
  "IMPORT_STATE_INVALID",
  "IMPORT_STALE",
  "IMPORT_NOTHING_TO_APPLY",
  "IMPORT_FILE_CHANGED",
  "IMPORT_QUEUE_UNAVAILABLE",
  "IMPORT_MAPPING_COST",
  "IMPORT_MAPPING_INVALID",
  "IMPORT_FILE_EMPTY",
  "IMPORT_FILE_CORRUPT",
  "IMPORT_FILE_UNSUPPORTED",
  "IMPORT_FILE_MACROS",
  "IMPORT_FILE_TOO_LARGE",
  "IMPORT_FILE_TOO_MANY_ROWS",
  "IMPORT_FILE_TOO_MANY_COLUMNS",
  "IMPORT_FILE_CELL_TOO_LONG",
  "CATEGORY_NOT_FOUND",
  "BRAND_NOT_FOUND",
  "COLLECTION_NOT_FOUND",
  "COLLECTION_SLUG_CONFLICT",
  "MEASURE_UNIT_NOT_FOUND",
  "MEASURE_UNIT_CODE_CONFLICT",
  "MEASURE_UNIT_CODE_IMMUTABLE",
  "MEASURE_UNIT_DEFAULT_PROTECTED",
  "MEASURE_UNIT_DECIMALS_IN_USE",
  // grupurile de clienți (Faza 15): mesajele din nucleu sunt în română și se arată ca atare
  "CUSTOMER_GROUP_INVALID",
  "CUSTOMER_GROUP_NOT_FOUND",
  "CUSTOMER_GROUP_SYSTEM",
  "CUSTOMER_GROUP_HAS_MEMBERS",
  "CUSTOMER_GROUP_IN_USE",
  "CUSTOMER_GROUP_INACTIVE",
  "CUSTOMER_NOT_FOUND",
  "CUSTOMER_ASSIGN_EMPTY",
  "CUSTOMER_ASSIGN_TOO_MANY",
  // importul prețurilor NIR (Faza 15): mesajele din nucleu sunt în română și nu conțin valori din fișier
  "NIR_IMPORT_NOT_FOUND",
  "NIR_IMPORT_STATE",
  "NIR_IMPORT_EXPIRED",
  "NIR_IMPORT_QUEUE_UNAVAILABLE",
  // stocul (ajustări): mesajele din nucleu sunt în română și se arată ca atare
  "STOCK_ADJUSTMENT_INVALID_REASON",
  "STOCK_ADJUSTMENT_NOTE_REQUIRED",
  "STOCK_ADJUSTMENT_NOTE_TOO_LONG",
  "STOCK_ADJUSTMENT_ZERO",
  "STOCK_ADJUSTMENT_WRONG_SIGN",
  "STOCK_ADJUSTMENT_INVALID_TIME",
  "STOCK_ADJUSTMENT_FUTURE",
  "STOCK_ADJUSTMENT_PRECISION",
  "STOCK_ADJUSTMENT_BELOW_ZERO",
  "STOCK_ADJUSTMENT_OVERFLOW",
  "STOCK_ADJUSTMENT_AMBIGUOUS_QUANTITY",
  "STOCK_NOT_MANAGED",
  "STOCK_THRESHOLD_INVALID",
  "STOCK_BUFFER_INVALID",
  "STOCK_VARIANT_NOT_FOUND",
  "STOCK_NO_WAREHOUSE",
  // depozitele (13c): mesajele din nucleu sunt în română și se arată ca atare
  "WAREHOUSE_NOT_FOUND",
  "WAREHOUSE_NAME_CONFLICT",
  "WAREHOUSE_CODE_CONFLICT",
  "WAREHOUSE_LIMIT",
  "WAREHOUSE_DEFAULT_PROTECTED",
  "WAREHOUSE_HAS_STOCK",
  // transferul între depozite (13d): mesajele din nucleu sunt în română; dialogul are și texte proprii
  "STOCK_TRANSFER_SAME_WAREHOUSE",
  "STOCK_TRANSFER_WAREHOUSE_INACTIVE",
  "STOCK_TRANSFER_QUANTITY_INVALID",
  "STOCK_TRANSFER_AMBIGUOUS_QUANTITY",
  "STOCK_TRANSFER_PRECISION",
  "STOCK_TRANSFER_INSUFFICIENT",
  "STOCK_TRANSFER_OVERFLOW",
  "QUANTITY_NOT_MULTIPLE_OF_STEP",
  "QUANTITY_INVALID_FORMAT",
  "QUANTITY_TOO_MANY_DECIMALS",
  "QUANTITY_OVERFLOW",
  "QUANTITY_NEGATIVE",
  "QUANTITY_NOT_POSITIVE",
  "VALIDATION_ERROR",
  "AUDIT_WRITE_FAILED",
  // conținutul (Faza 16a): mesajele din nucleu sunt în română și se arată ca atare
  "CMS_PAGE_NOT_FOUND",
  "CMS_SLUG_INVALID",
  "CMS_SLUG_RESERVED",
  "CMS_SLUG_TAKEN",
  "CMS_HOME_PROTECTED",
  "CMS_DRAFT_CONFLICT",
  "CMS_NOTHING_PUBLISHED",
  "CMS_REVISION_NOT_FOUND",
  "CMS_PRESET_NOT_FOUND",
  "CMS_PRESET_NAME_TAKEN",
  "CMS_PRESET_INVALID",
  "CMS_MENU_UNKNOWN",
  "CMS_MENU_TOO_DEEP",
  "CMS_MENU_TARGET_MISSING",
  "CMS_BANNER_NOT_FOUND",
  "CMS_BLOG_POST_NOT_FOUND",
  "CMS_BLOG_SLUG_TAKEN",
  "CMS_BLOG_ALREADY_PUBLISHED",
  "CMS_BLOG_CATEGORY_NOT_FOUND",
  "CMS_BLOG_CATEGORY_IN_USE",
  "CMS_FAQ_NOT_FOUND",
  "CMS_FAQ_CATEGORY_NOT_FOUND",
  "CMS_PORTFOLIO_WORK_NOT_FOUND",
  "CMS_PORTFOLIO_SLUG_TAKEN",
  "CMS_PORTFOLIO_TYPE_NOT_FOUND",
  "CMS_PORTFOLIO_TYPE_NAME_TAKEN",
  "CMS_PORTFOLIO_TYPE_IN_USE",
  "CONTACT_MESSAGE_NOT_FOUND",
  "LEGAL_VERSION_NOT_FOUND",
  "LEGAL_DRAFT_EXISTS",
  "LEGAL_NOT_DRAFT",
  "LEGAL_DRAFT_CHANGED",
  "LEGAL_NOT_REVIEWED",
  "LEGAL_EMPTY",
  "LEGAL_PLACEHOLDERS",
  "LEGAL_NO_WITHDRAWAL_FORM",
  // limitele pe utilizator (pașii importului): mesajul e deja în română și se arată ca atare
  "AUTH_RATE_LIMITED",
]);

function issueFields(details: unknown): Record<string, string> | undefined {
  const issues = (details as { issues?: unknown } | null)?.issues;
  if (!Array.isArray(issues)) return undefined;
  const out: Record<string, string> = {};
  for (const issue of issues) {
    const { path, message } = issue as { path?: unknown; message?: unknown };
    if (typeof message === "string") out[typeof path === "string" && path ? path : "_"] ??= message;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function productFailure(error: unknown): ProductActionFailure {
  const e = error as {
    code?: unknown;
    message?: unknown;
    name?: unknown;
    details?: unknown;
  } | null;
  const code = typeof e?.code === "string" ? e.code : undefined;
  if (code && DOMAIN_CODES.has(code)) {
    const fields = code === "VALIDATION_ERROR" ? issueFields(e?.details) : undefined;
    return {
      ok: false,
      code,
      ...(typeof e?.message === "string" && { message: e.message }),
      ...(fields && { fields }),
    };
  }
  if (e?.name === "ZodError") return { ok: false, code: "VALIDATION_ERROR" };
  throw sanitizeDatabaseError(error);
}

/**
 * Erorile de bază de date (Prisma, driver Postgres) poartă în mesaj valori (rândul care a încălcat un CHECK, valoarea care nu
 * încape într-un `int4`), iar redactarea din jurnale și din Sentry lucrează pe NUME de câmp, nu pe text (C-19). Se rearuncă
 * curățate: doar codul și, dacă există, modelul și numele coloanelor. Orice altă eroare rămâne neschimbată (stack-ul contează).
 */
function sanitizeDatabaseError(error: unknown): unknown {
  const e = error as { name?: unknown; code?: unknown; meta?: unknown } | null;
  const code = typeof e?.code === "string" ? e.code : undefined;
  const isPrisma = typeof e?.name === "string" && e.name.startsWith("PrismaClient");
  const isPrismaCode = code !== undefined && /^P\d{4}$/.test(code);
  // SQLSTATE: 5 caractere (clasa 2 caractere + 3); driverul `pg` își numește erorile «error» și le dă un `severity`
  const isDriver =
    code !== undefined &&
    /^[0-9A-Z]{5}$/.test(code) &&
    typeof (error as { severity?: unknown }).severity === "string";
  if (!isPrisma && !isPrismaCode && !isDriver) return error;
  const meta = (e?.meta ?? {}) as { modelName?: unknown; target?: unknown };
  const parts = [`cod ${code ?? "necunoscut"}`];
  if (typeof meta.modelName === "string") parts.push(`model ${meta.modelName}`);
  if (Array.isArray(meta.target)) {
    parts.push(`câmpuri ${meta.target.filter((t) => typeof t === "string").join(", ")}`);
  }
  return new Error(`Eroare de bază de date (${parts.join("; ")})`);
}
