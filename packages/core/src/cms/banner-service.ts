import type { Prisma } from "@ecom/db";
import { getLogger } from "@ecom/shared";
import { z } from "zod";
import { inTx } from "../db-tx";
import { assertCan, type PermissionSubject } from "../rbac/can";
import {
  ANNOUNCEMENT_MAX_LENGTH,
  ANNOUNCEMENT_TONES,
  isSafeAnnouncementHref,
  type AnnouncementTone,
} from "../storefront/appearance";
import {
  BANNER_ALT_MAX,
  BANNER_NAME_MAX,
  BANNER_PLACEMENTS,
  BANNER_PRIORITY_MAX,
  BANNER_TEXT_MAX,
  BANNER_TITLE_MAX,
  bannerStatus,
  type BannerPlacement,
  type BannerStatus,
} from "./banner-rules";
import { CMS_TAG } from "./constants";
import { CmsError, cmsValidationError, type CmsIssue } from "./errors";
import type { CmsDeps } from "./page-service";
import { parseInput } from "./page-support";
import { formatStoreDateTime, parseStoreDateTime } from "./store-datetime";

/**
 * Bannerele programabile (Faza 16c): anunț sau banner de campanie. Citirea cere `content.read`, orice scriere cere
 * `content.write`, verificate AICI. Datele se scriu în ora magazinului și se păstrează în UTC. Imaginile sunt din
 * biblioteca media și legăturile lor se țin la zi la scriere. Jurnalul primește locul, starea și numele câmpurilor
 * schimbate, nu textele.
 */

export interface BannerDeps extends CmsDeps {
  /** Fusul orar al magazinului (`regional.timezone`). */
  getTimeZone: () => Promise<string>;
}

export interface BannerListItem {
  id: string;
  name: string;
  placement: BannerPlacement;
  priority: number;
  isActive: boolean;
  /** În ora magazinului; gol = fără limită. */
  startsAt: string;
  endsAt: string;
  status: BannerStatus;
}

export interface BannerEditorData extends BannerListItem {
  title: string;
  text: string;
  href: string;
  tone: AnnouncementTone;
  imageMediaId: string | null;
  imageMobileMediaId: string | null;
  imageAlt: string;
}

const plain = (max: number) =>
  z
    .string({ error: "Valoare invalidă." })
    .trim()
    .max(max, { error: `Cel mult ${max} de caractere.` });
const mediaId = z.string({ error: "Imagine invalidă." }).min(1).max(40).nullable();
const PRIORITY_MESSAGE = `Prioritatea este un număr întreg între 0 și ${BANNER_PRIORITY_MAX}.`;

const bannerSchema = z.strictObject({
  name: plain(BANNER_NAME_MAX).min(1, { error: "Numele este obligatoriu." }),
  placement: z.enum(BANNER_PLACEMENTS, { error: "Alege locul bannerului." }),
  title: plain(BANNER_TITLE_MAX),
  text: plain(BANNER_TEXT_MAX),
  href: z.string({ error: "Valoare invalidă." }).trim().refine(isSafeAnnouncementHref, {
    error: "Folosește o cale locală (/…) sau o adresă https://",
  }),
  tone: z.enum(ANNOUNCEMENT_TONES, { error: "Alege tonul." }),
  startsAt: plain(40),
  endsAt: plain(40),
  priority: z
    .string({ error: PRIORITY_MESSAGE })
    .trim()
    .regex(/^\d{1,4}$/, { error: PRIORITY_MESSAGE })
    .transform(Number)
    .refine((value) => value <= BANNER_PRIORITY_MAX, { error: PRIORITY_MESSAGE }),
  imageMediaId: mediaId,
  imageMobileMediaId: mediaId,
  imageAlt: plain(BANNER_ALT_MAX),
  isActive: z.boolean({ error: "Valoare invalidă." }),
});

type BannerInput = z.output<typeof bannerSchema>;
type BannerRow = Prisma.BannerGetPayload<Record<string, never>>;

/** Coloanele care se pot schimba din formular, în ordinea în care apar în jurnal. */
const FIELDS = [
  "name",
  "placement",
  "title",
  "text",
  "href",
  "tone",
  "startsAt",
  "endsAt",
  "priority",
  "isActive",
  "imageMediaId",
  "imageMobileMediaId",
  "imageAlt",
] as const;

type BannerData = Pick<BannerRow, (typeof FIELDS)[number]>;

const same = (a: unknown, b: unknown): boolean =>
  a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : a === b;

const timing = (row: BannerRow) => ({
  isActive: row.isActive,
  priority: row.priority,
  startsAt: row.startsAt?.getTime() ?? null,
  endsAt: row.endsAt?.getTime() ?? null,
});

