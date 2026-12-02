import { getDb } from "@ecom/db";
import { afterAll, describe, expect, it } from "vitest";
import { cmsWorld, uid } from "../test-utils/cms-fixtures";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { resolveTargets, searchTargetOptions, targetKey } from "./menu-targets";

/** Țintele de meniu spre blog (Faza 16c): se desenează doar cu flag-ul `blog` pornit și cu ținta publicată. */
const db = getDb();
afterAll(() => db.$disconnect());

const flag = (tx: TestTx, enabled: boolean) =>
  tx.featureFlag.upsert({
    where: { key: "blog" },
    create: { key: "blog", enabled },
    update: { enabled },
  });

describe("legăturile de meniu spre blog", () => {
  it("articolul publicat sau programat ajuns la termen are adresă; ciorna și viitorul nu; flag oprit ascunde tot", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await cmsWorld(tx);
      const post = (over: object) =>
        tx.blogPost.create({
          data: { slug: `m-${uid()}`, title: `Meniu ${uid()}`, authorName: "R", ...over },
        });
      const hour = 3_600_000;
      const live = await post({ status: "published", publishedAt: new Date(Date.now() - hour) });
      const due = await post({ status: "scheduled", publishAt: new Date(Date.now() - hour) });
      const future = await post({ status: "scheduled", publishAt: new Date(Date.now() + hour) });
      const draft = await post({});
      const category = await tx.blogCategory.create({
        data: { slug: `c-${uid()}`, name: "Meniu" },
      });
      const refs = [
        ...[live, due, future, draft].map((p) => ({
          linkType: "blogPost" as const,
          targetId: p.id,
        })),
        { linkType: "blogCategory" as const, targetId: category.id },
      ];
      const hrefs = async () => {
        const out = await resolveTargets(tx, refs);
        return refs.map((ref) => out.get(targetKey(ref))?.href ?? null);
      };
      await flag(tx, true);
      expect(await hrefs()).toEqual([
        `/blog/${live.slug}`,
        `/blog/${due.slug}`,
        null,
        null,
        `/blog/categorie/${category.slug}`,
      ]);
      const found = await searchTargetOptions(tx, "blogPost", "Meniu");
      expect(found.map((o) => o.id).sort()).toEqual([live.id, due.id].sort());
      await flag(tx, false);
      expect(await hrefs()).toEqual([null, null, null, null, null]);
      expect(await searchTargetOptions(tx, "blogPost", "Meniu")).toEqual([]);
      expect(await searchTargetOptions(tx, "blogCategory", "Meniu")).toEqual([]);
    });
  });
});
