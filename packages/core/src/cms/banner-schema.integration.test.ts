import { getDb } from "@ecom/db";
import { afterAll, describe, expect, it } from "vitest";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";

/**
 * Constrângerile tabelelor bannerelor (Faza 16c), pe Postgres real. Fiecare CHECK compus are cazurile «una setată, una
 * nulă» (un CHECK cu rezultat NULL trece). Datele sunt relative la ora curentă; fiecare caz are tranzacția lui anulată.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const uid = () => `b${Math.random().toString(36).slice(2, 12)}`;
const inDays = (days: number): Date => new Date(Date.now() + days * 86_400_000);

interface Row {
  name: string | null;
  placement: string | null;
  title: string | null;
  text: string | null;
  imageMediaId: string | null;
  imageMobileMediaId: string | null;
  imageAlt: string | null;
  href: string | null;
  tone: string | null;
  startsAt: Date | null;
  endsAt: Date | null;
  priority: number | null;
}

const campaign: Row = {
  name: "Campanie",
  placement: "home-top",
  title: "Reduceri de sezon",
  text: null,
  imageMediaId: null,
  imageMobileMediaId: null,
  imageAlt: null,
  href: null,
  tone: "brand",
  startsAt: null,
  endsAt: null,
  priority: 0,
};
const announcement: Row = {
  ...campaign,
  placement: "announcement",
  title: null,
  text: "Livrare gratuită",
};

const insert = (tx: TestTx, row: Row, id = uid()) =>
  tx.$executeRaw`INSERT INTO banner (id, name, placement, title, text, "imageMediaId", "imageMobileMediaId", "imageAlt",
      href, tone, "startsAt", "endsAt", priority, "updatedAt")
    VALUES (${id}, ${row.name}, ${row.placement}, ${row.title}, ${row.text}, ${row.imageMediaId},
      ${row.imageMobileMediaId}, ${row.imageAlt}, ${row.href}, ${row.tone}, ${row.startsAt}, ${row.endsAt},
      ${row.priority}, now())`;

const attempt = (row: Row) => inRolledBackTransaction(db, (tx) => insert(tx, row));
const accepts = (row: Row) => expect(attempt(row)).resolves.toBe(1);
const refuses = (row: Row, constraint: string | RegExp) =>
  expect(attempt(row), JSON.stringify(row)).rejects.toThrow(constraint);

describe("tabela banner", () => {
  it("acceptă un banner de campanie și un anunț", async () => {
    await accepts(campaign);
    await accepts(announcement);
  });

  it.each(["name", "placement", "tone", "priority"] as const)(
    "refuză «%s» NULL cu restul setate",
    async (column) => {
      await refuses({ ...campaign, [column]: null }, /null|banner/i);
    },
  );

  it("locul și tonul sunt din listă, iar prioritatea între 0 și 1000", async () => {
    for (const placement of ["announcement", "home-top", "category-top"]) {
      await accepts({ ...announcement, placement, title: "T" });
    }
    await refuses({ ...campaign, placement: "popup" }, "banner_placement_check");
    await refuses({ ...campaign, tone: "rosu" }, "banner_tone_check");
    await refuses({ ...campaign, priority: -1 }, "banner_priority_check");
    await refuses({ ...campaign, priority: 1001 }, "banner_priority_check");
    await accepts({ ...campaign, priority: 1000 });
  });

  it("anunțul cere text și n-are imagine; campania cere titlu", async () => {
    await refuses({ ...announcement, text: null, title: "T" }, "banner_content_check");
    await refuses({ ...campaign, title: null, text: "Text" }, "banner_content_check");
    await refuses({ ...announcement, imageMediaId: "m1", imageAlt: "a" }, "banner_content_check");
  });

  it("textele nu pot fi goale sau prea lungi", async () => {
    await refuses({ ...campaign, name: "  " }, "banner_lengths_check");
    await refuses({ ...campaign, name: "a".repeat(81) }, "banner_lengths_check");
    await refuses({ ...campaign, title: "" }, "banner_lengths_check");
    await refuses({ ...campaign, title: "a".repeat(121) }, "banner_lengths_check");
    await refuses({ ...campaign, text: "" }, "banner_lengths_check");
    await refuses({ ...campaign, text: "a".repeat(301) }, "banner_lengths_check");
  });

  it("legătura e o cale locală sau https://, fără spații sau marcaje", async () => {
    for (const href of ["/magazin", "/", "https://exemplu.test/x"]) {
      await accepts({ ...campaign, href });
    }
    for (const href of [
      "",
      "magazin",
      "//alt.test",
      "http://x.test",
      "javascript:alert(1)",
      "https://",
      "/a b",
      '/a"b',
      "/a<b",
      "/a\\b",
    ]) {
      await refuses({ ...campaign, href }, "banner_href_check");
    }
  });

  it("imaginea și textul alternativ vin împreună; imaginea de telefon cere imaginea", async () => {
    await accepts({ ...campaign, imageMediaId: "m1", imageAlt: "O piscină" });
    await accepts({
      ...campaign,
      imageMediaId: "m1",
      imageAlt: "O piscină",
      imageMobileMediaId: "m2",
    });
    await refuses({ ...campaign, imageMediaId: "m1", imageAlt: null }, "banner_image_check");
    await refuses(
      { ...campaign, imageMediaId: null, imageAlt: "Fără imagine" },
      "banner_image_check",
    );
    await refuses({ ...campaign, imageMediaId: "m1", imageAlt: "   " }, "banner_image_check");
    await refuses({ ...campaign, imageMobileMediaId: "m2" }, "banner_image_check");
  });

  it("intervalul: oricare capăt poate lipsi; când sunt amândouă, sfârșitul e după început", async () => {
    await accepts({ ...campaign, startsAt: inDays(1), endsAt: null });
    await accepts({ ...campaign, startsAt: null, endsAt: inDays(1) });
    await accepts({ ...campaign, startsAt: inDays(1), endsAt: inDays(2) });
    const moment = inDays(3);
    await refuses({ ...campaign, startsAt: moment, endsAt: moment }, "banner_interval_check");
    await refuses({ ...campaign, startsAt: inDays(2), endsAt: inDays(1) }, "banner_interval_check");
  });

  it("un fișier folosit într-un banner nu se poate șterge din bază; ștergerea bannerului îl eliberează", async () => {
    const withBanner = async (tx: TestTx) => {
      const file = await tx.media.create({
        data: {
          mime: "image/jpeg",
          sizeBytes: 5,
          checksum: uid(),
          originalName: "p.jpg",
          storageKey: `public/media/${uid()}/original.jpg`,
        },
      });
      const id = uid();
      await insert(tx, { ...campaign, imageMediaId: file.id, imageAlt: "a" }, id);
      await tx.bannerMedia.create({ data: { bannerId: id, mediaId: file.id } });
      return { file, id };
    };
    await expect(
      inRolledBackTransaction(db, async (tx) => {
        const { file } = await withBanner(tx);
        await tx.media.delete({ where: { id: file.id } });
      }),
    ).rejects.toThrow(/banner_media_mediaId_fkey|Foreign key|violates/i);
    await expect(
      inRolledBackTransaction(db, async (tx) => {
        const { file, id } = await withBanner(tx);
        await tx.banner.delete({ where: { id } });
        await tx.media.delete({ where: { id: file.id } });
        return tx.bannerMedia.count({ where: { bannerId: id } });
      }),
    ).resolves.toBe(0);
  });
});