const summary = (data: BannerData) => ({
  placement: data.placement,
  isActive: data.isActive,
  priority: data.priority,
  hasImage: data.imageMediaId !== null,
  hasInterval: data.startsAt !== null || data.endsAt !== null,
});

const notFound = () => new CmsError("CMS_BANNER_NOT_FOUND", "Bannerul nu există.");

export class BannerService {
  constructor(private readonly deps: BannerDeps) {}

  async timeZone(subject: PermissionSubject | null): Promise<string> {
    assertCan(subject, "content.read");
    return this.deps.getTimeZone();
  }

  async list(subject: PermissionSubject | null): Promise<BannerListItem[]> {
    assertCan(subject, "content.read");
    const rows = await this.deps.db.banner.findMany({
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    });
    const zone = await this.deps.getTimeZone();
    return rows.map((row) => this.listItem(row, zone));
  }

  async get(subject: PermissionSubject | null, id: string): Promise<BannerEditorData> {
    assertCan(subject, "content.read");
    const row = await this.deps.db.banner.findUnique({ where: { id } });
    if (!row) throw notFound();
    return {
      ...this.listItem(row, await this.deps.getTimeZone()),
      title: row.title ?? "",
      text: row.text ?? "",
      href: row.href ?? "",
      tone: row.tone === "neutral" ? "neutral" : "brand",
      imageMediaId: row.imageMediaId,
      imageMobileMediaId: row.imageMobileMediaId,
      imageAlt: row.imageAlt ?? "",
    };
  }

  async create(subject: PermissionSubject | null, input: unknown): Promise<{ id: string }> {
    assertCan(subject, "content.write");
    const parsed = parseInput(bannerSchema, input);
    const data = await this.toData(parsed);
    const id = await inTx(this.deps.db, async (tx) => {
      await this.assertImages(tx, data);
      const row = await tx.banner.create({
        data: { ...data, authorId: subject.userId },
        select: { id: true },
      });
      await syncBannerMedia(tx, row.id, data);
      return row.id;
    });
    await this.record(subject, "cms.banner.create", id, { after: summary(data) });
    await this.refresh();
    return { id };
  }

  async update(subject: PermissionSubject | null, id: string, input: unknown): Promise<void> {
    assertCan(subject, "content.write");
    const data = await this.toData(parseInput(bannerSchema, input));
    const change = await inTx(this.deps.db, async (tx) => {
      const row = await this.lock(tx, id);
      const changed = FIELDS.filter((field) => !same(row[field], data[field]));
      if (changed.length === 0) return null;
      await this.assertImages(tx, data);
      await tx.banner.update({ where: { id }, data });
      await syncBannerMedia(tx, id, data);
      return { before: summary(row), after: { ...summary(data), changed } };
    });
    if (!change) return;
    await this.record(subject, "cms.banner.update", id, change);
    await this.refresh();
  }

  /** «Dezactivează» / «Activează»; restul bannerului nu se atinge. */
  async setActive(subject: PermissionSubject | null, id: string, isActive: boolean): Promise<void> {
    assertCan(subject, "content.write");
    const changed = await inTx(this.deps.db, async (tx) => {
      const row = await this.lock(tx, id);
      if (row.isActive === isActive) return false;
      await tx.banner.update({ where: { id }, data: { isActive } });
      return true;
    });
    if (!changed) return;
    await this.record(subject, isActive ? "cms.banner.activate" : "cms.banner.deactivate", id, {
      before: { isActive: !isActive },
      after: { isActive },
    });
    await this.refresh();
  }

  async delete(subject: PermissionSubject | null, id: string): Promise<void> {
    assertCan(subject, "content.write");
    const before = await inTx(this.deps.db, async (tx) => {
      const row = await this.lock(tx, id);
      await tx.banner.delete({ where: { id } });
      return summary(row);
    });
    await this.record(subject, "cms.banner.delete", id, { before });
    await this.refresh();
  }

  // ---------------------------------------------------------------- interne

  private listItem(row: BannerRow, zone: string): BannerListItem {
    return {
      id: row.id,
      name: row.name,
      placement: row.placement as BannerPlacement,
      priority: row.priority,
      isActive: row.isActive,
      startsAt: row.startsAt ? formatStoreDateTime(row.startsAt, zone) : "",
      endsAt: row.endsAt ? formatStoreDateTime(row.endsAt, zone) : "",
      status: bannerStatus(timing(row), this.now().getTime()),
    };
  }

