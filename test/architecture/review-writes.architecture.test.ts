import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Test de arhitectură (17b): recenziile se scriu într-un singur fel.
 *  1. `Review.status` se schimbă DOAR în `review-transition.ts` (mașina de stări): nicio altă scriere (`create`, `update`,
 *     `updateMany`, `upsert`, `createMany`) nu are `status` în `data`, ca la comenzi («fără `order.status = x` direct»).
 *  2. Scrierile în `review` (create/update/delete) trăiesc doar în fișierele de servicii ale recenziilor; nicio componentă, rută
 *     sau acțiune nu scrie direct în tabel.
 *  3. `product_review_summary` se scrie DOAR în `review-summary.ts` (sumarul derivat, ținut la zi transacțional).
 *  4. Niciun SQL brut care scrie în `review` sau `product_review_summary` în afara acelor fișiere.
 *
 * Citește sursa ca text; `findReviewWriteViolations` e pură și testată pe fișiere sintetice.
 */
const root = fileURLToPath(new URL("../../", import.meta.url));

interface SourceFile {
  path: string;
  content: string;
}

const TRANSITION = "packages/core/src/reviews/review-transition.ts";
const SUMMARY = "packages/core/src/reviews/review-summary.ts";
/** Serviciile care au voie să scrie în `review` (câmpurile, nu starea). */
const REVIEW_WRITERS: readonly string[] = [
  TRANSITION,
  "packages/core/src/reviews/review-service.ts",
  "packages/core/src/reviews/review-admin.ts",
  // ștergerea contului șterge recenziile clientului (varianta A, 2026-12-09); nu scrie niciodată `status`
  "packages/core/src/account/account-delete.ts",
];

const REVIEW_WRITE =
  /(?:[A-Za-z_$][\w$]*|\))\.review\.(?:create|createMany|createManyAndReturn|update|updateMany|upsert|delete|deleteMany)\s*\(/g;
const SUMMARY_WRITE =
  /(?:[A-Za-z_$][\w$]*|\))\.productReviewSummary\.(?:create|createMany|update|updateMany|upsert|delete|deleteMany)\s*\(/g;
const RAW_SQL_WRITE =
  /(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+"?(?:review|product_review_summary)"?(?=[\s(])/i;

/** Textul unui apel, de la paranteza deschisă până la cea care o închide (echilibrat, fără a ține cont de șiruri complicate). */
function callBody(content: string, openIndex: number): string {
  let depth = 0;
  for (let i = openIndex; i < content.length; i += 1) {
    const char = content[i];
    if (char === "(") depth += 1;
    else if (char === ")") {
      depth -= 1;
      if (depth === 0) return content.slice(openIndex, i + 1);
    }
  }
  return content.slice(openIndex);
}

/** Obiectul de după `data:` dintr-un apel (primul nivel de acolade). */
function dataBlock(call: string): string {
  const start = call.search(/\bdata\s*:\s*\{/);
  if (start < 0) return "";
  const open = call.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < call.length; i += 1) {
    if (call[i] === "{") depth += 1;
    else if (call[i] === "}") {
      depth -= 1;
      if (depth === 0) return call.slice(open, i + 1);
    }
  }
  return call.slice(open);
}

/** Cheia `status` la primul nivel al unui obiect de date (nu în `where`, nu în obiecte imbricate). */
function hasTopLevelStatus(block: string): boolean {
  let depth = 0;
  for (let i = 0; i < block.length; i += 1) {
    const char = block[i];
    if (char === "{") depth += 1;
    else if (char === "}") depth -= 1;
    else if (
      depth === 1 &&
      /^statuss*[:,}]/.test(block.slice(i, i + 12)) &&
      /[^w$]/.test(block[i - 1] ?? " ")
    ) {
      return true;
    }
  }
  return false;
}

export function findReviewWriteViolations(files: readonly SourceFile[]): string[] {
  const problems: string[] = [];
  for (const file of files) {
    for (const match of file.content.matchAll(REVIEW_WRITE)) {
      const call = callBody(file.content, match.index + match[0].length - 1);
      if (!REVIEW_WRITERS.includes(file.path)) {
        problems.push(
          `${file.path}: scriere directă în review (${match[0].trim()}) în afara serviciilor recenziilor`,
        );
        continue;
      }
      if (file.path !== TRANSITION && hasTopLevelStatus(dataBlock(call))) {
        problems.push(
          `${file.path}: «status» în datele unei scrieri de recenzie; doar mașina de stări îl schimbă`,
        );
      }
    }
    for (const match of file.content.matchAll(SUMMARY_WRITE)) {
      if (file.path !== SUMMARY) {
        problems.push(
          `${file.path}: scriere în product_review_summary (${match[0].trim()}) în afara review-summary.ts`,
        );
      }
    }
    if (RAW_SQL_WRITE.test(file.content) && file.path !== SUMMARY) {
      problems.push(`${file.path}: SQL brut care scrie în review sau product_review_summary`);
    }
  }
  return problems;
}

function walk(dir: string, out: SourceFile[]): void {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".") || name === "generated") continue;
    const full = join(dir, name);
    const stat = statSync(full);
    if (stat.isDirectory()) walk(full, out);
    else if (/\.(?:ts|tsx|mts)$/.test(name) && !/\.(?:test|spec|e2e)\.tsx?$/.test(name)) {
      out.push({
        path: relative(root, full).split(sep).join("/"),
        content: readFileSync(full, "utf8"),
      });
    }
  }
}

