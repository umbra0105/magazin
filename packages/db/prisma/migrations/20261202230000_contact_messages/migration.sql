-- Faza 16c: mesajele formularului de contact. DOAR un tabel nou; nimic existent nu se schimbă.

-- CreateTable
CREATE TABLE "contact_message" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "subject" TEXT,
    "message" TEXT NOT NULL,
    "consentAt" TIMESTAMP(3) NOT NULL,
    "consentTextVersion" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'new',
    "resolvedBy" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contact_message_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "contact_message_status_createdAt_idx" ON "contact_message"("status", "createdAt");

-- CreateIndex
CREATE INDEX "contact_message_email_idx" ON "contact_message"("email");

-- CreateIndex
CREATE INDEX "contact_message_createdAt_idx" ON "contact_message"("createdAt");

-- Constrângerile tabelului NOU, cu comparații explicite.
ALTER TABLE "contact_message" ADD CONSTRAINT "contact_message_status_check" CHECK (
  "status" IS NOT NULL AND "status" IN ('new', 'read', 'resolved', 'spam')
);

ALTER TABLE "contact_message" ADD CONSTRAINT "contact_message_resolved_check" CHECK (
  ("status" = 'resolved' AND "resolvedBy" IS NOT NULL AND "resolvedAt" IS NOT NULL)
  OR ("status" <> 'resolved' AND "resolvedBy" IS NULL AND "resolvedAt" IS NULL)
);

ALTER TABLE "contact_message" ADD CONSTRAINT "contact_message_lengths_check" CHECK (
  "name" IS NOT NULL AND char_length(btrim("name")) BETWEEN 1 AND 120
  AND "email" IS NOT NULL AND char_length("email") BETWEEN 3 AND 254
  AND ("phone" IS NULL OR ("phone" IS NOT NULL AND char_length(btrim("phone")) BETWEEN 1 AND 40))
  AND ("subject" IS NULL OR ("subject" IS NOT NULL AND char_length(btrim("subject")) BETWEEN 1 AND 200))
  AND "message" IS NOT NULL AND char_length(btrim("message")) BETWEEN 1 AND 5000
  AND "consentTextVersion" IS NOT NULL AND char_length("consentTextVersion") BETWEEN 1 AND 40
);
