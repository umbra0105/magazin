-- Editarea direct pe site, partea 2: textele publicate ale magazinului și ciorna (texte, meniuri, antet, subsol, logo).
-- Un singur rând («default»): o instalare = un magazin. Variantele publicate stau în `content_revision` (scope «store»).
-- `logoMediaId` = logo-ul publicat din editor; tema de bază îl arată doar cât e același cu cel din setări.
CREATE TABLE "store_content" (
    "key" TEXT NOT NULL,
    "texts" JSONB NOT NULL,
    "draft" JSONB,
    "logoMediaId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_content_pkey" PRIMARY KEY ("key"),
    CONSTRAINT "store_content_key_check" CHECK ("key" = 'default'),
    CONSTRAINT "store_content_texts_check" CHECK (jsonb_typeof("texts") = 'object'),
    CONSTRAINT "store_content_draft_check" CHECK ("draft" IS NULL OR jsonb_typeof("draft") = 'object'),
    CONSTRAINT "store_content_logo_check" CHECK ("logoMediaId" IS NULL OR char_length("logoMediaId") BETWEEN 1 AND 40),
    CONSTRAINT "store_content_version_check" CHECK ("version" >= 0)
);
