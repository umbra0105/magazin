import type { PermissionSubject } from "../rbac/can";
import { assertCan, can } from "../rbac/can";

/**
 * Forma comună a rapoartelor (Faza 20a): o tabelă cu coloane tipate, aceeași pentru ecran, export și email. Nu poartă texte pentru
 * oameni: coloanele au o CHEIE stabilă, iar etichetele vin din `messages` (aplicația) sau din antetul exportului. Sumele sunt `int` în
 * bani (`money`), cantitățile sunt șiruri formatate (`quantity`, zecimale cu virgulă), procentele sunt zecimi de procent (`tenths`).
 *
 * ⚠️ Coloanele `financial: true` se scot din tabelă ÎNAINTE de a pleca din serviciu când utilizatorul nu are `reports.financial`
 * (`stripFinancial`): nu sunt ascunse în interfață, nu există deloc în ce primește clientul.
 */

export type ReportColumnKind = "text" | "int" | "money" | "quantity" | "tenths";
export type ReportCell = string | number | null;

export interface ReportColumn {
  key: string;
  kind: ReportColumnKind;
  /** Coloană cu sume în bani, TVA sau valori: cere `reports.financial`. */
  financial: boolean;
}

export type ReportRow = Readonly<Record<string, ReportCell>>;

export interface ReportTable {
  columns: readonly ReportColumn[];
  rows: readonly ReportRow[];
  /** Rândul de total (aceleași chei ca rândurile), sau `null` când un total nu are sens. */
  totals: ReportRow | null;
  /** Numărul de rânduri din TOT rezultatul (paginarea e pe server). */
  total: number;
  page: number;
  pageSize: number;
}

export interface ReportAccess {
  /** `reports.financial`: sume în bani, TVA, valori medii. */
  financial: boolean;
  /** `products.cost.view`: costul de achiziție (doar la valoarea inventarului). */
  cost: boolean;
}

/** Verifică `reports.read` (în serviciu, nu doar în pagină) și întoarce ce are voie să vadă mai departe. */
export function reportAccess(subject: PermissionSubject | null): ReportAccess {
  assertCan(subject, "reports.read");
  return { financial: can(subject, "reports.financial"), cost: can(subject, "products.cost.view") };
}

export const col = (key: string, kind: ReportColumnKind, financial = false): ReportColumn => ({
  key,
  kind,
  financial,
});

/** Scoate coloanele financiare din tabelă (și cheile lor din rânduri și din total) dacă accesul nu le permite. */
export function stripFinancial(table: ReportTable, access: ReportAccess): ReportTable {
  if (access.financial) return table;
  const drop = new Set(table.columns.filter((c) => c.financial).map((c) => c.key));
  if (drop.size === 0) return table;
  const pick = (row: ReportRow): ReportRow =>
    Object.fromEntries(Object.entries(row).filter(([key]) => !drop.has(key)));
  return {
    ...table,
    columns: table.columns.filter((c) => !drop.has(c.key)),
    rows: table.rows.map(pick),
    totals: table.totals ? pick(table.totals) : null,
  };
}

export const REPORT_PAGE_SIZES = [25, 50, 100] as const;
export const DEFAULT_REPORT_PAGE_SIZE = 50;

export function clampPage(page: number | undefined, pageSize: number | undefined) {
  const size = REPORT_PAGE_SIZES.includes(pageSize as 25 | 50 | 100)
    ? (pageSize as number)
    : DEFAULT_REPORT_PAGE_SIZE;
  const number = Number.isInteger(page) && (page as number) >= 1 ? (page as number) : 1;
  return { page: number, pageSize: size, offset: (number - 1) * size };
}

/** Plafonul unui export (rânduri): peste el se cere restrângerea perioadei, nu se trunchiază în tăcere. */
export const MAX_EXPORT_ROWS = 100_000;
