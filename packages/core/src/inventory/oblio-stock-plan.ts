import {
  QuantityError,
  deltaBetween,
  multiplyByFactor,
  parseQuantity,
  quantityFromTicks,
  type Quantity,
} from "@ecom/shared";
import type { OblioProduct, OblioStockEntry } from "@ecom/integrations";
import type { SyncVariant } from "./stock-sync-variants";
import { classifySmartbillUnit, normalizeUnitText } from "./smartbill-units";

/**
 * Planul citirii de stoc din Oblio (funcție PURĂ): ce cantitate primește fiecare variantă gestionată și ce rămâne neatins.
 *
 *  - potrivirea e după cod = SKU; se adună DOAR gestiunile alese (punct de lucru + gestiune);
 *  - o LIPSĂ NU E ZERO: produs inexistent, serviciu, fără intrare pentru gestiunile alese, cod dublat, unitate diferită sau
 *    cantitate neînțeleasă → stocul din magazin rămâne și varianta apare în listă cu motivul;
 *  - un negativ se aplică drept 0; o conversie care nu iese exact se rotunjește în JOS; ambele apar ca avertisment;
 *  - `dischargeable` = cât se poate descărca din gestiunea facturilor (doar aceeași unitate, doar dacă gestiunea e și citită).
 */
export interface ManagementRef {
  workStation: string;
  management: string;
}

export type OblioMissingReason =
  | "not_in_oblio"
  | "no_stock"
  | "not_in_management"
  | "duplicate_code"
  | "unit_mismatch"
  | "quantity_invalid";

export type OblioLineWarning = "negative_set_to_zero" | "converted_rounded_down";

export interface OblioStockLine {
  variantId: string;
  sku: string;
  label: string;
  quantity: Quantity;
  current: Quantity | null;
  warnings: OblioLineWarning[];
}

export interface OblioMissing {
  variantId: string;
  sku: string;
  label: string;
  reason: OblioMissingReason;
}

export interface OblioStockCounters {
  /** Produsele citite din Oblio. */
  products: number;
  matched: number;
  changed: number;
  unchanged: number;
  /** Variante gestionate fără stoc din Oblio. */
  missing: number;
  /** Coduri din Oblio care nu sunt în magazin. */
  unknown: number;
  /** Variante negestionate care există în Oblio. */
  unmanaged: number;
  warnings: number;
}

export interface OblioStockPlan {
  lines: OblioStockLine[];
  missing: OblioMissing[];
  /** `variantId` → zecimi de miime disponibile în gestiunea de descărcare (ca text). */
  dischargeable: Record<string, string>;
  counters: OblioStockCounters;
}

export interface PlanOblioStockInput {
  products: readonly OblioProduct[];
  managements: readonly ManagementRef[];
  discharge: ManagementRef | null;
  variants: readonly SyncVariant[];
}

const keyOf = (ref: ManagementRef): string =>
  `${normalizeUnitText(ref.workStation)}\u0000${normalizeUnitText(ref.management)}`;

const DECIMAL = /^(-?)(\d+)(?:\.(\d+))?$/;

/** Zecimi de miime, cu semn; `null` dacă textul nu e un număr cu cel mult 4 zecimale semnificative. */
function signedTicks(text: string): bigint | null {
  const match = DECIMAL.exec(text);
  if (!match) return null;
  const fraction = (match[3] ?? "").replace(/0+$/, "");
  if (fraction.length > 4) return null;
  try {
    const whole = fraction === "" ? match[2]! : `${match[2]}.${fraction}`;
    const ticks = parseQuantity(whole.replace(".", ","), { maxDecimals: 4 }) as bigint;
    return match[1] === "-" ? -ticks : ticks;
  } catch (error) {
    if (error instanceof QuantityError) return null;
    throw error;
  }
}

function sumOf(entries: readonly OblioStockEntry[]): bigint | null {
  let total = 0n;
  for (const entry of entries) {
    const ticks = signedTicks(entry.quantity);
    if (ticks === null) return null;
    total += ticks;
  }
  return total;
}

