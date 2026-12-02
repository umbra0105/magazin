import { randomUUID } from "node:crypto";
import { AuditService } from "../audit/audit-service";
import { MenuService } from "../cms/menu-service";
import { PageService } from "../cms/page-service";
import { CmsPublicReader } from "../cms/public-reader";
import { DEFAULT_ROLES } from "../rbac/catalog";
import type { PermissionSubject } from "../rbac/can";
import { MemoryAudit } from "./memory-audit";
import type { TestTx } from "./rollback";

/**
 * Lumea testelor de conținut: totul se creează în tranzacția anulată a testului. Nu presupune seed (CI rulează doar
 * migrările): pagina de start și meniurile existente pe o bază seed-uită se șterg în tranzacție.
 */

export const uid = (): string => randomUUID().replaceAll("-", "").slice(0, 10);

export function roleSubject(role: string, permissions?: readonly string[]): PermissionSubject {
  const def = DEFAULT_ROLES.find((r) => r.key === role);
  return {
    userId: `cms_${uid()}`,
    email: `${role}-${uid()}@exemplu.test`,
    roles: [role],
    permissions: new Set(permissions ?? def?.permissions ?? []),
  };
}

async function persist(tx: TestTx, subject: PermissionSubject): Promise<PermissionSubject> {
  await tx.user.create({ data: { id: subject.userId, name: "Test CMS", email: subject.email } });
  return subject;
}

/** Numele și sloganul «din setări» ale lumii de test (la aplicarea șabloanelor). */
export const CMS_TEST_IDENTITY = { storeName: "Magazinul Probă", tagline: "Slogan de probă" };

export async function cmsWorld(tx: TestTx) {
  await tx.page.deleteMany({ where: { key: "home" } });
  await tx.menu.deleteMany({});
  const audit = new MemoryAudit();
  const invalidated: string[][] = [];
  const deps = {
    db: tx,
    audit: new AuditService(audit),
    invalidate: (tags: readonly string[]) => {
      invalidated.push([...tags]);
    },
  };
  return {
    tx,
    audit,
    invalidated,
    editor: await persist(tx, roleSubject("editor")),
    pages: new PageService({ ...deps, identity: async () => CMS_TEST_IDENTITY }),
    menus: new MenuService(deps),
    reader: new CmsPublicReader(tx),
  };
}

export type CmsWorld = Awaited<ReturnType<typeof cmsWorld>>;

export async function cmsMedia(tx: TestTx, over: { mime?: string; status?: string } = {}) {
  return tx.media.create({
    data: {
      mime: over.mime ?? "image/jpeg",
      status: over.status ?? "ready",
      sizeBytes: 5,
      checksum: uid(),
      originalName: `poza-${uid()}.jpg`,
      storageKey: `public/media/cms-${uid()}/original.jpg`,
    },
  });
}

export const heroBlock = (mediaId: string | null, title = "Titlu hero", id = "hero000001") => ({
  id,
  type: "hero",
  data: {
    title,
    text: "",
    buttonLabel: "",
    buttonHref: "",
    image: mediaId ? { mediaId, alt: "O piscină" } : null,
    featuredProductWhenNoImage: true,
  },
});

export const textBlock = (html: string, id = "text000001") => ({
  id,
  type: "richText",
  data: { html },
});

export const pageInput = (over: Record<string, unknown> = {}) => ({
  title: "Pagina mea",
  slug: `pagina-${uid()}`,
  seoTitle: "",
  seoDescription: "",
  noindex: false,
  blocks: [textBlock("<p>Salut</p>")],
  ...over,
});

/** O pagină creată, completată cu `over` și (implicit) publicată. */
export async function makePage(
  world: CmsWorld,
  over: Record<string, unknown> = {},
  options: { publish?: boolean } = {},
) {
  const input = pageInput(over);
  const created = await world.pages.create(world.editor, { title: input.title, slug: input.slug });
  await world.pages.saveDraft(world.editor, created.id, input);
  if (options.publish !== false) await world.pages.publish(world.editor, created.id);
  return { id: created.id, input };
}
