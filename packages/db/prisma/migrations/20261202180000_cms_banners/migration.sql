-- Faza 16c: bannerele programabile. DOAR tabele noi; nimic existent nu se schimbă.

-- CreateTable
CREATE TABLE "banner" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "placement" TEXT NOT NULL,
    "title" TEXT,
    "text" TEXT,
    "imageMediaId" TEXT,
    "imageMobileMediaId" TEXT,
    "imageAlt" TEXT,
    "href" TEXT,
    "tone" TEXT NOT NULL DEFAULT 'brand',
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "authorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "banner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "banner_media" (
    "bannerId" TEXT NOT NULL,
    "mediaId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "banner_media_pkey" PRIMARY KEY ("bannerId","mediaId")
);

-- CreateIndex
CREATE INDEX "banner_placement_isActive_idx" ON "banner"("placement", "isActive");

-- CreateIndex
CREATE INDEX "banner_authorId_idx" ON "banner"("authorId");

-- CreateIndex
CREATE INDEX "banner_media_mediaId_idx" ON "banner_media"("mediaId");

-- AddForeignKey
ALTER TABLE "banner" ADD CONSTRAINT "banner_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "banner_media" ADD CONSTRAINT "banner_media_bannerId_fkey" FOREIGN KEY ("bannerId") REFERENCES "banner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "banner_media" ADD CONSTRAINT "banner_media_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "media"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Constrângerile tabelelor NOI, cu comparații explicite pe fiecare coloană (un CHECK cu rezultat NULL trece).
ALTER TABLE "banner" ADD CONSTRAINT "banner_placement_check" CHECK (
  "placement" IS NOT NULL AND "placement" IN ('announcement', 'home-top', 'category-top')
);

ALTER TABLE "banner" ADD CONSTRAINT "banner_tone_check" CHECK (
  "tone" IS NOT NULL AND "tone" IN ('brand', 'neutral')
);

ALTER TABLE "banner" ADD CONSTRAINT "banner_priority_check" CHECK (
  "priority" IS NOT NULL AND "priority" BETWEEN 0 AND 1000
);

-- anunțul: o frază, fără imagine; bannerul de campanie: titlu
ALTER TABLE "banner" ADD CONSTRAINT "banner_content_check" CHECK (
  ("placement" = 'announcement' AND "text" IS NOT NULL AND "imageMediaId" IS NULL AND "imageMobileMediaId" IS NULL)
  OR ("placement" <> 'announcement' AND "title" IS NOT NULL)
);

ALTER TABLE "banner" ADD CONSTRAINT "banner_lengths_check" CHECK (
  "name" IS NOT NULL AND char_length(btrim("name")) BETWEEN 1 AND 80
  AND ("title" IS NULL OR char_length(btrim("title")) BETWEEN 1 AND 120)
  AND ("text" IS NULL OR char_length(btrim("text")) BETWEEN 1 AND 300)
);

-- aceeași regulă ca anunțul din setări (`isSafeAnnouncementHref`); chr(92) = bara inversă
ALTER TABLE "banner" ADD CONSTRAINT "banner_href_check" CHECK (
  "href" IS NULL
  OR (
    char_length("href") <= 300
    AND "href" !~ '[[:space:]<>"''`]'
    AND position(chr(92) in "href") = 0
    AND ("href" ~ '^/($|[^/])' OR "href" ~ '^https://[^/]')
  )
);

ALTER TABLE "banner" ADD CONSTRAINT "banner_image_check" CHECK (
  ("imageMediaId" IS NULL AND "imageAlt" IS NULL AND "imageMobileMediaId" IS NULL)
  OR ("imageMediaId" IS NOT NULL AND "imageAlt" IS NOT NULL AND char_length(btrim("imageAlt")) BETWEEN 1 AND 160)
);

ALTER TABLE "banner" ADD CONSTRAINT "banner_interval_check" CHECK (
  "startsAt" IS NULL OR "endsAt" IS NULL OR "endsAt" > "startsAt"
);