function sameUnit(oblio: string, expected: string | null): boolean {
  if (!expected || !expected.trim() || !oblio.trim()) return false;
  const a = classifySmartbillUnit(oblio);
  const b = classifySmartbillUnit(expected);
  if (a.kind === "unit" && b.kind === "unit") return a.key === b.key;
  return normalizeUnitText(oblio) === normalizeUnitText(expected);
}

export function planOblioStock(input: PlanOblioStockInput): OblioStockPlan {
  const chosen = new Set(input.managements.map(keyOf));
  const dischargeKey =
    input.discharge && chosen.has(keyOf(input.discharge)) ? keyOf(input.discharge) : null;
  const byCode = new Map<string, OblioProduct[]>();
  for (const product of input.products) {
    if (product.code === "") continue;
    byCode.set(product.code, [...(byCode.get(product.code) ?? []), product]);
  }

  const lines: OblioStockLine[] = [];
  const missing: OblioMissing[] = [];
  const dischargeable: Record<string, string> = {};
  let unmanaged = 0;
  const skus = new Set<string>();

  for (const variant of input.variants) {
    skus.add(variant.sku);
    const found = byCode.get(variant.sku) ?? [];
    if (!variant.manageStock) {
      if (found.length > 0) unmanaged += 1;
      continue;
    }
    const miss = (reason: OblioMissingReason): void => {
      missing.push({
        variantId: variant.variantId,
        sku: variant.sku,
        label: variant.label,
        reason,
      });
    };
    if (found.length === 0) {
      miss("not_in_oblio");
      continue;
    }
    if (found.length > 1) {
      miss("duplicate_code");
      continue;
    }
    const product = found[0]!;
    if (product.stock === null) {
      miss("no_stock");
      continue;
    }
    const entries = product.stock.filter((entry) => chosen.has(keyOf(entry)));
    if (entries.length === 0) {
      miss("not_in_management");
      continue;
    }
    if (!sameUnit(product.unit, variant.expectedUnit)) {
      miss("unit_mismatch");
      continue;
    }
    const total = sumOf(entries);
    if (total === null) {
      miss("quantity_invalid");
      continue;
    }
    const warnings: OblioLineWarning[] = [];
    if (total < 0n) warnings.push("negative_set_to_zero");
    let quantity = quantityFromTicks(total < 0n ? 0n : total);
    const factor =
      variant.conversion.mode === "steps"
        ? variant.conversion.step
        : variant.conversion.mode === "ratio"
          ? variant.conversion.ratio
          : null;
    if (factor !== null) {
      try {
        const converted = multiplyByFactor(quantity, factor);
        quantity = converted.quantity;
        if (converted.lossy) warnings.push("converted_rounded_down");
      } catch (error) {
        if (!(error instanceof QuantityError)) throw error;
        miss("quantity_invalid");
        continue;
      }
    } else if (dischargeKey !== null) {
      const here = sumOf(entries.filter((entry) => keyOf(entry) === dischargeKey));
      if (here !== null && here > 0n) dischargeable[variant.variantId] = here.toString();
    }
    lines.push({
      variantId: variant.variantId,
      sku: variant.sku,
      label: variant.label,
      quantity,
      current: variant.currentPhysical,
      warnings,
    });
  }

  const changed = lines.filter(
    (line) => deltaBetween(line.current ?? quantityFromTicks(0n), line.quantity) !== 0n,
  ).length;
  return {
    lines,
    missing,
    dischargeable,
    counters: {
      products: input.products.length,
      matched: lines.length,
      changed,
      unchanged: lines.length - changed,
      missing: missing.length,
      unknown: [...byCode.keys()].filter((code) => !skus.has(code)).length,
      unmanaged,
      warnings: lines.reduce((sum, line) => sum + line.warnings.length, 0),
    },
  };
}