  /** Regulile care leagă câmpurile între ele; problemele ajung toate, fiecare la câmpul ei. */
  private async toData(input: BannerInput): Promise<BannerData> {
    const issues: CmsIssue[] = [];
    const problem = (path: string, message: string) => issues.push({ path, message });
    const announcement = input.placement === "announcement";

    if (announcement) {
      if (input.text === "") problem("text", "Textul anunțului este obligatoriu.");
      if (input.text.length > ANNOUNCEMENT_MAX_LENGTH) {
        problem("text", `Cel mult ${ANNOUNCEMENT_MAX_LENGTH} de caractere.`);
      }
      if (input.imageMediaId !== null || input.imageMobileMediaId !== null) {
        problem("imageMediaId", "Anunțul nu are imagine.");
      }
    } else {
      if (input.title === "") problem("title", "Titlul este obligatoriu.");
      if (input.imageMediaId === null && input.imageMobileMediaId !== null) {
        problem("imageMediaId", "Alege întâi imaginea principală.");
      }
      if (input.imageMediaId !== null && input.imageAlt === "") {
        problem("imageAlt", "Textul alternativ este obligatoriu când există o imagine.");
      }
    }

    const zone = await this.deps.getTimeZone();
    const moment = (path: "startsAt" | "endsAt"): Date | null => {
      if (input[path] === "") return null;
      const parsed = parseStoreDateTime(input[path], zone);
      if (!parsed) problem(path, "Scrie data ca zz.ll.aaaa oo:mm, de exemplu 05.12.2026 08:00.");
      return parsed;
    };
    const startsAt = moment("startsAt");
    const endsAt = moment("endsAt");
    if (startsAt && endsAt && endsAt.getTime() <= startsAt.getTime()) {
      problem("endsAt", "Sfârșitul trebuie să fie după început.");
    }
    if (issues.length > 0) throw cmsValidationError(issues);

    const hasImage = !announcement && input.imageMediaId !== null;
    return {
      name: input.name,
      placement: input.placement,
      title: announcement ? null : input.title,
      text: input.text || null,
      href: input.href || null,
      tone: announcement ? input.tone : "brand",
      startsAt,
      endsAt,
      priority: input.priority,
      isActive: input.isActive,
      imageMediaId: hasImage ? input.imageMediaId : null,
      imageMobileMediaId: hasImage ? input.imageMobileMediaId : null,
      imageAlt: hasImage ? input.imageAlt : null,
    };
  }

  /** Fiecare imagine există în bibliotecă, este imagine și nu a eșuat la procesare. */
  private async assertImages(tx: Prisma.TransactionClient, data: BannerData): Promise<void> {
    const places = (["imageMediaId", "imageMobileMediaId"] as const).flatMap((path) => {
      const id = data[path];
      return id === null ? [] : [{ path, id }];
    });
    if (places.length === 0) return;
    const rows = await tx.media.findMany({
      where: {
        id: { in: places.map((place) => place.id) },
        mime: { startsWith: "image/" },
        status: { not: "failed" },
      },
      select: { id: true },
    });
    const usable = new Set(rows.map((row) => row.id));
    const issues = places
      .filter((place) => !usable.has(place.id))
      .map((place) => ({
        path: place.path,
        message:
          "Imaginea aleasă nu mai există sau nu poate fi folosită. Alege alta din biblioteca media.",
      }));
    if (issues.length > 0) throw cmsValidationError(issues);
  }

  private async lock(tx: Prisma.TransactionClient, id: string): Promise<BannerRow> {
    await tx.$queryRaw`SELECT id FROM banner WHERE id = ${id} FOR UPDATE`;
    const row = await tx.banner.findUnique({ where: { id } });
    if (!row) throw notFound();
    return row;
  }

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  private record(
    subject: PermissionSubject,
    action: string,
    id: string,
    data: { before?: unknown; after?: unknown },
  ): Promise<void> {
    return this.deps.audit.record({
      actorId: subject.userId,
      actorLabel: subject.email,
      action,
      entity: "banner",
      entityId: id,
      ...data,
    });
  }

  private async refresh(): Promise<void> {
    try {
      await this.deps.invalidate?.([CMS_TAG]);
    } catch (error) {
      // scrierea e deja făcută; paginile au și un timp de reîmprospătare propriu
      getLogger().warn({ err: error }, "invalidarea cache-ului bannerelor a eșuat");
    }
  }
}

/** Legăturile bannerului cu biblioteca media devin exact imaginile lui (pe ele stă refuzul ștergerii). */
async function syncBannerMedia(
  tx: Prisma.TransactionClient,
  bannerId: string,
  data: Pick<BannerData, "imageMediaId" | "imageMobileMediaId">,
): Promise<void> {
  const wanted = [
    ...new Set([data.imageMediaId, data.imageMobileMediaId].filter((id) => id !== null)),
  ];
  await tx.bannerMedia.deleteMany({
    where: { bannerId, ...(wanted.length > 0 && { mediaId: { notIn: wanted } }) },
  });
  if (wanted.length > 0) {
    await tx.bannerMedia.createMany({
      data: wanted.map((mediaId) => ({ bannerId, mediaId })),
      skipDuplicates: true,
    });
  }
}
