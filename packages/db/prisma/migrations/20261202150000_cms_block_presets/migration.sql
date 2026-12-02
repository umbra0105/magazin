-- Faza 16b: blocurile salvate. DOAR tabele noi; nimic existent nu se schimbă.

-- CreateTable
CREATE TABLE "block_preset" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "authorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "block_preset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "block_preset_media" (
    "presetId" TEXT NOT NULL,
    "mediaId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "block_preset_media_pkey" PRIMARY KEY ("presetId","mediaId")
);

-- CreateIndex
CREATE INDEX "block_preset_authorId_idx" ON "block_preset"("authorId");

-- CreateIndex
CREATE UNIQUE INDEX "block_preset_type_name_key" ON "block_preset"("type", "name");

-- CreateIndex
CREATE INDEX "block_preset_media_mediaId_idx" ON "block_preset_media"("mediaId");

-- AddForeignKey
ALTER TABLE "block_preset" ADD CONSTRAINT "block_preset_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "block_preset_media" ADD CONSTRAINT "block_preset_media_presetId_fkey" FOREIGN KEY ("presetId") REFERENCES "block_preset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "block_preset_media" ADD CONSTRAINT "block_preset_media_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "media"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Constrângerile tabelelor NOI, cu comparații explicite. Tipul e verificat ca formă (nu ca listă), ca un bloc nou să nu
-- ceară schimbarea constrângerii; lista tipurilor o ține registrul din cod.
ALTER TABLE "block_preset" ADD CONSTRAINT "block_preset_name_check" CHECK (
  "name" IS NOT NULL AND char_length("name") BETWEEN 1 AND 80 AND "name" = btrim("name")
);

ALTER TABLE "block_preset" ADD CONSTRAINT "block_preset_type_check" CHECK (
  "type" IS NOT NULL AND "type" ~ '^[a-zA-Z][a-zA-Z0-9]{0,39}$'
);

ALTER TABLE "block_preset" ADD CONSTRAINT "block_preset_data_check" CHECK (
  "data" IS NOT NULL AND jsonb_typeof("data") = 'object'
);
