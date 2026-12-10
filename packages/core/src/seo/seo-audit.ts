import type { Prisma, PrismaClient } from "@ecom/db";
import { richTextToPlain } from "../catalog/rich-text/plain-text";
import { HOME_PAGE_KEY, type MenuLinkType } from "../cms/constants";
import { resolveTargets } from "../cms/menu-targets";
import { isReservedPageSlug } from "../cms/page-slug";
import { assertCan, type PermissionSubject } from "../rbac/can";

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * Auditul SEO intern (Faza 17d): probleme găsite în datele magazinului, calculate DIN BAZA DE DATE, fără cereri externe și fără
 * crawling. Citirea cere `marketing.read`; nimic nu se scrie (nici măcar un cache). Fiecare verificare citește cel mult
 * `maxRowsPerCheck` rânduri, iar tot calculul are un buget de timp: ce nu încape se sare și rezultatul o spune (`truncated`,
 * `skipped`), ca pagina să nu rămână blocată pe un catalog mare. Rândurile conțin doar identificatorul, numele și un detaliu scurt:
 * niciun preț, cost, email sau altă dată personală.
 */

export const AUDIT_ISSUE_TYPES = [
  "no_seo_title",
  "no_seo_description",
  "duplicate_seo_title",
  "duplicate_seo_description",
  "image_no_alt",
  "no_description",
  "short_description",
  "category_no_text",
  "noindex_page",
  "broken_link",
  "long_url",
] as const;
export type AuditIssueType = (typeof AUDIT_ISSUE_TYPES)[number];

export const AUDIT_ENTITY_KINDS = [
  "product",
  "category",
  "page",
  "banner",
  "post",
  "faq",
  "menuItem",
] as const;
export type AuditEntityKind = (typeof AUDIT_ENTITY_KINDS)[number];

export interface AuditIssue {
  type: AuditIssueType;
  entityKind: AuditEntityKind;
  entityId: string;
  entityLabel: string;
  /** Un detaliu scurt: adresa ruptă, valoarea duplicată, lungimea adresei. */
  detail: string;
}

export const AUDIT_PAGE_SIZE = 50;
/** O descriere de produs mai scurtă de atât (text simplu, fără etichete) e «foarte scurtă». */
export const SHORT_DESCRIPTION_CHARS = 80;
/** O adresă (slug de produs sau cale de categorie) mai lungă de atât e «lungă». */
export const LONG_URL_CHARS = 60;
const DEFAULT_MAX_ROWS = 5_000;
const DEFAULT_TIME_BUDGET_MS = 8_000;
const LABEL_MAX = 90;

export interface SeoAuditDeps {
  db: Db;
  now?: () => Date;
  /** Ceasul în milisecunde, pentru bugetul de timp (injectat în teste). */
  clock?: () => number;
  maxRowsPerCheck?: number;
  timeBudgetMs?: number;
}

export interface AuditOptions {
  type?: string | undefined;
  page?: number | undefined;
  pageSize?: number | undefined;
}

export interface AuditResult {
  generatedAt: Date;
  items: AuditIssue[];
  /** Problemele din filtrul curent (sau toate). */
  total: number;
  page: number;
  pageCount: number;
  /** Tipul filtrat (`null` = toate). */
  type: AuditIssueType | null;
  counts: Record<AuditIssueType, number>;
  /** O verificare a atins limita de rânduri sau de timp: numerele sunt cel puțin cele afișate. */
  truncated: boolean;
  /** Verificările sărite din lipsă de timp. */
  skipped: AuditIssueType[];
}

const isIssueType = (value: unknown): value is AuditIssueType =>
  typeof value === "string" && (AUDIT_ISSUE_TYPES as readonly string[]).includes(value);

const clip = (text: string): string =>
  text.length > LABEL_MAX ? `${text.slice(0, LABEL_MAX - 1).trimEnd()}…` : text;
const blank = (value: string | null | undefined): boolean => (value ?? "").trim() === "";
const norm = (value: string): string => value.trim().toLowerCase();

// ------------------------------------------------------------------ adrese interne

