import { getDb } from "@ecom/db";
import { afterAll, describe, expect, it } from "vitest";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";

/**
 * Constrângerile tabelelor portofoliului (mini-faza `lucrari`) și lărgirea `slug_redirect_kind_check` cu «portfolio».
 * Datele sunt relative la ora curentă; fiecare caz are tranzacția lui anulată.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const uid = () => `p${Math.random().toString(36).slice(2, 12)}`;
const yesterday = (): Date => new Date(Date.now() - 86_400_000);

interface Work {
  slug: string | null;
  title: string | null;
  locality: string | null;
  duration: string | null;
  ctaText: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  clientRequest: string | null;
  coverMediaId: string | null;
  coverAlt: string | null;
  beforeMediaId: string | null;
  beforeAlt: string | null;
  afterMediaId: string | null;
  afterAlt: string | null;
  gallery: string;
  steps: string;
  equipment: string;
  faq: string;
  status: string | null;
  publishedAt: Date | null;
}

const draft = (over: Partial<Work> = {}): Work => ({
  slug: `lucrare-${uid()}`,
  title: "Piscină în curte",
  locality: null,
  duration: null,
  ctaText: null,
  seoTitle: null,
  seoDescription: null,
  clientRequest: null,
  coverMediaId: null,
  coverAlt: null,
  beforeMediaId: null,
  beforeAlt: null,
  afterMediaId: null,
  afterAlt: null,
  gallery: "[]",
  steps: "[]",
  equipment: "[]",
  faq: "[]",
  status: "draft",
  publishedAt: null,
  ...over,
});

const published = (over: Partial<Work> = {}): Work =>
  draft({
    status: "published",
    publishedAt: yesterday(),
    coverMediaId: "m1",
    coverAlt: "O piscină",
    ...over,
  });

const insert = (tx: TestTx, work: Work) =>
  tx.$executeRaw`INSERT INTO portfolio_work (id, slug, title, locality, duration, "ctaText", "seoTitle",
      "seoDescription", "clientRequest", "coverMediaId", "coverAlt", "beforeMediaId", "beforeAlt",
      "afterMediaId", "afterAlt", gallery, steps, equipment, faq, status, "publishedAt", "updatedAt")
    VALUES (${uid()}, ${work.slug}, ${work.title}, ${work.locality}, ${work.duration}, ${work.ctaText},
      ${work.seoTitle}, ${work.seoDescription}, ${work.clientRequest}, ${work.coverMediaId}, ${work.coverAlt},
      ${work.beforeMediaId}, ${work.beforeAlt}, ${work.afterMediaId}, ${work.afterAlt}, ${work.gallery}::jsonb,
      ${work.steps}::jsonb, ${work.equipment}::jsonb, ${work.faq}::jsonb, ${work.status}, ${work.publishedAt},
      now())`;

const attempt = (work: Work) => inRolledBackTransaction(db, (tx) => insert(tx, work));
const accepts = (work: Work) => expect(attempt(work)).resolves.toBe(1);
const refuses = (work: Work, constraint: string | RegExp) =>
  expect(attempt(work), JSON.stringify(work)).rejects.toThrow(constraint);

const pair = {
  beforeMediaId: "m2",
  beforeAlt: "Înainte",
  afterMediaId: "m3",
  afterAlt: "După",
};

describe("tabela portfolio_work", () => {
  it("acceptă o ciornă goală, o publicată și una cu «înainte / după»", async () => {
    await accepts(draft());
    await accepts(published());
    await accepts(published(pair));
  });

  it.each(["slug", "title", "status"] as const)("refuză «%s» NULL", async (column) => {
    await refuses(draft({ [column]: null }), /null|portfolio_work/i);
  });

  it("publicata cere data și fotografia principală; ciorna n-are dată", async () => {
    await refuses(draft({ status: "arhivat" }), /portfolio_work_(status|publish)_check/);
    await refuses(draft({ publishedAt: yesterday() }), "portfolio_work_publish_check");
    await refuses(published({ publishedAt: null }), "portfolio_work_publish_check");
    await refuses(
      published({ coverMediaId: null, coverAlt: null }),
      "portfolio_work_publish_check",
    );
  });

  it("fotografia principală și textul ei: «una setată, una nulă» se refuză", async () => {
    await refuses(draft({ coverMediaId: "m1" }), "portfolio_work_cover_check");
    await refuses(draft({ coverAlt: "Text" }), "portfolio_work_cover_check");
    await refuses(draft({ coverMediaId: "m1", coverAlt: "  " }), "portfolio_work_cover_check");
  });

  it.each(["beforeMediaId", "beforeAlt", "afterMediaId", "afterAlt"] as const)(
    "perechea «înainte / după» fără «%s» se refuză",
    async (column) => {
      await refuses(draft({ ...pair, [column]: null }), "portfolio_work_before_after_check");
    },
  );

  it.each(["beforeMediaId", "beforeAlt", "afterMediaId", "afterAlt"] as const)(
    "perechea «înainte / după» doar cu «%s» se refuză",
    async (column) => {
      await refuses(draft({ [column]: pair[column] }), "portfolio_work_before_after_check");
    },
  );

  it("adresa, lungimile, textele goale și listele care nu sunt liste", async () => {
    for (const slug of ["", "Cu Spații", "-a", "a-", "a--b", "ă", "a".repeat(81)]) {
      await refuses(draft({ slug }), "portfolio_work_slug_check");
    }
    await refuses(draft({ title: "  " }), "portfolio_work_lengths_check");
    await refuses(draft({ title: "a".repeat(201) }), "portfolio_work_lengths_check");
    for (const column of ["locality", "duration", "ctaText", "seoTitle"] as const) {
      await refuses(draft({ [column]: " " }), "portfolio_work_lengths_check");
    }
    await refuses(draft({ clientRequest: "" }), "portfolio_work_texts_check");
    for (const column of ["gallery", "steps", "equipment", "faq"] as const) {
      await refuses(draft({ [column]: "{}" }), "portfolio_work_lists_check");
    }
  });

  it("adresa e unică", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await insert(tx, draft({ slug: "aceeasi-adresa" }));
      await expect(insert(tx, draft({ slug: "aceeasi-adresa" }))).rejects.toThrow(/slug/);
    });
  });
});

describe("tabela portfolio_type", () => {
  const type = (tx: TestTx, name: string, slug: string) =>
    tx.$executeRaw`INSERT INTO portfolio_type (id, slug, name, "updatedAt")
      VALUES (${uid()}, ${slug}, ${name}, now())`;

  it("numele nu poate fi gol și e unic fără diferență de majuscule", async () => {
    await expect(inRolledBackTransaction(db, (tx) => type(tx, "  ", uid()))).rejects.toThrow(
      "portfolio_type_name_check",
    );
    await inRolledBackTransaction(db, async (tx) => {
      const name = `Saune ${uid()}`;
      await type(tx, name, uid());
      await expect(type(tx, name.toUpperCase(), uid())).rejects.toThrow(/name/);
    });
  });

  it("un tip folosit de o lucrare nu se poate șterge (FK Restrict)", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const row = await tx.portfolioType.create({ data: { name: `Tip ${uid()}`, slug: uid() } });
      await tx.portfolioWork.create({ data: { slug: uid(), title: "Lucrare", typeId: row.id } });
      await expect(tx.portfolioType.delete({ where: { id: row.id } })).rejects.toThrow(
        /constraint|restrict|foreign/i,
      );
    });
  });
});

describe("istoricul adreselor", () => {
  it("primește și lucrările; alte tipuri rămân refuzate", async () => {
    const add = (kind: string) =>
      inRolledBackTransaction(db, (tx) =>
        tx.slugRedirect.create({ data: { kind, oldKey: uid(), targetId: uid() } }),
      );
    await expect(add("portfolio")).resolves.toMatchObject({ kind: "portfolio" });
    await expect(add("lucrare")).rejects.toThrow(/slug_redirect_kind_check/);
  });
});
