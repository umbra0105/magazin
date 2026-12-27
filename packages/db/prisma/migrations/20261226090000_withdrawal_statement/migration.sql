-- Declarația de retragere din contract (OUG 34/2014 art. 11^1, introdus prin OUG 18/2026).
-- Doar adăugare: un tabel nou. Nu modifică și nu șterge nimic din datele existente.

CREATE TABLE "withdrawal_statement" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "orderRef" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "items" TEXT,
    "orderId" TEXT,
    "orderMatch" TEXT NOT NULL,
    "deadline" TEXT NOT NULL,
    "hasException" BOOLEAN NOT NULL DEFAULT false,
    "clientKey" TEXT NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL,
    "handledAt" TIMESTAMP(3),
    "handledBy" TEXT,
    "handledNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "withdrawal_statement_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "withdrawal_statement_number_key" ON "withdrawal_statement"("number");
CREATE UNIQUE INDEX "withdrawal_statement_clientKey_key" ON "withdrawal_statement"("clientKey");
CREATE INDEX "withdrawal_statement_orderId_idx" ON "withdrawal_statement"("orderId");
CREATE INDEX "withdrawal_statement_handledAt_submittedAt_idx" ON "withdrawal_statement"("handledAt", "submittedAt");
CREATE INDEX "withdrawal_statement_email_idx" ON "withdrawal_statement"("email");

ALTER TABLE "withdrawal_statement" ADD CONSTRAINT "withdrawal_statement_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "customer_order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "withdrawal_statement" ADD CONSTRAINT "withdrawal_statement_order_match_check"
    CHECK ("orderMatch" IN ('matched', 'email_mismatch', 'not_found'));
ALTER TABLE "withdrawal_statement" ADD CONSTRAINT "withdrawal_statement_deadline_check"
    CHECK ("deadline" IN ('within', 'expired', 'unknown'));
ALTER TABLE "withdrawal_statement" ADD CONSTRAINT "withdrawal_statement_handled_check"
    CHECK (
        ("handledAt" IS NULL AND "handledBy" IS NULL AND "handledNote" IS NULL)
        OR ("handledAt" IS NOT NULL AND "handledBy" IS NOT NULL)
    );
ALTER TABLE "withdrawal_statement" ADD CONSTRAINT "withdrawal_statement_not_found_check"
    CHECK ("orderMatch" <> 'not_found' OR "orderId" IS NULL);
