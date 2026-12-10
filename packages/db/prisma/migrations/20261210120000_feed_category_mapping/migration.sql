-- Faza 17d: corespondența categorie → categorie Google a feed-ului Merchant. DOAR o tabelă nouă (feed_category_mapping); nimic existent nu se
-- schimbă (nicio coloană nouă pe tabele existente, nicio constrângere sau trigger existent atins).
-- CreateTable
CREATE TABLE "feed_category_mapping" (
    "id" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "googleCategory" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "feed_category_mapping_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "feed_category_mapping_categoryId_key" ON "feed_category_mapping"("categoryId");

-- AddForeignKey
ALTER TABLE "feed_category_mapping" ADD CONSTRAINT "feed_category_mapping_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "category"("id") ON DELETE CASCADE ON UPDATE CASCADE;



-- Constrângerile tabelei NOI, cu comparații explicite (IS NOT NULL) pe coloană: un CHECK cu rezultat NULL TRECE.
-- googleCategory: cod numeric din taxonomia Google sau calea în text; 1–250 de caractere, fără spații la capete, fără caractere de control.
ALTER TABLE "feed_category_mapping" ADD CONSTRAINT "feed_category_mapping_google_category_check" CHECK (
  "googleCategory" IS NOT NULL
  AND "googleCategory" = btrim("googleCategory")
  AND char_length("googleCategory") BETWEEN 1 AND 250
  AND "googleCategory" !~ '[[:cntrl:]]'
);
