-- Faza 16c: blogul. Tabele NOI, plus SINGURA schimbare de constrângere existentă, aprobată de utilizator la 2026-12-02:
-- `menu_item_link_type_check` primește legăturile spre articole și categorii de blog (doar lărgire, fără atingerea datelor).
-- Totul într-o singură tranzacție.
BEGIN;

-- CreateTable
CREATE TABLE "blog_category" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "seoTitle" TEXT,
    "seoDescription" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "blog_category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blog_post" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "excerpt" TEXT,
    "content" TEXT,
    "coverMediaId" TEXT,
    "coverAlt" TEXT,
    "categoryId" TEXT,
    "authorName" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "publishAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "seoTitle" TEXT,
    "seoDescription" TEXT,
    "noindex" BOOLEAN NOT NULL DEFAULT false,
    "authorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "blog_post_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blog_post_media" (
    "postId" TEXT NOT NULL,
    "mediaId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "blog_post_media_pkey" PRIMARY KEY ("postId","mediaId")
);

-- CreateIndex
CREATE UNIQUE INDEX "blog_category_slug_key" ON "blog_category"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "blog_post_slug_key" ON "blog_post"("slug");

-- CreateIndex
CREATE INDEX "blog_post_status_publishedAt_idx" ON "blog_post"("status", "publishedAt");

-- CreateIndex
CREATE INDEX "blog_post_status_publishAt_idx" ON "blog_post"("status", "publishAt");

-- CreateIndex
CREATE INDEX "blog_post_categoryId_idx" ON "blog_post"("categoryId");

-- CreateIndex
CREATE INDEX "blog_post_authorId_idx" ON "blog_post"("authorId");

-- CreateIndex
CREATE INDEX "blog_post_media_mediaId_idx" ON "blog_post_media"("mediaId");

-- AddForeignKey
ALTER TABLE "blog_post" ADD CONSTRAINT "blog_post_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "blog_category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blog_post" ADD CONSTRAINT "blog_post_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blog_post_media" ADD CONSTRAINT "blog_post_media_postId_fkey" FOREIGN KEY ("postId") REFERENCES "blog_post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blog_post_media" ADD CONSTRAINT "blog_post_media_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "media"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Constrângerile tabelelor NOI, cu comparații explicite pe fiecare coloană (un CHECK cu rezultat NULL trece).
ALTER TABLE "blog_category" ADD CONSTRAINT "blog_category_slug_check" CHECK (
  "slug" IS NOT NULL AND char_length("slug") <= 80 AND "slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
);

ALTER TABLE "blog_category" ADD CONSTRAINT "blog_category_lengths_check" CHECK (
  "name" IS NOT NULL AND char_length(btrim("name")) BETWEEN 1 AND 80
  AND ("description" IS NULL OR char_length(btrim("description")) BETWEEN 1 AND 500)
  AND ("seoTitle" IS NULL OR char_length(btrim("seoTitle")) BETWEEN 1 AND 200)
  AND ("seoDescription" IS NULL OR char_length(btrim("seoDescription")) BETWEEN 1 AND 500)
);

ALTER TABLE "blog_post" ADD CONSTRAINT "blog_post_slug_check" CHECK (
  "slug" IS NOT NULL AND char_length("slug") <= 80 AND "slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
);

ALTER TABLE "blog_post" ADD CONSTRAINT "blog_post_lengths_check" CHECK (
  "title" IS NOT NULL AND char_length(btrim("title")) BETWEEN 1 AND 200
  AND "authorName" IS NOT NULL AND char_length(btrim("authorName")) BETWEEN 1 AND 120
  AND ("excerpt" IS NULL OR char_length(btrim("excerpt")) BETWEEN 1 AND 500)
  AND ("seoTitle" IS NULL OR char_length(btrim("seoTitle")) BETWEEN 1 AND 200)
  AND ("seoDescription" IS NULL OR char_length(btrim("seoDescription")) BETWEEN 1 AND 500)
);

ALTER TABLE "blog_post" ADD CONSTRAINT "blog_post_content_check" CHECK (
  "content" IS NULL OR char_length("content") BETWEEN 1 AND 100000
);

ALTER TABLE "blog_post" ADD CONSTRAINT "blog_post_cover_check" CHECK (
  ("coverMediaId" IS NULL AND "coverAlt" IS NULL)
  OR ("coverMediaId" IS NOT NULL AND "coverAlt" IS NOT NULL AND char_length(btrim("coverAlt")) BETWEEN 1 AND 160)
);

ALTER TABLE "blog_post" ADD CONSTRAINT "blog_post_status_check" CHECK (
  "status" IS NOT NULL AND "status" IN ('draft', 'published', 'scheduled')
);

-- ciorna n-are date; programatul are doar momentul programat; publicatul doar momentul publicării
ALTER TABLE "blog_post" ADD CONSTRAINT "blog_post_schedule_check" CHECK (
  ("status" = 'draft' AND "publishAt" IS NULL AND "publishedAt" IS NULL)
  OR ("status" = 'scheduled' AND "publishAt" IS NOT NULL AND "publishedAt" IS NULL)
  OR ("status" = 'published' AND "publishAt" IS NULL AND "publishedAt" IS NOT NULL)
);

-- SINGURA schimbare de constrângere existentă (aprobată de utilizator, 2026-12-02): lista veche plus «blogPost» și «blogCategory».
ALTER TABLE "menu_item" DROP CONSTRAINT "menu_item_link_type_check";
ALTER TABLE "menu_item" ADD CONSTRAINT "menu_item_link_type_check"
  CHECK ("linkType" IN ('page','category','collection','brand','product','url','blogPost','blogCategory'));

COMMIT;