function sources(): SourceFile[] {
  const files: SourceFile[] = [];
  for (const dir of ["apps/web/src", "packages", "scripts"]) walk(join(root, dir), files);
  // fixture-urile de test din `test-utils` pot crea recenzii aprobate prin mașina de stări; nu fac parte din cod de producție
  // și suportul testelor E2E (`packages/core/test`), care scrie direct în bază ca să pregătească sau să curețe date de test
  return files.filter(
    (file) => !file.path.includes("/test-utils/") && !file.path.includes("/test/"),
  );
}

describe("recenzii: scrieri doar prin serviciile lor", () => {
  it("codul real respectă regulile", () => {
    expect(findReviewWriteViolations(sources())).toEqual([]);
  });

  it("scrie `status` în afara mașinii de stări: prins", () => {
    const bad = findReviewWriteViolations([
      {
        path: "packages/core/src/reviews/review-service.ts",
        content: `await tx.review.update({ where: { id }, data: { status: "approved" } });`,
      },
    ]);
    expect(bad).toHaveLength(1);
    expect(bad[0]).toContain("mașina de stări");
  });

  it("`status` în `where` sau în alt obiect nu e o scriere de stare", () => {
    expect(
      findReviewWriteViolations([
        {
          path: "packages/core/src/reviews/review-service.ts",
          content: `await tx.review.updateMany({ where: { id, status: "approved" }, data: { body: x } });`,
        },
        {
          path: "packages/core/src/reviews/review-admin.ts",
          content: `await tx.review.update({ where: { id }, data: { reply: { status: 1 } } });`,
        },
      ]),
    ).toEqual([]);
  });

  it("mașina de stări are voie să scrie `status`", () => {
    expect(
      findReviewWriteViolations([
        {
          path: TRANSITION,
          content: `await tx.review.update({ where: { id }, data: { status: "pending" } });`,
        },
      ]),
    ).toEqual([]);
  });

  it("scriere din altă parte (acțiune, rută, componentă): prinsă", () => {
    const bad = findReviewWriteViolations([
      {
        path: "apps/web/src/app/(admin)/admin/marketing/recenzii/actions.ts",
        content: `await getDb().review.delete({ where: { id } });`,
      },
    ]);
    expect(bad).toHaveLength(1);
    expect(bad[0]).toContain("în afara serviciilor recenziilor");
  });

  it("sumarul se scrie doar în review-summary.ts", () => {
    expect(
      findReviewWriteViolations([
        {
          path: SUMMARY,
          content: `await tx.productReviewSummary.upsert({ where: { productId }, create: x, update: y });`,
        },
      ]),
    ).toEqual([]);
    expect(
      findReviewWriteViolations([
        {
          path: "packages/core/src/reviews/review-service.ts",
          content: `await tx.productReviewSummary.update({ where: { productId }, data: { approvedCount: 1 } });`,
        },
      ]),
    ).toHaveLength(1);
  });

  it("SQL brut care scrie în tabelele recenziilor: prins; citirea nu", () => {
    expect(
      findReviewWriteViolations([
        {
          path: "packages/core/src/reviews/review-service.ts",
          content: 'await tx.$executeRaw`UPDATE "review" SET x = 1`;',
        },
      ]),
    ).toHaveLength(1);
    expect(
      findReviewWriteViolations([
        {
          path: "packages/core/src/reviews/review-service.ts",
          content: 'await tx.$queryRaw`SELECT * FROM "review"`;',
        },
      ]),
    ).toEqual([]);
  });
});
