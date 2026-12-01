-- AlterTable
ALTER TABLE "product" ADD COLUMN     "isGiftVoucher" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "cart_item" ADD COLUMN     "giftMessage" TEXT,
ADD COLUMN     "giftRecipientEmail" TEXT;

-- AlterTable
ALTER TABLE "customer_order" ADD COLUMN     "voucherAmountMinor" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "voucherConsentAt" TIMESTAMP(3),
ADD COLUMN     "voucherConsentText" TEXT,
ADD COLUMN     "voucherConsentVersion" TEXT,
ADD COLUMN     "voucherId" TEXT,
ADD COLUMN     "voucherShippingMinor" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "order_line" ADD COLUMN     "giftMessage" TEXT,
ADD COLUMN     "giftRecipientEmail" TEXT,
ADD COLUMN     "isGiftVoucher" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "voucherShareMinor" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "return_request" ADD COLUMN     "voucherForfeitedMinor" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "voucherMinor" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "voucherShippingMinor" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "return_item" ADD COLUMN     "voucherShareMinor" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "voucher" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "initialValueMinor" INTEGER NOT NULL,
    "balanceMinor" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'RON',
    "status" TEXT NOT NULL DEFAULT 'active',
    "issuedToEmail" TEXT,
    "message" TEXT,
    "issuedBy" TEXT,
    "purchasedOrderId" TEXT,
    "purchasedOrderLineId" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "warnedAt" TIMESTAMP(3),
    "isTransferable" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "voucher_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voucher_transaction" (
    "id" TEXT NOT NULL,
    "seq" BIGSERIAL NOT NULL,
    "voucherId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "balanceAfterMinor" INTEGER NOT NULL DEFAULT 0,
    "orderId" TEXT,
    "reason" TEXT,
    "actorId" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "voucher_transaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "voucher_code_key" ON "voucher"("code");

-- CreateIndex
CREATE UNIQUE INDEX "voucher_purchasedOrderLineId_key" ON "voucher"("purchasedOrderLineId");

-- CreateIndex
CREATE INDEX "voucher_status_expiresAt_idx" ON "voucher"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "voucher_issuedToEmail_idx" ON "voucher"("issuedToEmail");

-- CreateIndex
CREATE INDEX "voucher_purchasedOrderId_idx" ON "voucher"("purchasedOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "voucher_transaction_seq_key" ON "voucher_transaction"("seq");

-- CreateIndex
CREATE UNIQUE INDEX "voucher_transaction_idempotencyKey_key" ON "voucher_transaction"("idempotencyKey");

-- CreateIndex
CREATE INDEX "voucher_transaction_voucherId_seq_idx" ON "voucher_transaction"("voucherId", "seq");

-- CreateIndex
CREATE INDEX "voucher_transaction_orderId_idx" ON "voucher_transaction"("orderId");

-- CreateIndex
CREATE INDEX "voucher_transaction_type_createdAt_idx" ON "voucher_transaction"("type", "createdAt");

-- CreateIndex
CREATE INDEX "customer_order_voucherId_idx" ON "customer_order"("voucherId");

-- AddForeignKey
ALTER TABLE "customer_order" ADD CONSTRAINT "customer_order_voucherId_fkey" FOREIGN KEY ("voucherId") REFERENCES "voucher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voucher_transaction" ADD CONSTRAINT "voucher_transaction_voucherId_fkey" FOREIGN KEY ("voucherId") REFERENCES "voucher"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ===========================================================================
-- Faza 15c: constrângeri și triggere. Aditiv: nicio tabelă sau coloană ștearsă și niciun rând atins. Singurele reguli
-- ÎNLOCUITE (autorizate de utilizator la 2026-11-30), toate EXTINDERI ale celor vechi: `customer_order_payment_method_check`,
-- `customer_order_reservation_check`, `customer_order_retry_deadline_check`, `invoice_line_kind_check` și
-- `invoice_line_source_check`. Nicio altă constrângere sau trigger existent nu se atinge. O constrângere adăugată fără
-- NOT VALID verifică toate rândurile existente. Orice CHECK compus compară explicit.
-- ===========================================================================

-- Comanda acoperită integral cu voucher: metoda «voucher», fără rezervare și fără termen de reîncercare.
ALTER TABLE "customer_order" DROP CONSTRAINT "customer_order_payment_method_check";
ALTER TABLE "customer_order" ADD CONSTRAINT "customer_order_payment_method_check"
    CHECK ("paymentMethod" IN ('cod', 'bank_transfer', 'card', 'voucher'));
ALTER TABLE "customer_order" DROP CONSTRAINT "customer_order_reservation_check";
ALTER TABLE "customer_order" ADD CONSTRAINT "customer_order_reservation_check" CHECK (
    ("paymentMethod" = 'cod' AND "reservationExpiresAt" IS NULL)
    OR ("paymentMethod" = 'bank_transfer' AND "reservationExpiresAt" IS NOT NULL)
    OR ("paymentMethod" = 'card' AND "reservationExpiresAt" IS NOT NULL)
    OR ("paymentMethod" = 'voucher' AND "reservationExpiresAt" IS NULL)
);
ALTER TABLE "customer_order" DROP CONSTRAINT "customer_order_retry_deadline_check";
ALTER TABLE "customer_order" ADD CONSTRAINT "customer_order_retry_deadline_check" CHECK (
    ("paymentMethod" = 'card' AND "paymentRetryDeadlineAt" IS NOT NULL)
    OR ("paymentMethod" IN ('cod', 'bank_transfer') AND "paymentRetryDeadlineAt" IS NULL)
    OR ("paymentMethod" = 'voucher' AND "paymentRetryDeadlineAt" IS NULL)
);

-- Linia negativă de voucher de pe factură: fel nou, fără SKU; legată de linia comenzii, în afară de cea de pe transport.
-- Sumele rămân pozitive în bază (`invoice_line_amounts_check` și `invoice_amounts_check` sunt neschimbate).
ALTER TABLE "invoice_line" DROP CONSTRAINT "invoice_line_kind_check";
ALTER TABLE "invoice_line" ADD CONSTRAINT "invoice_line_kind_check"
    CHECK ("kind" IN ('product', 'shipping', 'cod_fee', 'discount', 'voucher'));
ALTER TABLE "invoice_line" DROP CONSTRAINT "invoice_line_source_check";
ALTER TABLE "invoice_line" ADD CONSTRAINT "invoice_line_source_check" CHECK (
    ("kind" = 'product' AND "orderLineId" IS NOT NULL AND "sku" IS NOT NULL)
    OR ("kind" IN ('shipping', 'cod_fee') AND "orderLineId" IS NULL AND "sku" IS NULL)
    OR ("kind" = 'discount' AND "orderLineId" IS NOT NULL AND "sku" IS NULL)
    OR ("kind" = 'voucher' AND "sku" IS NULL)
);

-- ------------------------------------------------------------------ CHECK-uri NOI pe coloanele noi ale tabelelor existente

ALTER TABLE "customer_order" ADD CONSTRAINT "customer_order_voucher_amount_check" CHECK (
  ("voucherAmountMinor" = 0 AND "voucherId" IS NULL AND "voucherShippingMinor" = 0)
  OR ("voucherAmountMinor" > 0 AND "voucherId" IS NOT NULL
      AND "voucherAmountMinor" <= "totalMinor"
      AND "voucherShippingMinor" >= 0
      AND "voucherShippingMinor" <= "shippingMinor"
      AND "voucherShippingMinor" <= "voucherAmountMinor")
);
-- metoda «voucher» înseamnă că voucherul acoperă tot totalul, și invers (totalul comenzii e mereu > 0)
ALTER TABLE "customer_order" ADD CONSTRAINT "customer_order_voucher_method_check" CHECK (
  ("paymentMethod" = 'voucher' AND "voucherAmountMinor" = "totalMinor")
  OR ("paymentMethod" <> 'voucher' AND "voucherAmountMinor" < "totalMinor")
);
-- la o comandă cu voucher nu există ramburs
ALTER TABLE "customer_order" ADD CONSTRAINT "customer_order_voucher_cod_check"
  CHECK ("paymentMethod" <> 'cod' OR "voucherAmountMinor" = 0);
-- pe aceeași comandă fie puncte, fie voucher (decizia utilizatorului, 2026-11-30)
ALTER TABLE "customer_order" ADD CONSTRAINT "customer_order_voucher_points_check"
  CHECK ("voucherAmountMinor" = 0 OR "loyaltyPointsUsed" = 0);
ALTER TABLE "customer_order" ADD CONSTRAINT "customer_order_voucher_consent_check" CHECK (
  ("voucherConsentAt" IS NULL AND "voucherConsentText" IS NULL AND "voucherConsentVersion" IS NULL)
  OR ("voucherConsentAt" IS NOT NULL
      AND "voucherConsentText" IS NOT NULL AND length(btrim("voucherConsentText")) > 0
      AND "voucherConsentVersion" IS NOT NULL AND length(btrim("voucherConsentVersion")) > 0)
);

ALTER TABLE "order_line" ADD CONSTRAINT "order_line_voucher_share_check" CHECK (
  "voucherShareMinor" >= 0
  AND "voucherShareMinor" <= "lineTotalMinor" - "loyaltyDiscountMinor"
  AND ("isGiftVoucher" = false OR "voucherShareMinor" = 0)
);
-- destinatarul și mesajul există doar pe linia unui voucher cadou (digitală); pot lipsi după anonimizare
ALTER TABLE "order_line" ADD CONSTRAINT "order_line_gift_voucher_check" CHECK (
  ("isGiftVoucher" = false AND "giftRecipientEmail" IS NULL AND "giftMessage" IS NULL)
  OR ("isGiftVoucher" = true AND "isDigital" = true
      AND ("giftMessage" IS NULL OR char_length("giftMessage") <= 500))
);

ALTER TABLE "return_request" ADD CONSTRAINT "return_request_voucher_check" CHECK (
  "voucherMinor" >= 0
  AND "voucherShippingMinor" >= 0 AND "voucherShippingMinor" <= "voucherMinor"
  AND "voucherForfeitedMinor" >= 0 AND "voucherForfeitedMinor" <= "voucherMinor"
);
ALTER TABLE "return_item" ADD CONSTRAINT "return_item_voucher_check" CHECK ("voucherShareMinor" >= 0);

-- ------------------------------------------------------------------------------------------- triggere NOI pe coloanele noi

CREATE FUNCTION "customer_order_voucher_immutable"() RETURNS trigger AS $$
BEGIN
  IF NEW."voucherId" IS DISTINCT FROM OLD."voucherId"
    OR NEW."voucherAmountMinor" IS DISTINCT FROM OLD."voucherAmountMinor"
    OR NEW."voucherShippingMinor" IS DISTINCT FROM OLD."voucherShippingMinor"
    OR NEW."voucherConsentAt" IS DISTINCT FROM OLD."voucherConsentAt"
    OR NEW."voucherConsentText" IS DISTINCT FROM OLD."voucherConsentText"
    OR NEW."voucherConsentVersion" IS DISTINCT FROM OLD."voucherConsentVersion" THEN
    RAISE EXCEPTION 'Comanda este un snapshot imuabil: instantaneul voucherului nu se modifică după plasare';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "customer_order_voucher_immutable_trg" BEFORE UPDATE ON "customer_order"
  FOR EACH ROW EXECUTE FUNCTION "customer_order_voucher_immutable"();

-- destinatarul și mesajul se pot doar goli (anonimizare la ștergerea contului)
CREATE FUNCTION "order_line_voucher_immutable"() RETURNS trigger AS $$
BEGIN
  IF NEW."isGiftVoucher" IS DISTINCT FROM OLD."isGiftVoucher"
    OR NEW."voucherShareMinor" IS DISTINCT FROM OLD."voucherShareMinor"
    OR (NEW."giftRecipientEmail" IS NOT NULL AND NEW."giftRecipientEmail" IS DISTINCT FROM OLD."giftRecipientEmail")
    OR (NEW."giftMessage" IS NOT NULL AND NEW."giftMessage" IS DISTINCT FROM OLD."giftMessage") THEN
    RAISE EXCEPTION 'Linia de comandă este un snapshot imuabil: instantaneul voucherului nu se modifică';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "order_line_voucher_immutable_trg" BEFORE UPDATE ON "order_line"
  FOR EACH ROW EXECUTE FUNCTION "order_line_voucher_immutable"();

-- suma voucherului de pe comandă = părțile de pe linii + partea de pe transport (verificată la COMMIT; trigger separat de
-- `order_totals_integrity`, care rămâne neschimbat)
CREATE FUNCTION "voucher_totals_integrity"() RETURNS trigger AS $$
DECLARE
  oid text;
  ord record;
  shares bigint;
BEGIN
  IF TG_TABLE_NAME = 'customer_order' THEN
    oid := NEW."id";
  ELSIF TG_OP = 'DELETE' THEN
    oid := OLD."orderId";
  ELSE
    oid := NEW."orderId";
  END IF;
  SELECT "number", "voucherAmountMinor", "voucherShippingMinor" INTO ord FROM "customer_order" WHERE "id" = oid;
  IF NOT FOUND THEN
    RETURN NULL; -- comanda a fost ștearsă în aceeași tranzacție
  END IF;
  SELECT COALESCE(sum("voucherShareMinor"), 0) INTO shares FROM "order_line" WHERE "orderId" = oid;
  IF shares + ord."voucherShippingMinor" <> ord."voucherAmountMinor" THEN
    RAISE EXCEPTION 'voucher_totals_integrity: comanda %: voucherul (%) nu e suma părților de pe linii (%) și de pe transport (%)',
      ord."number", ord."voucherAmountMinor", shares, ord."voucherShippingMinor";
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
CREATE CONSTRAINT TRIGGER "customer_order_voucher_totals_trg" AFTER INSERT OR UPDATE ON "customer_order"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "voucher_totals_integrity"();
CREATE CONSTRAINT TRIGGER "order_line_voucher_totals_trg" AFTER INSERT OR UPDATE OR DELETE ON "order_line"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "voucher_totals_integrity"();

-- ------------------------------------------------------------------------------------------------ voucherul și registrul

ALTER TABLE "voucher" ADD CONSTRAINT "voucher_value_check" CHECK (
  "initialValueMinor" > 0 AND "balanceMinor" >= 0 AND "balanceMinor" <= "initialValueMinor"
);
ALTER TABLE "voucher" ADD CONSTRAINT "voucher_status_check" CHECK (
  "status" = 'active' OR ("status" IN ('used', 'expired', 'cancelled') AND "balanceMinor" = 0)
);
ALTER TABLE "voucher" ADD CONSTRAINT "voucher_code_check" CHECK ("code" ~ '^[A-Z0-9]{16,40}$');
ALTER TABLE "voucher" ADD CONSTRAINT "voucher_message_check"
  CHECK ("message" IS NULL OR char_length("message") <= 500);
ALTER TABLE "voucher" ADD CONSTRAINT "voucher_purchase_check" CHECK (
  ("purchasedOrderId" IS NULL AND "purchasedOrderLineId" IS NULL)
  OR ("purchasedOrderId" IS NOT NULL AND "purchasedOrderLineId" IS NOT NULL)
);

ALTER TABLE "voucher_transaction" ADD CONSTRAINT "voucher_transaction_type_check"
  CHECK ("type" IN ('issue', 'redeem', 'release', 'refund', 'adjust', 'expire', 'cancel'));
ALTER TABLE "voucher_transaction" ADD CONSTRAINT "voucher_transaction_sign_check" CHECK (
  ("type" IN ('issue', 'release', 'refund') AND "amountMinor" > 0)
  OR ("type" IN ('redeem', 'adjust', 'expire') AND "amountMinor" < 0)
  OR ("type" = 'cancel' AND "amountMinor" <= 0)
);
ALTER TABLE "voucher_transaction" ADD CONSTRAINT "voucher_transaction_order_check" CHECK (
  ("type" IN ('redeem', 'release', 'refund') AND "orderId" IS NOT NULL)
  OR ("type" IN ('adjust', 'expire') AND "orderId" IS NULL)
  OR "type" IN ('issue', 'cancel')
);
ALTER TABLE "voucher_transaction" ADD CONSTRAINT "voucher_transaction_admin_check" CHECK (
  ("type" IN ('adjust', 'cancel') AND "reason" IS NOT NULL AND length(btrim("reason")) > 0
      AND "actorId" IS NOT NULL)
  OR ("type" NOT IN ('adjust', 'cancel') AND "actorId" IS NULL)
);
CREATE UNIQUE INDEX "voucher_transaction_issue_uq" ON "voucher_transaction"("voucherId") WHERE "type" = 'issue';

-- Voucherul: se naște activ, cu soldul 0; soldul și statusul le schimbă DOAR triggerul registrului (adâncime ≥ 2). Codul,
-- valoarea, comanda de cumpărare și data de expirare nu se schimbă. Excepție doar pentru date, cu variabila de sesiune pusă
-- EXCLUSIV de scriptul de dezvoltare `dev:voucher` (un test de arhitectură păzește că aplicația nu o folosește).
CREATE FUNCTION "voucher_guard"() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."balanceMinor" <> 0 OR NEW."status" <> 'active' THEN
      RAISE EXCEPTION 'voucher_balance: un voucher nou e activ și pornește de la soldul 0' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW."id" IS DISTINCT FROM OLD."id"
    OR NEW."code" IS DISTINCT FROM OLD."code"
    OR NEW."initialValueMinor" IS DISTINCT FROM OLD."initialValueMinor"
    OR NEW."currency" IS DISTINCT FROM OLD."currency"
    OR NEW."purchasedOrderId" IS DISTINCT FROM OLD."purchasedOrderId"
    OR NEW."purchasedOrderLineId" IS DISTINCT FROM OLD."purchasedOrderLineId" THEN
    RAISE EXCEPTION 'voucher_frozen: datele unui voucher nu se modifică' USING ERRCODE = 'check_violation';
  END IF;
  IF (NEW."expiresAt" IS DISTINCT FROM OLD."expiresAt" OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt")
    AND COALESCE(current_setting('ecom.dev_voucher_dates', true), '') <> 'on' THEN
    RAISE EXCEPTION 'voucher_frozen: data de expirare a unui voucher nu se modifică' USING ERRCODE = 'check_violation';
  END IF;
  IF (NEW."balanceMinor" IS DISTINCT FROM OLD."balanceMinor" OR NEW."status" IS DISTINCT FROM OLD."status")
    AND pg_trigger_depth() < 2 THEN
    RAISE EXCEPTION 'voucher_balance: soldul și statusul nu se editează direct; se scrie un rând în registru'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "voucher_guard_trg" BEFORE INSERT OR UPDATE ON "voucher"
  FOR EACH ROW EXECUTE FUNCTION "voucher_guard"();

-- Rândul de registru: blochează voucherul (cererile simultane se serializează), verifică regulile și calculează soldul de după.
CREATE FUNCTION "voucher_transaction_prepare"() RETURNS trigger AS $$
DECLARE
  v record;
  rows_before integer;
BEGIN
  SELECT "balanceMinor", "initialValueMinor", "status", "expiresAt" INTO v
    FROM "voucher" WHERE "id" = NEW."voucherId" FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'voucher_missing: voucherul nu există' USING ERRCODE = 'foreign_key_violation';
  END IF;
  SELECT count(*) INTO rows_before FROM "voucher_transaction" WHERE "voucherId" = NEW."voucherId";
  IF (rows_before = 0 AND (NEW."type" <> 'issue' OR NEW."amountMinor" <> v."initialValueMinor"))
    OR (rows_before > 0 AND NEW."type" = 'issue') THEN
    RAISE EXCEPTION 'voucher_ledger_issue: prima mișcare, și numai ea, e emiterea cu exact valoarea voucherului'
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."type" = 'issue' THEN
    NEW."balanceAfterMinor" := NEW."amountMinor";
    RETURN NEW;
  END IF;
  -- pe un voucher anulat nu se mai întoarce și nu se mai ia nimic
  IF v."status" = 'cancelled' THEN
    RAISE EXCEPTION 'voucher_ledger_state: voucherul e anulat' USING ERRCODE = 'check_violation';
  END IF;
  NEW."balanceAfterMinor" := v."balanceMinor" + NEW."amountMinor";
  IF NEW."balanceAfterMinor" < 0 OR NEW."balanceAfterMinor" > v."initialValueMinor" THEN
    RAISE EXCEPTION 'voucher_ledger_balance: soldul ar ieși din limite (sold %, mișcare %)', v."balanceMinor", NEW."amountMinor"
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."type" = 'redeem' THEN
    IF v."status" <> 'active' THEN
      RAISE EXCEPTION 'voucher_ledger_state: voucherul nu e activ' USING ERRCODE = 'check_violation';
    END IF;
    IF v."expiresAt" <= (now() AT TIME ZONE 'utc') THEN
      RAISE EXCEPTION 'voucher_ledger_expired: voucherul a expirat' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "voucher_transaction_prepare_trg" BEFORE INSERT ON "voucher_transaction"
  FOR EACH ROW EXECUTE FUNCTION "voucher_transaction_prepare"();

-- La emitere soldul pornește de la 0 și devine valoarea voucherului; celelalte mișcări se adună la sold.
CREATE FUNCTION "voucher_transaction_apply"() RETURNS trigger AS $$
DECLARE
  new_balance INTEGER;
BEGIN
  UPDATE "voucher" SET
      "balanceMinor" = "balanceMinor" + NEW."amountMinor",
      "status" = CASE
        WHEN NEW."type" = 'cancel' THEN 'cancelled'
        WHEN NEW."type" = 'expire' THEN 'expired'
        WHEN "balanceMinor" + NEW."amountMinor" = 0 THEN 'used'
        ELSE 'active'
      END,
      "updatedAt" = (now() AT TIME ZONE 'utc')
    WHERE "id" = NEW."voucherId" RETURNING "balanceMinor" INTO new_balance;
  IF new_balance IS DISTINCT FROM NEW."balanceAfterMinor" THEN
    RAISE EXCEPTION 'voucher_ledger_multi_row: o singură mișcare de voucher pe instrucțiune';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "voucher_transaction_apply_trg" AFTER INSERT ON "voucher_transaction"
  FOR EACH ROW EXECUTE FUNCTION "voucher_transaction_apply"();

-- Imuabilitate: rândurile registrului nu se modifică și nu se șterg direct. Ștergerea prin cascadă din voucher rămâne posibilă
-- doar la curățarea datelor de test (aplicația nu șterge niciodată un voucher: gardă în teste).
CREATE FUNCTION "voucher_ledger_immutable"() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'voucher_ledger_immutable: rândurile registrului de vouchere nu se modifică';
  END IF;
  IF pg_trigger_depth() = 1 THEN
    RAISE EXCEPTION 'voucher_ledger_immutable: rândurile registrului de vouchere nu se șterg';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "voucher_transaction_immutable_trg" BEFORE UPDATE OR DELETE ON "voucher_transaction"
  FOR EACH ROW EXECUTE FUNCTION "voucher_ledger_immutable"();
