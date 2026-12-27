-- Mini-faza `lucrari`: portofoliul. Tabele NOI, fără date existente, plus SINGURA schimbare de constrângere existentă:
-- `slug_redirect_kind_check` primește și lucrările (doar lărgire, fără atingerea datelor). Totul într-o tranzacție.
BEGIN;

-- CreateTable
CREATE TABLE "portfolio_type" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "portfolio_type_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "portfolio_work" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "typeId" TEXT,
    "locality" TEXT,
    "coverMediaId" TEXT,
    "coverAlt" TEXT,
    "gallery" JSONB NOT NULL DEFAULT '[]',
    "clientRequest" TEXT,
    "steps" JSONB NOT NULL DEFAULT '[]',
    "equipment" JSONB NOT NULL DEFAULT '[]',
    "duration" TEXT,
    "suitedFor" TEXT,
    "costFactors" TEXT,
    "maintenance" TEXT,
    "faq" JSONB NOT NULL DEFAULT '[]',
    "beforeMediaId" TEXT,
    "beforeAlt" TEXT,
    "afterMediaId" TEXT,
    "afterAlt" TEXT,
    "servicePageId" TEXT,
    "ctaText" TEXT,
    "seoTitle" TEXT,
    "seoDescription" TEXT,
    "noindex" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "publishedAt" TIMESTAMP(3),
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "authorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "portfolio_work_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "portfolio_work_media" (
    "workId" TEXT NOT NULL,
    "mediaId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "portfolio_work_media_pkey" PRIMARY KEY ("workId","mediaId")
);

-- CreateIndex
CREATE UNIQUE INDEX "portfolio_type_slug_key" ON "portfolio_type"("slug");

-- Numele unui tip e unic și fără diferență de majuscule.
CREATE UNIQUE INDEX "portfolio_type_name_key" ON "portfolio_type" (lower("name"));

-- CreateIndex
CREATE UNIQUE INDEX "portfolio_work_slug_key" ON "portfolio_work"("slug");

-- CreateIndex
CREATE INDEX "portfolio_work_status_sortOrder_idx" ON "portfolio_work"("status", "sortOrder");

-- CreateIndex
CREATE INDEX "portfolio_work_typeId_idx" ON "portfolio_work"("typeId");

-- CreateIndex
CREATE INDEX "portfolio_work_servicePageId_idx" ON "portfolio_work"("servicePageId");

-- CreateIndex
CREATE INDEX "portfolio_work_authorId_idx" ON "portfolio_work"("authorId");

-- CreateIndex
CREATE INDEX "portfolio_work_media_mediaId_idx" ON "portfolio_work_media"("mediaId");

-- AddForeignKey
ALTER TABLE "portfolio_work" ADD CONSTRAINT "portfolio_work_typeId_fkey" FOREIGN KEY ("typeId") REFERENCES "portfolio_type"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portfolio_work" ADD CONSTRAINT "portfolio_work_servicePageId_fkey" FOREIGN KEY ("servicePageId") REFERENCES "page"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portfolio_work" ADD CONSTRAINT "portfolio_work_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portfolio_work_media" ADD CONSTRAINT "portfolio_work_media_workId_fkey" FOREIGN KEY ("workId") REFERENCES "portfolio_work"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portfolio_work_media" ADD CONSTRAINT "portfolio_work_media_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "media"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Constrângerile tabelelor NOI, cu comparații explicite pe fiecare coloană (un CHECK cu rezultat NULL trece).
ALTER TABLE "portfolio_type" ADD CONSTRAINT "portfolio_type_slug_check" CHECK (
  "slug" IS NOT NULL AND char_length("slug") <= 80 AND "slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
);

ALTER TABLE "portfolio_type" ADD CONSTRAINT "portfolio_type_name_check" CHECK (
  "name" IS NOT NULL AND char_length(btrim("name")) BETWEEN 1 AND 80
);

ALTER TABLE "portfolio_work" ADD CONSTRAINT "portfolio_work_slug_check" CHECK (
  "slug" IS NOT NULL AND char_length("slug") <= 80 AND "slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
);

