-- Faza 17c: newsletter cu dublu opt-in, cupon de bun venit și coș abandonat. DOAR tabele noi (newsletter_subscriber, newsletter_welcome_coupon,
-- abandoned_cart_reminder); nimic existent nu se schimbă (nicio coloană nouă pe tabele existente, nicio constrângere sau trigger existent atins).
-- CreateTable
CREATE TABLE "newsletter_subscriber" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "source" TEXT NOT NULL,
    "userId" TEXT,
    "consentText" TEXT NOT NULL,
    "consentAt" TIMESTAMP(3) NOT NULL,
    "confirmedAt" TIMESTAMP(3),
    "unsubscribedAt" TIMESTAMP(3),
    "lastConfirmationSentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "newsletter_subscriber_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "newsletter_welcome_coupon" (
    "id" TEXT NOT NULL,
    "subscriberId" TEXT NOT NULL,
    "discountId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "newsletter_welcome_coupon_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "abandoned_cart_reminder" (
    "id" TEXT NOT NULL,
    "cartId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "step" INTEGER NOT NULL,
    "episodeAt" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "skipReason" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "abandoned_cart_reminder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "newsletter_subscriber_email_key" ON "newsletter_subscriber"("email");

-- CreateIndex
CREATE UNIQUE INDEX "newsletter_subscriber_userId_key" ON "newsletter_subscriber"("userId");

-- CreateIndex
CREATE INDEX "newsletter_subscriber_status_createdAt_idx" ON "newsletter_subscriber"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "newsletter_welcome_coupon_subscriberId_key" ON "newsletter_welcome_coupon"("subscriberId");

-- CreateIndex
CREATE UNIQUE INDEX "newsletter_welcome_coupon_discountId_key" ON "newsletter_welcome_coupon"("discountId");

-- CreateIndex
CREATE INDEX "abandoned_cart_reminder_userId_createdAt_idx" ON "abandoned_cart_reminder"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "abandoned_cart_reminder_status_createdAt_idx" ON "abandoned_cart_reminder"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "abandoned_cart_reminder_cartId_step_episodeAt_key" ON "abandoned_cart_reminder"("cartId", "step", "episodeAt");

-- AddForeignKey
ALTER TABLE "newsletter_subscriber" ADD CONSTRAINT "newsletter_subscriber_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "newsletter_welcome_coupon" ADD CONSTRAINT "newsletter_welcome_coupon_subscriberId_fkey" FOREIGN KEY ("subscriberId") REFERENCES "newsletter_subscriber"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "newsletter_welcome_coupon" ADD CONSTRAINT "newsletter_welcome_coupon_discountId_fkey" FOREIGN KEY ("discountId") REFERENCES "discount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "abandoned_cart_reminder" ADD CONSTRAINT "abandoned_cart_reminder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;



-- Constrângerile tabelelor NOI, cu comparații explicite (IS NULL / IS NOT NULL) pe fiecare coloană: un CHECK cu rezultat NULL TRECE.

-- newsletter_subscriber: valorile
ALTER TABLE "newsletter_subscriber" ADD CONSTRAINT "newsletter_subscriber_status_check" CHECK (
  "status" IS NOT NULL AND "status" IN ('pending', 'confirmed', 'unsubscribed')
);

ALTER TABLE "newsletter_subscriber" ADD CONSTRAINT "newsletter_subscriber_source_check" CHECK (
  "source" IS NOT NULL AND "source" IN ('footer', 'checkout', 'account')
);

-- Emailul se păstrează NORMALIZAT (litere mici, fără spații la capete), ca unicitatea să nu poată fi ocolită prin majuscule.
ALTER TABLE "newsletter_subscriber" ADD CONSTRAINT "newsletter_subscriber_email_check" CHECK (
  "email" IS NOT NULL
  AND "email" = lower(btrim("email"))
  AND char_length("email") BETWEEN 3 AND 254
  AND position('@' in "email") > 1
);

ALTER TABLE "newsletter_subscriber" ADD CONSTRAINT "newsletter_subscriber_consent_check" CHECK (
  "consentText" IS NOT NULL
  AND char_length(btrim("consentText")) BETWEEN 1 AND 1000
  AND "consentAt" IS NOT NULL
);

-- Starea și momentele: confirmat are confirmedAt (prima confirmare, păstrat și după dezabonare sau reabonare) și nu are unsubscribedAt;
-- dezabonat are unsubscribedAt; în așteptare nu are unsubscribedAt.
ALTER TABLE "newsletter_subscriber" ADD CONSTRAINT "newsletter_subscriber_status_state_check" CHECK (
  ("status" = 'pending' AND "unsubscribedAt" IS NULL)
  OR ("status" = 'confirmed' AND "confirmedAt" IS NOT NULL AND "unsubscribedAt" IS NULL)
  OR ("status" = 'unsubscribed' AND "unsubscribedAt" IS NOT NULL)
);

-- abandoned_cart_reminder
ALTER TABLE "abandoned_cart_reminder" ADD CONSTRAINT "abandoned_cart_reminder_step_check" CHECK (
  "step" IS NOT NULL AND "step" BETWEEN 1 AND 3
);

ALTER TABLE "abandoned_cart_reminder" ADD CONSTRAINT "abandoned_cart_reminder_status_check" CHECK (
  "status" IS NOT NULL AND "status" IN ('queued', 'sent', 'skipped')
);

ALTER TABLE "abandoned_cart_reminder" ADD CONSTRAINT "abandoned_cart_reminder_skip_check" CHECK (
  ("status" = 'skipped' AND "skipReason" IS NOT NULL AND char_length(btrim("skipReason")) BETWEEN 1 AND 100)
  OR ("status" <> 'skipped' AND "skipReason" IS NULL)
);

ALTER TABLE "abandoned_cart_reminder" ADD CONSTRAINT "abandoned_cart_reminder_sent_check" CHECK (
  ("status" = 'sent' AND "sentAt" IS NOT NULL)
  OR ("status" <> 'sent' AND "sentAt" IS NULL)
);
