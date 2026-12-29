-- Editarea direct pe site: variantele publicate ale conținutului (ultimele 20 pe pagină; limita o ține serviciul).
-- `scope` spune ce fel de conținut e (azi doar «page»); meniul, antetul și subsolul pot folosi același tabel.
CREATE TABLE "content_revision" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "scope" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "authorId" TEXT,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "content_revision_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "content_revision_scope_check" CHECK (char_length("scope") BETWEEN 1 AND 32),
    CONSTRAINT "content_revision_entity_check" CHECK (char_length("entityId") BETWEEN 1 AND 64)
);

CREATE INDEX "content_revision_scope_entityId_number_idx" ON "content_revision"("scope", "entityId", "number");

CREATE INDEX "content_revision_authorId_idx" ON "content_revision"("authorId");

ALTER TABLE "content_revision" ADD CONSTRAINT "content_revision_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