ALTER TABLE "portfolio_work" ADD CONSTRAINT "portfolio_work_lengths_check" CHECK (
  "title" IS NOT NULL AND char_length(btrim("title")) BETWEEN 1 AND 200
  AND ("locality" IS NULL OR char_length(btrim("locality")) BETWEEN 1 AND 120)
  AND ("duration" IS NULL OR char_length(btrim("duration")) BETWEEN 1 AND 120)
  AND ("ctaText" IS NULL OR char_length(btrim("ctaText")) BETWEEN 1 AND 300)
  AND ("seoTitle" IS NULL OR char_length(btrim("seoTitle")) BETWEEN 1 AND 200)
  AND ("seoDescription" IS NULL OR char_length(btrim("seoDescription")) BETWEEN 1 AND 500)
);

ALTER TABLE "portfolio_work" ADD CONSTRAINT "portfolio_work_texts_check" CHECK (
  ("clientRequest" IS NULL OR char_length("clientRequest") BETWEEN 1 AND 100000)
  AND ("suitedFor" IS NULL OR char_length("suitedFor") BETWEEN 1 AND 100000)
  AND ("costFactors" IS NULL OR char_length("costFactors") BETWEEN 1 AND 100000)
  AND ("maintenance" IS NULL OR char_length("maintenance") BETWEEN 1 AND 100000)
);

ALTER TABLE "portfolio_work" ADD CONSTRAINT "portfolio_work_lists_check" CHECK (
  "gallery" IS NOT NULL AND jsonb_typeof("gallery") = 'array'
  AND "steps" IS NOT NULL AND jsonb_typeof("steps") = 'array'
  AND "equipment" IS NOT NULL AND jsonb_typeof("equipment") = 'array'
  AND "faq" IS NOT NULL AND jsonb_typeof("faq") = 'array'
);

-- fotografia principală și textul ei alternativ: amândouă sau niciuna
ALTER TABLE "portfolio_work" ADD CONSTRAINT "portfolio_work_cover_check" CHECK (
  ("coverMediaId" IS NULL AND "coverAlt" IS NULL)
  OR ("coverMediaId" IS NOT NULL AND "coverAlt" IS NOT NULL AND char_length(btrim("coverAlt")) BETWEEN 1 AND 160)
);

-- «înainte / după»: perechea întreagă sau nimic
ALTER TABLE "portfolio_work" ADD CONSTRAINT "portfolio_work_before_after_check" CHECK (
  ("beforeMediaId" IS NULL AND "beforeAlt" IS NULL AND "afterMediaId" IS NULL AND "afterAlt" IS NULL)
  OR (
    "beforeMediaId" IS NOT NULL AND "beforeAlt" IS NOT NULL AND char_length(btrim("beforeAlt")) BETWEEN 1 AND 160
    AND "afterMediaId" IS NOT NULL AND "afterAlt" IS NOT NULL AND char_length(btrim("afterAlt")) BETWEEN 1 AND 160
  )
);

ALTER TABLE "portfolio_work" ADD CONSTRAINT "portfolio_work_status_check" CHECK (
  "status" IS NOT NULL AND "status" IN ('draft', 'published')
);

-- ciorna n-are dată; publicata are data și fotografia principală
ALTER TABLE "portfolio_work" ADD CONSTRAINT "portfolio_work_publish_check" CHECK (
  ("status" = 'draft' AND "publishedAt" IS NULL)
  OR ("status" = 'published' AND "publishedAt" IS NOT NULL AND "coverMediaId" IS NOT NULL)
);

-- SINGURA schimbare de constrângere existentă: lista veche plus «portfolio».
ALTER TABLE "slug_redirect" DROP CONSTRAINT "slug_redirect_kind_check";
ALTER TABLE "slug_redirect" ADD CONSTRAINT "slug_redirect_kind_check"
  CHECK ("kind" IN ('product', 'category', 'brand', 'portfolio'));

COMMIT;
