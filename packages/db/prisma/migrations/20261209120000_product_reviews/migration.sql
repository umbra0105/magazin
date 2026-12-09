-- Faza 17b: recenzii de produs. DOAR tabele noi (review, product_review_summary, review_request, review_request_opt_out); nimic existent nu se schimbă.

-- CreateTable
CREATE TABLE "review" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "orderId" TEXT,
    "rating" INTEGER NOT NULL,
    "title" TEXT,
    "body" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "rejectionReason" TEXT,
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "moderatedAt" TIMESTAMP(3),
    "moderatedById" TEXT,
    "reply" TEXT,
    "repliedAt" TIMESTAMP(3),
    "repliedById" TEXT,
    "editedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "review_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_review_summary" (
    "productId" TEXT NOT NULL,
    "approvedCount" INTEGER NOT NULL DEFAULT 0,
    "ratingSum" INTEGER NOT NULL DEFAULT 0,
    "count1" INTEGER NOT NULL DEFAULT 0,
    "count2" INTEGER NOT NULL DEFAULT 0,
    "count3" INTEGER NOT NULL DEFAULT 0,
    "count4" INTEGER NOT NULL DEFAULT 0,
    "count5" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "product_review_summary_pkey" PRIMARY KEY ("productId")
);

-- CreateTable
CREATE TABLE "review_request" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "skipReason" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "review_request_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "review_request_opt_out" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "review_request_opt_out_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "review_productId_status_createdAt_idx" ON "review"("productId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "review_status_createdAt_idx" ON "review"("status", "createdAt");

-- CreateIndex
CREATE INDEX "review_orderId_idx" ON "review"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "review_customerId_productId_key" ON "review"("customerId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "review_request_orderId_key" ON "review_request"("orderId");

-- CreateIndex
CREATE INDEX "review_request_customerId_idx" ON "review_request"("customerId");

-- CreateIndex
CREATE INDEX "review_request_status_createdAt_idx" ON "review_request"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "review_request_opt_out_customerId_key" ON "review_request_opt_out"("customerId");

-- AddForeignKey
ALTER TABLE "review" ADD CONSTRAINT "review_productId_fkey" FOREIGN KEY ("productId") REFERENCES "product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review" ADD CONSTRAINT "review_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review" ADD CONSTRAINT "review_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "customer_order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_review_summary" ADD CONSTRAINT "product_review_summary_productId_fkey" FOREIGN KEY ("productId") REFERENCES "product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_request" ADD CONSTRAINT "review_request_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "customer_order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_request" ADD CONSTRAINT "review_request_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_request_opt_out" ADD CONSTRAINT "review_request_opt_out_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Constrângerile tabelelor NOI, cu comparații explicite (IS NULL / IS NOT NULL) pe fiecare coloană: un CHECK cu rezultat NULL TRECE.

-- review: valorile
ALTER TABLE "review" ADD CONSTRAINT "review_rating_check" CHECK ("rating" IS NOT NULL AND "rating" BETWEEN 1 AND 5);

ALTER TABLE "review" ADD CONSTRAINT "review_title_check" CHECK (
  "title" IS NULL OR char_length(btrim("title")) BETWEEN 1 AND 100
);

ALTER TABLE "review" ADD CONSTRAINT "review_body_check" CHECK (
  "body" IS NOT NULL AND char_length(btrim("body")) BETWEEN 1 AND 5000
);

ALTER TABLE "review" ADD CONSTRAINT "review_display_name_check" CHECK (
  "displayName" IS NOT NULL AND char_length(btrim("displayName")) BETWEEN 1 AND 80
);

ALTER TABLE "review" ADD CONSTRAINT "review_status_check" CHECK (
  "status" IS NOT NULL AND "status" IN ('pending', 'approved', 'rejected')
);

-- Motivul respingerii: nenul exact când recenzia e respinsă, și numai din lista fixă (niciodată «după stele»).
ALTER TABLE "review" ADD CONSTRAINT "review_rejection_check" CHECK (
  ("status" = 'rejected'
    AND "rejectionReason" IS NOT NULL
    AND "rejectionReason" IN ('abusive', 'personal_data', 'spam', 'off_topic', 'duplicate', 'suspected_fake'))
  OR ("status" <> 'rejected' AND "rejectionReason" IS NULL)
);

-- Decizia: în așteptare nu are decizie consemnată; aprobată sau respinsă are ambele câmpuri.
ALTER TABLE "review" ADD CONSTRAINT "review_moderation_check" CHECK (
  ("status" = 'pending' AND "moderatedAt" IS NULL AND "moderatedById" IS NULL)
  OR ("status" IN ('approved', 'rejected') AND "moderatedAt" IS NOT NULL AND "moderatedById" IS NOT NULL)
);

-- Răspunsul magazinului: toate trei nule sau toate trei setate.
ALTER TABLE "review" ADD CONSTRAINT "review_reply_check" CHECK (
  ("reply" IS NULL AND "repliedAt" IS NULL AND "repliedById" IS NULL)
  OR ("reply" IS NOT NULL AND "repliedAt" IS NOT NULL AND "repliedById" IS NOT NULL
      AND char_length(btrim("reply")) BETWEEN 1 AND 1000)
);

-- product_review_summary: numărătorile și sumele trebuie să se potrivească între ele.
ALTER TABLE "product_review_summary" ADD CONSTRAINT "product_review_summary_nonnegative_check" CHECK (
  "approvedCount" IS NOT NULL AND "approvedCount" >= 0
  AND "ratingSum" IS NOT NULL AND "ratingSum" >= 0
  AND "count1" IS NOT NULL AND "count1" >= 0
  AND "count2" IS NOT NULL AND "count2" >= 0
  AND "count3" IS NOT NULL AND "count3" >= 0
  AND "count4" IS NOT NULL AND "count4" >= 0
  AND "count5" IS NOT NULL AND "count5" >= 0
);

ALTER TABLE "product_review_summary" ADD CONSTRAINT "product_review_summary_count_check" CHECK (
  "approvedCount" IS NOT NULL
  AND "count1" IS NOT NULL AND "count2" IS NOT NULL AND "count3" IS NOT NULL
  AND "count4" IS NOT NULL AND "count5" IS NOT NULL
  AND "approvedCount" = "count1" + "count2" + "count3" + "count4" + "count5"
);

ALTER TABLE "product_review_summary" ADD CONSTRAINT "product_review_summary_sum_check" CHECK (
  "ratingSum" IS NOT NULL
  AND "count1" IS NOT NULL AND "count2" IS NOT NULL AND "count3" IS NOT NULL
  AND "count4" IS NOT NULL AND "count5" IS NOT NULL
  AND "ratingSum" = "count1" + 2 * "count2" + 3 * "count3" + 4 * "count4" + 5 * "count5"
);

-- review_request
ALTER TABLE "review_request" ADD CONSTRAINT "review_request_status_check" CHECK (
  "status" IS NOT NULL AND "status" IN ('queued', 'sent', 'skipped')
);

ALTER TABLE "review_request" ADD CONSTRAINT "review_request_skip_check" CHECK (
  ("status" = 'skipped' AND "skipReason" IS NOT NULL AND char_length(btrim("skipReason")) BETWEEN 1 AND 100)
  OR ("status" <> 'skipped' AND "skipReason" IS NULL)
);

ALTER TABLE "review_request" ADD CONSTRAINT "review_request_sent_check" CHECK (
  ("status" = 'sent' AND "sentAt" IS NOT NULL)
  OR ("status" <> 'sent' AND "sentAt" IS NULL)
);
