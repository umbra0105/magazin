-- Faza 16d: paginile legale cu versiuni. DOAR tabele noi; nimic existent nu se schimbă.

-- CreateTable
CREATE TABLE "legal_document" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "legal_document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "legal_document_version" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "contentHtml" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "effectiveFrom" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "reviewedAt" TIMESTAMP(3),
    "reviewedByUserId" TEXT,
    "reviewNote" TEXT,
    "changeSummary" TEXT,
    "generatedFromTemplate" INTEGER,
    "generatorData" JSONB,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "legal_document_version_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "legal_document_kind_key" ON "legal_document"("kind");

-- CreateIndex
CREATE UNIQUE INDEX "legal_document_slug_key" ON "legal_document"("slug");

-- CreateIndex
CREATE INDEX "legal_document_version_documentId_status_idx" ON "legal_document_version"("documentId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "legal_document_version_documentId_versionNumber_key" ON "legal_document_version"("documentId", "versionNumber");

-- AddForeignKey
ALTER TABLE "legal_document_version" ADD CONSTRAINT "legal_document_version_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "legal_document"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Cel mult o ciornă și cel mult o versiune publicată pe document.
CREATE UNIQUE INDEX "legal_document_version_one_draft" ON "legal_document_version"("documentId") WHERE "status" = 'draft';

CREATE UNIQUE INDEX "legal_document_version_one_published" ON "legal_document_version"("documentId") WHERE "status" = 'published';

-- Constrângerile tabelelor NOI, cu comparații explicite pe fiecare coloană.
ALTER TABLE "legal_document" ADD CONSTRAINT "legal_document_kind_check" CHECK (
  "kind" IS NOT NULL AND "kind" IN ('terms', 'privacy', 'cookies', 'returns', 'gdpr', 'anpc')
);

ALTER TABLE "legal_document" ADD CONSTRAINT "legal_document_slug_check" CHECK (
  "slug" IS NOT NULL AND char_length(btrim("slug")) BETWEEN 1 AND 80
);

ALTER TABLE "legal_document_version" ADD CONSTRAINT "legal_document_version_status_check" CHECK (
  "status" IS NOT NULL AND "status" IN ('draft', 'published', 'superseded')
);

ALTER TABLE "legal_document_version" ADD CONSTRAINT "legal_document_version_numbers_check" CHECK (
  "versionNumber" IS NOT NULL AND "versionNumber" >= 1
  AND "revision" IS NOT NULL AND "revision" >= 1
  AND ("generatedFromTemplate" IS NULL OR ("generatedFromTemplate" IS NOT NULL AND "generatedFromTemplate" >= 1))
);

ALTER TABLE "legal_document_version" ADD CONSTRAINT "legal_document_version_text_check" CHECK (
  "title" IS NOT NULL AND char_length(btrim("title")) >= 1 AND char_length("title") <= 200
  AND "contentHtml" IS NOT NULL AND char_length("contentHtml") <= 100000
);

ALTER TABLE "legal_document_version" ADD CONSTRAINT "legal_document_version_summary_check" CHECK (
  "changeSummary" IS NULL OR ("changeSummary" IS NOT NULL AND char_length(btrim("changeSummary")) BETWEEN 1 AND 500)
);

-- «Revizuit juridic» e întreg sau deloc: moment, cine și nota.
ALTER TABLE "legal_document_version" ADD CONSTRAINT "legal_document_version_review_check" CHECK (
  ("reviewedAt" IS NULL AND "reviewedByUserId" IS NULL AND "reviewNote" IS NULL)
  OR (
    "reviewedAt" IS NOT NULL
    AND "reviewedByUserId" IS NOT NULL AND char_length(btrim("reviewedByUserId")) >= 1
    AND "reviewNote" IS NOT NULL AND char_length(btrim("reviewNote")) BETWEEN 1 AND 500
  )
);

-- O ciornă nu e publicată; o versiune publicată (sau înlocuită) are tot: publicare, intrare în vigoare (aceeași),
-- revizuire, rezumat și text.
ALTER TABLE "legal_document_version" ADD CONSTRAINT "legal_document_version_publication_check" CHECK (
  ("status" = 'draft' AND "publishedAt" IS NULL AND "effectiveFrom" IS NULL)
  OR (
    "status" IN ('published', 'superseded')
    AND "publishedAt" IS NOT NULL
    AND "effectiveFrom" IS NOT NULL AND "effectiveFrom" = "publishedAt"
    AND "reviewedAt" IS NOT NULL AND "reviewedByUserId" IS NOT NULL AND "reviewNote" IS NOT NULL
    AND "changeSummary" IS NOT NULL
    AND "contentHtml" IS NOT NULL AND char_length(btrim("contentHtml")) >= 1
  )
);

-- Tipul și adresa unui document sunt fixe: altfel versiunile lui ar trece la altă pagină.
CREATE FUNCTION "legal_document_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."kind" IS DISTINCT FROM OLD."kind" OR NEW."slug" IS DISTINCT FROM OLD."slug" THEN
    RAISE EXCEPTION 'legal_document: tipul și adresa nu se schimbă';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER "legal_document_immutable"
  BEFORE UPDATE ON "legal_document"
  FOR EACH ROW EXECUTE FUNCTION "legal_document_guard"();

-- Imuabilitatea versiunilor. O versiune publicată poate deveni doar înlocuită, cu restul rândului neschimbat; una
-- înlocuită nu se mai atinge; amândouă nu se șterg. La o ciornă, orice schimbare de text șterge revizuirea, iar publicarea
-- nu schimbă textul sau revizuirea în aceeași scriere.
CREATE FUNCTION "legal_document_version_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."status" IS DISTINCT FROM 'draft' THEN
      RAISE EXCEPTION 'legal_document_version: o versiune se creează doar ca ciornă';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF OLD."status" IS DISTINCT FROM 'draft' THEN
      RAISE EXCEPTION 'legal_document_version: o versiune publicată sau înlocuită nu se șterge';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD."status" = 'superseded' THEN
    RAISE EXCEPTION 'legal_document_version: o versiune înlocuită nu se mai modifică';
  END IF;

  IF OLD."status" = 'published' THEN
    IF NEW."status" IS DISTINCT FROM 'superseded'
      OR (to_jsonb(NEW) - 'status' - 'updatedAt') IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'updatedAt') THEN
      RAISE EXCEPTION 'legal_document_version: o versiune publicată poate deveni doar înlocuită, fără alte schimbări';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW."status" = 'superseded' OR NEW."documentId" IS DISTINCT FROM OLD."documentId" THEN
    RAISE EXCEPTION 'legal_document_version: o ciornă nu devine înlocuită și nu se mută pe alt document';
  END IF;

  IF NEW."status" = 'published' THEN
    IF NEW."title" IS DISTINCT FROM OLD."title"
      OR NEW."contentHtml" IS DISTINCT FROM OLD."contentHtml"
      OR NEW."versionNumber" IS DISTINCT FROM OLD."versionNumber"
      OR NEW."revision" IS DISTINCT FROM OLD."revision"
      OR NEW."reviewedAt" IS DISTINCT FROM OLD."reviewedAt"
      OR NEW."reviewedByUserId" IS DISTINCT FROM OLD."reviewedByUserId"
      OR NEW."reviewNote" IS DISTINCT FROM OLD."reviewNote" THEN
      RAISE EXCEPTION 'legal_document_version: publicarea nu schimbă textul sau revizuirea';
    END IF;
    RETURN NEW;
  END IF;

  IF (NEW."title" IS DISTINCT FROM OLD."title" OR NEW."contentHtml" IS DISTINCT FROM OLD."contentHtml")
    AND NEW."reviewedAt" IS NOT NULL THEN
    RAISE EXCEPTION 'legal_document_version: revizuirea cade la orice modificare a textului';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER "legal_document_version_immutable"
  BEFORE INSERT OR UPDATE OR DELETE ON "legal_document_version"
  FOR EACH ROW EXECUTE FUNCTION "legal_document_version_guard"();
