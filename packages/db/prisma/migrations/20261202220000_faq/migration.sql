-- Faza 16c: întrebările frecvente. DOAR tabele noi; nimic existent nu se schimbă.

-- CreateTable
CREATE TABLE "faq_category" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "faq_category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "faq" (
    "id" TEXT NOT NULL,
    "categoryId" TEXT,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "faq_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "faq_categoryId_position_idx" ON "faq"("categoryId", "position");

-- CreateIndex
CREATE INDEX "faq_status_idx" ON "faq"("status");

-- AddForeignKey
ALTER TABLE "faq" ADD CONSTRAINT "faq_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "faq_category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Constrângerile tabelelor NOI, cu comparații explicite.
ALTER TABLE "faq_category" ADD CONSTRAINT "faq_category_name_check" CHECK (
  "name" IS NOT NULL AND char_length(btrim("name")) BETWEEN 1 AND 80
);

ALTER TABLE "faq" ADD CONSTRAINT "faq_lengths_check" CHECK (
  "question" IS NOT NULL AND char_length(btrim("question")) BETWEEN 1 AND 300
  AND "answer" IS NOT NULL AND char_length("answer") BETWEEN 1 AND 100000
);

ALTER TABLE "faq" ADD CONSTRAINT "faq_status_check" CHECK (
  "status" IS NOT NULL AND "status" IN ('draft', 'published')
);