/** Adresa fără interogare și fără fragment; `null` dacă nu e o cale internă («/…», nu «//…»). */
function internalPath(raw: string): string | null {
  const value = raw.trim();
  if (!/^\/(?![/\s])/.test(value)) return null;
  const path = (value.split(/[?#]/)[0] ?? "").replace(/\/+$/, "") || "/";
  return /^\/[A-Za-z0-9\-_./%]*$/.test(path) ? path : null;
}

/**
 * Căile interne dintr-un text HTML (valorile `href`) sau dintr-un JSON (orice șir care e o cale internă, la orice adâncime);
 * fără duplicate, în ordinea întâlnirii. Adresele externe, `mailto:`, `tel:` și ancorele nu contează.
 */
export function extractInternalPaths(source: string | unknown): string[] {
  const found: string[] = [];
  const add = (raw: string) => {
    const path = internalPath(raw);
    if (path !== null && !found.includes(path)) found.push(path);
  };
  const walk = (value: unknown) => {
    if (typeof value === "string") {
      add(value);
      for (const m of value.matchAll(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
        add((m[1] ?? m[2]) as string);
      }
    } else if (Array.isArray(value)) value.forEach(walk);
    else if (value !== null && typeof value === "object") Object.values(value).forEach(walk);
  };
  if (typeof source === "string") {
    for (const m of source.matchAll(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
      add((m[1] ?? m[2]) as string);
    }
  } else walk(source);
  return found;
}

// ------------------------------------------------------------------ serviciu

interface Collector {
  issues: AuditIssue[];
  truncated: boolean;
}

interface LinkRef {
  kind: AuditEntityKind;
  id: string;
  label: string;
  path: string;
}

export class SeoAuditService {
  private readonly db: Db;
  private readonly now: () => Date;
  private readonly clock: () => number;
  private readonly maxRows: number;
  private readonly budgetMs: number;

  constructor(deps: SeoAuditDeps) {
    this.db = deps.db;
    this.now = deps.now ?? (() => new Date());
    this.clock = deps.clock ?? (() => Date.now());
    this.maxRows = deps.maxRowsPerCheck ?? DEFAULT_MAX_ROWS;
    this.budgetMs = deps.timeBudgetMs ?? DEFAULT_TIME_BUDGET_MS;
  }

  async run(subject: PermissionSubject | null, options: AuditOptions): Promise<AuditResult> {
    assertCan(subject, "marketing.read");
    const started = this.clock();
    const collector: Collector = { issues: [], truncated: false };
    const skipped: AuditIssueType[] = [];
    const checks: [readonly AuditIssueType[], (c: Collector) => Promise<void>][] = [
      [
        [
          "no_seo_title",
          "no_seo_description",
          "duplicate_seo_title",
          "duplicate_seo_description",
          "no_description",
          "short_description",
          "long_url",
        ],
        (c) => this.productChecks(c),
      ],
      [["image_no_alt"], (c) => this.imageChecks(c)],
      [["category_no_text"], (c) => this.categoryChecks(c)],
      [["noindex_page"], (c) => this.noindexChecks(c)],
      [["broken_link"], (c) => this.linkChecks(c)],
    ];
    for (const [types, check] of checks) {
      if (this.clock() - started > this.budgetMs) {
        skipped.push(...types);
        continue;
      }
      await check(collector);
    }

    const counts = Object.fromEntries(AUDIT_ISSUE_TYPES.map((t) => [t, 0])) as Record<
      AuditIssueType,
      number
    >;
    for (const issue of collector.issues) counts[issue.type] += 1;

    const type = isIssueType(options.type) ? options.type : null;
    const rows = collector.issues
      .filter((issue) => type === null || issue.type === type)
      .sort(
        (a, b) =>
          AUDIT_ISSUE_TYPES.indexOf(a.type) - AUDIT_ISSUE_TYPES.indexOf(b.type) ||
          a.entityLabel.localeCompare(b.entityLabel, "ro") ||
          a.entityId.localeCompare(b.entityId),
      );
    const size =
      Number.isInteger(options.pageSize) && (options.pageSize ?? 0) > 0
        ? (options.pageSize as number)
        : AUDIT_PAGE_SIZE;
    const pageCount = Math.max(1, Math.ceil(rows.length / size));
    const requested =
      Number.isInteger(options.page) && (options.page ?? 0) >= 1 ? (options.page as number) : 1;
    const page = Math.min(requested, pageCount);
    return {
      generatedAt: this.now(),
      items: rows.slice((page - 1) * size, page * size),
      total: rows.length,
      page,
      pageCount,
      type,
      counts,
      truncated: collector.truncated || skipped.length > 0,
      skipped,
    };
  }

  // ---------------------------------------------------------------- produse

  private async productChecks(c: Collector): Promise<void> {
    const rows = await this.db.product.findMany({
      where: { status: "active", deletedAt: null },
      orderBy: { id: "asc" },
      take: this.maxRows,
      select: {
        id: true,
        slug: true,
        title: true,
        seoTitle: true,
        seoDescription: true,
        description: true,
      },
    });
    if (rows.length >= this.maxRows) c.truncated = true;
    const issue = (type: AuditIssueType, row: { id: string; title: string }, detail = ""): void => {
      c.issues.push({
        type,
        entityKind: "product",
        entityId: row.id,
        entityLabel: clip(row.title),
        detail,
      });
    };
    const titles = new Map<string, typeof rows>();
    const descriptions = new Map<string, typeof rows>();
    for (const row of rows) {
      if (blank(row.seoTitle)) issue("no_seo_title", row);
      else
        titles.set(norm(row.seoTitle as string), [
          ...(titles.get(norm(row.seoTitle as string)) ?? []),
          row,
        ]);
      if (blank(row.seoDescription)) issue("no_seo_description", row);
      else {
        const key = norm(row.seoDescription as string);
        descriptions.set(key, [...(descriptions.get(key) ?? []), row]);
      }
      const plain = richTextToPlain(row.description).trim();
      if (plain === "") issue("no_description", row);
      else if ([...plain].length < SHORT_DESCRIPTION_CHARS) issue("short_description", row, plain);
      if (row.slug.length > LONG_URL_CHARS) issue("long_url", row, String(row.slug.length));
    }
    for (const group of titles.values()) {
      if (group.length > 1)
        for (const row of group) issue("duplicate_seo_title", row, clip(row.seoTitle as string));
    }
    for (const group of descriptions.values()) {
      if (group.length > 1)
        for (const row of group) {
          issue("duplicate_seo_description", row, clip(row.seoDescription as string));
        }
    }
  }

  // ---------------------------------------------------------------- imagini

  /**
   * Imagini fără text alternativ în biblioteca media: ale produselor și ale categoriilor. Bannerele și coperțile articolelor nu
   * pot lipsi de text alternativ (baza de date îl cere la salvare), deci nu se verifică. O imagine de produs fără text propriu
   * primește totuși numele produsului ca text în pagină, dar tot e de completat.
   */
  private async imageChecks(c: Collector): Promise<void> {
    const take = this.maxRows;
    const [products, categories] = await Promise.all([
      this.db.productMedia.findMany({
        where: { product: { status: "active", deletedAt: null }, media: { alt: "" } },
        orderBy: { id: "asc" },
        take,
        select: { product: { select: { id: true, title: true } } },
      }),
      this.db.category.findMany({
        where: { imageMediaId: { not: null }, imageMedia: { alt: "" } },
        orderBy: { id: "asc" },
        take,
        select: { id: true, name: true },
      }),
    ]);
    if (products.length >= take || categories.length >= take) c.truncated = true;
    const seen = new Set<string>();
    const add = (kind: AuditEntityKind, id: string, label: string) => {
      if (seen.has(`${kind}:${id}`)) return;
      seen.add(`${kind}:${id}`);
      c.issues.push({
        type: "image_no_alt",
        entityKind: kind,
        entityId: id,
        entityLabel: clip(label),
        detail: "",
      });
    };
    for (const row of products) add("product", row.product.id, row.product.title);
    for (const row of categories) add("category", row.id, row.name);
  }

  // ---------------------------------------------------------------- categorii

  private async categoryChecks(c: Collector): Promise<void> {
    const rows = await this.db.category.findMany({
      orderBy: { path: "asc" },
      take: this.maxRows,
      select: { id: true, name: true, path: true, description: true },
    });
    if (rows.length >= this.maxRows) c.truncated = true;
    for (const row of rows) {
      const base = {
        entityKind: "category" as const,
        entityId: row.id,
        entityLabel: clip(row.name),
      };
      if (blank(row.description)) c.issues.push({ ...base, type: "category_no_text", detail: "" });
      if (row.path.length > LONG_URL_CHARS) {
        c.issues.push({ ...base, type: "long_url", detail: String(row.path.length) });
      }
    }
  }

  // ---------------------------------------------------------------- noindex

  private async noindexChecks(c: Collector): Promise<void> {
    const take = this.maxRows;
    const [pages, posts] = await Promise.all([
      this.db.page.findMany({
        where: { status: "published", publishedNoindex: true },
        orderBy: { id: "asc" },
        take,
        select: { id: true, title: true },
      }),
      this.db.blogPost.findMany({
        where: { status: { in: ["published", "scheduled"] }, noindex: true },
        orderBy: { id: "asc" },
        take,
        select: { id: true, title: true },
      }),
    ]);
    if (pages.length >= take || posts.length >= take) c.truncated = true;
    for (const row of pages) {
      c.issues.push({
        type: "noindex_page",
        entityKind: "page",
        entityId: row.id,
        entityLabel: clip(row.title),
        detail: "",
      });
    }
    for (const row of posts) {
      c.issues.push({
        type: "noindex_page",
        entityKind: "post",
        entityId: row.id,
        entityLabel: clip(row.title),
        detail: "",
      });
    }
  }

  // ---------------------------------------------------------------- linkuri interne rupte

  private async linkChecks(c: Collector): Promise<void> {
    const take = this.maxRows;
    const [items, banners, posts, faqs, pages] = await Promise.all([
      this.db.menuItem.findMany({
        orderBy: { id: "asc" },
        take,
        select: { id: true, label: true, linkType: true, targetId: true, url: true },
      }),
      this.db.banner.findMany({
        where: { href: { not: null } },
        orderBy: { id: "asc" },
        take,
        select: { id: true, name: true, href: true },
      }),
      this.db.blogPost.findMany({
        where: { status: { in: ["published", "scheduled"] }, content: { not: null } },
        orderBy: { id: "asc" },
        take,
        select: { id: true, title: true, content: true },
      }),
      this.db.faq.findMany({
        where: { status: "published" },
        orderBy: { id: "asc" },
        take,
        select: { id: true, question: true, answer: true },
      }),
      this.db.page.findMany({
        where: { status: "published" },
        orderBy: { id: "asc" },
        take,
        select: { id: true, title: true, publishedContent: true },
      }),
    ]);
    if ([items, banners, posts, faqs, pages].some((list) => list.length >= take))
      c.truncated = true;

    const refs: LinkRef[] = [];
    const push = (kind: AuditEntityKind, id: string, label: string, paths: readonly string[]) => {
      for (const path of paths) refs.push({ kind, id, label: clip(label), path });
    };
    for (const row of banners)
      push("banner", row.id, row.name, extractInternalPaths(`href="${row.href ?? ""}"`));
    for (const row of posts)
      push("post", row.id, row.title, extractInternalPaths(row.content ?? ""));
    for (const row of faqs) push("faq", row.id, row.question, extractInternalPaths(row.answer));
    for (const row of pages)
      push("page", row.id, row.title, extractInternalPaths(row.publishedContent));

    // elementele de meniu: ținta din baza de date (ștearsă sau ascunsă = ruptă) sau adresa scrisă
    const entityItems = items.filter((row) => row.linkType !== "url" && row.targetId !== null);
    const targets = await resolveTargets(
      this.db,
      entityItems.map((row) => ({
        linkType: row.linkType as MenuLinkType,
        targetId: row.targetId as string,
      })),
    );
    for (const row of items) {
      if (row.linkType === "url") {
        push("menuItem", row.id, row.label, extractInternalPaths(`href="${row.url ?? ""}"`));
        continue;
      }
      const target = targets.get(`${row.linkType}:${row.targetId ?? ""}`);
      if (target === undefined || target.href === null) {
        c.issues.push({
          type: "broken_link",
          entityKind: "menuItem",
          entityId: row.id,
          entityLabel: clip(row.label),
          detail: target === undefined ? "ținta nu mai există" : "ținta nu se vede în magazin",
        });
      }
    }

    const working = await this.workingPaths([...new Set(refs.map((ref) => ref.path))]);
    for (const ref of refs) {
      if (working.has(ref.path)) continue;
      c.issues.push({
        type: "broken_link",
        entityKind: ref.kind,
        entityId: ref.id,
        entityLabel: ref.label,
        detail: ref.path,
      });
    }
  }

  /**
   * Care dintre căile date duc la o pagină care există și se vede. Doar cele pe care le putem judeca: `/produs/…`, `/categorie/…`,
   * `/brand/…`, `/colectie/…`, `/blog/…` și paginile de conținut de nivel superior; orice altă cale (rute ale aplicației, adrese
   * cu mai multe segmente necunoscute) se consideră bună.
   */
  private async workingPaths(paths: readonly string[]): Promise<Set<string>> {
    const ok = new Set<string>();
    const wanted = {
      product: [] as [string, string][],
      category: [] as [string, string][],
      brand: [] as [string, string][],
      collection: [] as [string, string][],
      post: [] as [string, string][],
      blogCategory: [] as [string, string][],
      page: [] as [string, string][],
    };
    for (const path of paths) {
      const [, first, ...rest] = path.split("/") as [string, string | undefined, ...string[]];
      const tail = decodeURIComponent(rest.join("/")).toLowerCase();
      if (first === "produs" && rest.length === 1) wanted.product.push([path, tail]);
      else if (first === "categorie" && rest.length >= 1) wanted.category.push([path, tail]);
      else if (first === "brand" && rest.length === 1) wanted.brand.push([path, tail]);
      else if (first === "colectie" && rest.length === 1) wanted.collection.push([path, tail]);
      else if (first === "blog" && rest.length === 1) wanted.post.push([path, tail]);
      else if (first === "blog" && rest[0] === "categorie" && rest.length === 2) {
        wanted.blogCategory.push([path, (rest[1] ?? "").toLowerCase()]);
      } else if (first !== undefined && first !== "" && rest.length === 0) {
        if (isReservedPageSlug(first)) ok.add(path);
        else wanted.page.push([path, first.toLowerCase()]);
      } else ok.add(path);
    }
    const keys = (list: [string, string][]) => [...new Set(list.map(([, key]) => key))];
    const mark = (list: [string, string][], existing: ReadonlySet<string>) => {
      for (const [path, key] of list) if (existing.has(key)) ok.add(path);
    };

    if (wanted.product.length > 0) {
      const [live, redirects] = await Promise.all([
        this.db.product.findMany({
          where: { slug: { in: keys(wanted.product) }, status: "active", deletedAt: null },
          select: { slug: true },
        }),
        this.db.slugRedirect.findMany({
          where: { kind: "product", oldKey: { in: keys(wanted.product) } },
          select: { oldKey: true, targetId: true },
        }),
      ]);
      const targetLive = new Set(
        (
          await this.db.product.findMany({
            where: {
              id: { in: redirects.map((r) => r.targetId) },
              status: "active",
              deletedAt: null,
            },
            select: { id: true },
          })
        ).map((p) => p.id),
      );
      mark(
        wanted.product,
        new Set([
          ...live.map((p) => p.slug),
          ...redirects.filter((r) => targetLive.has(r.targetId)).map((r) => r.oldKey),
        ]),
      );
    }
    if (wanted.category.length > 0) {
      const [live, redirects] = await Promise.all([
        this.db.category.findMany({
          where: { path: { in: keys(wanted.category) } },
          select: { path: true },
        }),
        this.db.slugRedirect.findMany({
          where: { kind: "category", oldKey: { in: keys(wanted.category) } },
          select: { oldKey: true },
        }),
      ]);
      mark(
        wanted.category,
        new Set([...live.map((r) => r.path), ...redirects.map((r) => r.oldKey)]),
      );
    }
    if (wanted.brand.length > 0) {
      const [live, redirects] = await Promise.all([
        this.db.brand.findMany({
          where: { slug: { in: keys(wanted.brand) } },
          select: { slug: true },
        }),
        this.db.slugRedirect.findMany({
          where: { kind: "brand", oldKey: { in: keys(wanted.brand) } },
          select: { oldKey: true },
        }),
      ]);
      mark(wanted.brand, new Set([...live.map((r) => r.slug), ...redirects.map((r) => r.oldKey)]));
    }
    if (wanted.collection.length > 0) {
      const live = await this.db.collection.findMany({
        where: { slug: { in: keys(wanted.collection) } },
        select: { slug: true },
      });
      mark(wanted.collection, new Set(live.map((r) => r.slug)));
    }
    if (wanted.post.length > 0 || wanted.blogCategory.length > 0) {
      const flag = await this.db.featureFlag.findUnique({
        where: { key: "blog" },
        select: { enabled: true },
      });
      if (flag?.enabled === true) {
        const at = this.now();
        const [posts, categories] = await Promise.all([
          this.db.blogPost.findMany({
            where: {
              slug: { in: keys(wanted.post) },
              OR: [{ status: "published" }, { status: "scheduled", publishAt: { lte: at } }],
            },
            select: { slug: true },
          }),
          this.db.blogCategory.findMany({
            where: { slug: { in: keys(wanted.blogCategory) } },
            select: { slug: true },
          }),
        ]);
        mark(wanted.post, new Set(posts.map((r) => r.slug)));
        mark(wanted.blogCategory, new Set(categories.map((r) => r.slug)));
      }
    }
    if (wanted.page.length > 0) {
      const live = await this.db.page.findMany({
        where: {
          status: "published",
          publishedSlug: { in: keys(wanted.page) },
          NOT: { key: HOME_PAGE_KEY },
        },
        select: { publishedSlug: true },
      });
      mark(wanted.page, new Set(live.flatMap((r) => (r.publishedSlug ? [r.publishedSlug] : []))));
    }
    return ok;
  }
}
