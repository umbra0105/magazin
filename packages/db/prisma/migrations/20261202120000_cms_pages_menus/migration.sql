-- CreateTable
CREATE TABLE "page" (
    "id" TEXT NOT NULL,
    "key" TEXT,
    "slug" TEXT,
    "title" TEXT NOT NULL,
    "draftContent" JSONB NOT NULL DEFAULT '[]',
    "seoTitle" TEXT,
    "seoDescription" TEXT,
    "noindex" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "publishedContent" JSONB,
    "publishedTitle" TEXT,
    "publishedSlug" TEXT,
    "publishedSeoTitle" TEXT,
    "publishedSeoDescription" TEXT,
    "publishedNoindex" BOOLEAN,
    "publishedAt" TIMESTAMP(3),
    "authorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "page_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "page_media" (
    "pageId" TEXT NOT NULL,
    "mediaId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "page_media_pkey" PRIMARY KEY ("pageId","mediaId")
);

-- CreateTable
CREATE TABLE "menu" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "maxDepth" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "menu_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "menu_item" (
    "id" TEXT NOT NULL,
    "menuId" TEXT NOT NULL,
    "parentId" TEXT,
    "position" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "linkType" TEXT NOT NULL,
    "targetId" TEXT,
    "url" TEXT,
    "openInNewTab" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "menu_item_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "page_key_key" ON "page"("key");

-- CreateIndex
CREATE UNIQUE INDEX "page_slug_key" ON "page"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "page_publishedSlug_key" ON "page"("publishedSlug");

-- CreateIndex
CREATE INDEX "page_status_idx" ON "page"("status");

-- CreateIndex
CREATE INDEX "page_authorId_idx" ON "page"("authorId");

-- CreateIndex
CREATE INDEX "page_media_mediaId_idx" ON "page_media"("mediaId");

-- CreateIndex
CREATE UNIQUE INDEX "menu_key_key" ON "menu"("key");

-- CreateIndex
CREATE INDEX "menu_item_menuId_parentId_position_idx" ON "menu_item"("menuId", "parentId", "position");

-- CreateIndex
CREATE INDEX "menu_item_parentId_idx" ON "menu_item"("parentId");

-- AddForeignKey
ALTER TABLE "page" ADD CONSTRAINT "page_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "page_media" ADD CONSTRAINT "page_media_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "page"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "page_media" ADD CONSTRAINT "page_media_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "media"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "menu_item" ADD CONSTRAINT "menu_item_menuId_fkey" FOREIGN KEY ("menuId") REFERENCES "menu"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "menu_item" ADD CONSTRAINT "menu_item_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "menu_item"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Constrângerile tabelelor NOI (Faza 16a). Fiecare CHECK compus compară explicit coloanele care pot fi NULL.
ALTER TABLE "page" ADD CONSTRAINT "page_key_check" CHECK ("key" IS NULL OR "key" = 'home');

ALTER TABLE "page" ADD CONSTRAINT "page_address_check" CHECK (
  ("key" IS NOT NULL AND "slug" IS NULL) OR ("key" IS NULL AND "slug" IS NOT NULL)
);

ALTER TABLE "page" ADD CONSTRAINT "page_slug_format_check" CHECK (
  ("slug" IS NULL OR "slug" ~ '^[a-z0-9]([a-z0-9-]{0,78}[a-z0-9])?$')
  AND ("publishedSlug" IS NULL OR "publishedSlug" ~ '^[a-z0-9]([a-z0-9-]{0,78}[a-z0-9])?$')
);

ALTER TABLE "page" ADD CONSTRAINT "page_title_check" CHECK (
  char_length(btrim("title")) BETWEEN 1 AND 200
  AND ("publishedTitle" IS NULL OR char_length(btrim("publishedTitle")) BETWEEN 1 AND 200)
);

ALTER TABLE "page" ADD CONSTRAINT "page_seo_check" CHECK (
  ("seoTitle" IS NULL OR char_length(btrim("seoTitle")) BETWEEN 1 AND 200)
  AND ("seoDescription" IS NULL OR char_length(btrim("seoDescription")) BETWEEN 1 AND 500)
  AND ("publishedSeoTitle" IS NULL OR char_length(btrim("publishedSeoTitle")) BETWEEN 1 AND 200)
  AND ("publishedSeoDescription" IS NULL OR char_length(btrim("publishedSeoDescription")) BETWEEN 1 AND 500)
);

ALTER TABLE "page" ADD CONSTRAINT "page_status_check" CHECK ("status" IN ('draft', 'published'));

-- O ciornă nu are NIMIC publicat; o pagină publicată are tot ce se afișează (pagina de start fără adresă, restul cu adresă).
ALTER TABLE "page" ADD CONSTRAINT "page_publication_check" CHECK (
  (
    "status" = 'draft'
    AND "publishedContent" IS NULL AND "publishedTitle" IS NULL AND "publishedSlug" IS NULL
    AND "publishedSeoTitle" IS NULL AND "publishedSeoDescription" IS NULL AND "publishedNoindex" IS NULL
    AND "publishedAt" IS NULL
  ) OR (
    "status" = 'published'
    AND "publishedContent" IS NOT NULL AND "publishedTitle" IS NOT NULL
    AND "publishedNoindex" IS NOT NULL AND "publishedAt" IS NOT NULL
    AND (("key" IS NULL AND "publishedSlug" IS NOT NULL) OR ("key" IS NOT NULL AND "publishedSlug" IS NULL))
  )
);

ALTER TABLE "page" ADD CONSTRAINT "page_content_check" CHECK (
  jsonb_typeof("draftContent") = 'array'
  AND ("publishedContent" IS NULL OR jsonb_typeof("publishedContent") = 'array')
);

ALTER TABLE "menu" ADD CONSTRAINT "menu_key_check" CHECK ("key" IN ('footer-info', 'footer-legal', 'header-extra'));

ALTER TABLE "menu" ADD CONSTRAINT "menu_max_depth_check" CHECK ("maxDepth" BETWEEN 1 AND 3);

ALTER TABLE "menu_item" ADD CONSTRAINT "menu_item_link_type_check" CHECK (
  "linkType" IN ('page', 'category', 'collection', 'brand', 'product', 'url')
);

ALTER TABLE "menu_item" ADD CONSTRAINT "menu_item_label_check" CHECK (char_length(btrim("label")) BETWEEN 1 AND 80);

ALTER TABLE "menu_item" ADD CONSTRAINT "menu_item_position_check" CHECK ("position" >= 0);

-- Adresă proprie: doar `url`; orice alt tip: doar `targetId`.
ALTER TABLE "menu_item" ADD CONSTRAINT "menu_item_target_check" CHECK (
  ("linkType" = 'url' AND "url" IS NOT NULL AND "targetId" IS NULL)
  OR ("linkType" <> 'url' AND "targetId" IS NOT NULL AND "url" IS NULL)
);

-- A doua plasă pentru adresa proprie (prima e în serviciu): «https://…» sau cale internă, nu relativă la protocol.
ALTER TABLE "menu_item" ADD CONSTRAINT "menu_item_url_check" CHECK (
  "url" IS NULL OR "url" ~ '^https://[^/]' OR ("url" ~ '^/' AND "url" !~ '^//')
);

ALTER TABLE "menu_item" ADD CONSTRAINT "menu_item_parent_check" CHECK ("parentId" IS NULL OR "parentId" <> "id");
