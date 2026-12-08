-- AlterTable
ALTER TABLE "order_line" ADD COLUMN     "couponDiscountMinor" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "couponDiscountTaxMinor" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "discount" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "percentBps" INTEGER,
    "amountMinor" INTEGER,
    "maxDiscountMinor" INTEGER,
    "minSubtotalMinor" INTEGER,
    "excludedProductIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "excludedCategoryIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "customerGroupIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "notForDiscountedGroups" BOOLEAN NOT NULL DEFAULT false,
    "firstOrderOnly" BOOLEAN NOT NULL DEFAULT false,
    "usageLimit" INTEGER,
    "usageLimitPerCustomer" INTEGER,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "freeShippingClasses" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "maxShippingMinor" INTEGER,
    "batchId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "discount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "discount_usage" (
    "id" TEXT NOT NULL,
    "discountId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "customerKey" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "percentBps" INTEGER,
    "amountMinor" INTEGER,
    "discountMinor" INTEGER NOT NULL DEFAULT 0,
    "shippingDiscountMinor" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'active',
    "releasedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "discount_usage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cart_discount" (
    "cartId" TEXT NOT NULL,
    "discountId" TEXT NOT NULL,
    "appliedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cart_discount_pkey" PRIMARY KEY ("cartId")
);

-- CreateIndex
CREATE UNIQUE INDEX "discount_code_key" ON "discount"("code");

-- CreateIndex
CREATE INDEX "discount_createdAt_idx" ON "discount"("createdAt");

-- CreateIndex
CREATE INDEX "discount_batchId_idx" ON "discount"("batchId");

-- CreateIndex
CREATE UNIQUE INDEX "discount_usage_orderId_key" ON "discount_usage"("orderId");

-- CreateIndex
CREATE INDEX "discount_usage_discountId_status_idx" ON "discount_usage"("discountId", "status");

-- CreateIndex
CREATE INDEX "discount_usage_discountId_customerKey_idx" ON "discount_usage"("discountId", "customerKey");

-- CreateIndex
CREATE INDEX "cart_discount_discountId_idx" ON "cart_discount"("discountId");

-- AddForeignKey
ALTER TABLE "discount_usage" ADD CONSTRAINT "discount_usage_discountId_fkey" FOREIGN KEY ("discountId") REFERENCES "discount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discount_usage" ADD CONSTRAINT "discount_usage_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "customer_order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cart_discount" ADD CONSTRAINT "cart_discount_cartId_fkey" FOREIGN KEY ("cartId") REFERENCES "cart"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cart_discount" ADD CONSTRAINT "cart_discount_discountId_fkey" FOREIGN KEY ("discountId") REFERENCES "discount"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ===========================================================================
-- Faza 17a: constrângeri și triggere. Aditiv: nicio tabelă sau coloană ștearsă și niciun rând atins. Singura regulă
-- EXISTENTĂ schimbată (aprobată de utilizator la 2026-12-08) e funcția `order_totals_integrity`, înlocuită pe loc; triggerele
-- ei și toate celelalte constrângeri rămân neatinse. Orice CHECK compus compară explicit.
-- ===========================================================================

-- Cuponul: tipul, valoarea lui, ce are voie fiecare tip, limitele, intervalul și forma codului.
ALTER TABLE "discount" ADD CONSTRAINT "discount_type_check"
  CHECK ("type" IN ('percent', 'fixed', 'free_shipping'));
ALTER TABLE "discount" ADD CONSTRAINT "discount_value_check" CHECK (
  ("type" = 'percent' AND "percentBps" IS NOT NULL AND "percentBps" BETWEEN 1 AND 10000 AND "amountMinor" IS NULL)
  OR ("type" = 'fixed' AND "amountMinor" IS NOT NULL AND "amountMinor" > 0 AND "percentBps" IS NULL)
  OR ("type" = 'free_shipping' AND "percentBps" IS NULL AND "amountMinor" IS NULL)
);
ALTER TABLE "discount" ADD CONSTRAINT "discount_shipping_check" CHECK (
  ("type" = 'free_shipping' AND "maxDiscountMinor" IS NULL
      AND ("maxShippingMinor" IS NULL OR "maxShippingMinor" > 0)
      AND "freeShippingClasses" <@ ARRAY['standard', 'oversized', 'pallet']::text[])
  OR ("type" <> 'free_shipping' AND "maxShippingMinor" IS NULL AND cardinality("freeShippingClasses") = 0)
);
ALTER TABLE "discount" ADD CONSTRAINT "discount_limits_check" CHECK (
  ("maxDiscountMinor" IS NULL OR "maxDiscountMinor" > 0)
  AND ("minSubtotalMinor" IS NULL OR "minSubtotalMinor" > 0)
  AND ("usageLimit" IS NULL OR "usageLimit" > 0)
  AND ("usageLimitPerCustomer" IS NULL OR "usageLimitPerCustomer" > 0)
);
ALTER TABLE "discount" ADD CONSTRAINT "discount_lists_check" CHECK (
  "excludedProductIds" IS NOT NULL AND "excludedCategoryIds" IS NOT NULL
  AND "customerGroupIds" IS NOT NULL AND "freeShippingClasses" IS NOT NULL
);
ALTER TABLE "discount" ADD CONSTRAINT "discount_interval_check" CHECK (
  "startsAt" IS NULL OR "endsAt" IS NULL
  OR ("startsAt" IS NOT NULL AND "endsAt" IS NOT NULL AND "endsAt" > "startsAt")
);
ALTER TABLE "discount" ADD CONSTRAINT "discount_name_check" CHECK (char_length(btrim("name")) BETWEEN 1 AND 120);
ALTER TABLE "discount" ADD CONSTRAINT "discount_code_check" CHECK ("code" ~ '^[A-Z0-9][A-Z0-9-]{2,39}$');

-- Utilizarea: instantaneul regulii, sumele ei și starea.
ALTER TABLE "discount_usage" ADD CONSTRAINT "discount_usage_value_check" CHECK (
  ("type" = 'percent' AND "percentBps" IS NOT NULL AND "percentBps" BETWEEN 1 AND 10000 AND "amountMinor" IS NULL)
  OR ("type" = 'fixed' AND "amountMinor" IS NOT NULL AND "amountMinor" > 0 AND "percentBps" IS NULL)
  OR ("type" = 'free_shipping' AND "percentBps" IS NULL AND "amountMinor" IS NULL)
);
-- un cupon care nu schimbă nimic nu se consumă: cel puțin una dintre reduceri e pozitivă, după tip
ALTER TABLE "discount_usage" ADD CONSTRAINT "discount_usage_amounts_check" CHECK (
  ("type" = 'free_shipping' AND "discountMinor" = 0 AND "shippingDiscountMinor" > 0)
  OR ("type" <> 'free_shipping' AND "shippingDiscountMinor" = 0 AND "discountMinor" > 0)
);
ALTER TABLE "discount_usage" ADD CONSTRAINT "discount_usage_status_check" CHECK (
  ("status" = 'active' AND "releasedAt" IS NULL)
  OR ("status" = 'released' AND "releasedAt" IS NOT NULL)
);
ALTER TABLE "discount_usage" ADD CONSTRAINT "discount_usage_customer_check" CHECK (char_length(btrim("customerKey")) > 0);

-- Partea de cupon a liniei. Regula privește doar liniile cu cupon: pentru celelalte răspund tot constrângerile de puncte și
-- de voucher, cu numele lor.
ALTER TABLE "order_line" ADD CONSTRAINT "order_line_coupon_check" CHECK (
  "couponDiscountMinor" = 0
  OR ("couponDiscountMinor" > 0
      AND "couponDiscountMinor" + "loyaltyDiscountMinor" + "voucherShareMinor" <= "lineTotalMinor"
      AND "isGiftVoucher" = false)
);
ALTER TABLE "order_line" ADD CONSTRAINT "order_line_coupon_tax_check"
  CHECK ("couponDiscountTaxMinor" >= 0 AND "couponDiscountTaxMinor" <= "couponDiscountMinor");

-- Verificarea totalurilor (amânată la COMMIT): singura schimbare e că din TVA-ul liniilor se scade și TVA-ul cuponului. Fără
-- cupon suma scăzută e aceeași, deci regula e identică. Restul funcției e textul din `20261126100000_loyalty`.
CREATE OR REPLACE FUNCTION "order_totals_integrity"() RETURNS trigger AS $$
DECLARE
  oid text;
  ord record;
  lines_count integer;
  lines_total bigint;
  lines_tax bigint;
  lines_discount_tax bigint;
BEGIN
  IF TG_OP = 'DELETE' THEN
    oid := OLD."orderId";
  ELSIF TG_TABLE_NAME = 'customer_order' THEN
    oid := NEW."id";
  ELSE
    oid := NEW."orderId";
  END IF;
  SELECT * INTO ord FROM "customer_order" WHERE "id" = oid;
  IF NOT FOUND THEN
    RETURN NULL; -- comanda a fost ștearsă în aceeași tranzacție
  END IF;
  SELECT count(*), COALESCE(sum("lineTotalMinor"), 0), COALESCE(sum("taxMinor"), 0),
      COALESCE(sum("loyaltyDiscountTaxMinor" + "couponDiscountTaxMinor"), 0)
    INTO lines_count, lines_total, lines_tax, lines_discount_tax
    FROM "order_line" WHERE "orderId" = oid;
  IF lines_count = 0 THEN
    RAISE EXCEPTION 'Comanda % nu are nicio linie', ord."number";
  END IF;
  IF lines_total <> ord."subtotalMinor" THEN
    RAISE EXCEPTION 'Comanda %: subtotalul (%) nu e suma liniilor (%)', ord."number", ord."subtotalMinor", lines_total;
  END IF;
  IF lines_tax - lines_discount_tax + ord."shippingTaxMinor" + ord."codFeeTaxMinor" <> ord."taxMinor" THEN
    RAISE EXCEPTION 'Comanda %: TVA-ul (%) nu e suma TVA-urilor pe linii (%) minus TVA-ul reducerilor de pe linii (%) plus transport (%) și taxa de ramburs (%)',
      ord."number", ord."taxMinor", lines_tax, lines_discount_tax, ord."shippingTaxMinor", ord."codFeeTaxMinor";
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- Cuponul de pe linii e exact cel din utilizare (trigger NOU, amânat; pe linii pornește doar când linia are cupon).
CREATE FUNCTION "coupon_totals_integrity"() RETURNS trigger AS $$
DECLARE
  ord record;
  used bigint;
  shares bigint;
BEGIN
  SELECT "number" INTO ord FROM "customer_order" WHERE "id" = NEW."orderId";
  IF NOT FOUND THEN
    RETURN NULL; -- comanda a fost ștearsă în aceeași tranzacție
  END IF;
  SELECT COALESCE(sum("discountMinor"), 0) INTO used FROM "discount_usage" WHERE "orderId" = NEW."orderId";
  SELECT COALESCE(sum("couponDiscountMinor"), 0) INTO shares FROM "order_line" WHERE "orderId" = NEW."orderId";
  IF used <> shares THEN
    RAISE EXCEPTION 'coupon_totals_integrity: comanda %: reducerea din utilizare (%) nu e suma de pe linii (%)',
      ord."number", used, shares;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
CREATE CONSTRAINT TRIGGER "discount_usage_totals_trg" AFTER INSERT ON "discount_usage"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "coupon_totals_integrity"();
CREATE CONSTRAINT TRIGGER "order_line_coupon_totals_trg" AFTER INSERT ON "order_line"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW."couponDiscountMinor" > 0)
  EXECUTE FUNCTION "coupon_totals_integrity"();

-- Instantaneul cuponului de pe linie nu se schimbă după plasare (trigger separat: cele vechi nu se ating).
CREATE FUNCTION "order_line_coupon_immutable"() RETURNS trigger AS $$
BEGIN
  IF NEW."couponDiscountMinor" IS DISTINCT FROM OLD."couponDiscountMinor"
    OR NEW."couponDiscountTaxMinor" IS DISTINCT FROM OLD."couponDiscountTaxMinor" THEN
    RAISE EXCEPTION 'Linia de comandă este un snapshot imuabil: instantaneul cuponului nu se modifică';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "order_line_coupon_immutable_trg" BEFORE UPDATE ON "order_line"
  FOR EACH ROW EXECUTE FUNCTION "order_line_coupon_immutable"();

-- Utilizarea se schimbă o singură dată, din «active» în «released», și dispare doar odată cu comanda (curățarea datelor de
-- test). Așa o eliberare dublă sau o utilizare ștearsă ca să mai încapă una nu pot exista.
CREATE FUNCTION "discount_usage_guard"() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF pg_trigger_depth() = 1 THEN
      RAISE EXCEPTION 'discount_usage_frozen: utilizările cupoanelor nu se șterg';
    END IF;
    RETURN OLD;
  END IF;
  IF NEW IS NOT DISTINCT FROM OLD THEN
    RETURN NEW;
  END IF;
  IF OLD."status" <> 'active' OR NEW."status" <> 'released'
    OR NEW."id" IS DISTINCT FROM OLD."id"
    OR NEW."discountId" IS DISTINCT FROM OLD."discountId"
    OR NEW."orderId" IS DISTINCT FROM OLD."orderId"
    OR NEW."customerKey" IS DISTINCT FROM OLD."customerKey"
    OR NEW."code" IS DISTINCT FROM OLD."code"
    OR NEW."type" IS DISTINCT FROM OLD."type"
    OR NEW."percentBps" IS DISTINCT FROM OLD."percentBps"
    OR NEW."amountMinor" IS DISTINCT FROM OLD."amountMinor"
    OR NEW."discountMinor" IS DISTINCT FROM OLD."discountMinor"
    OR NEW."shippingDiscountMinor" IS DISTINCT FROM OLD."shippingDiscountMinor"
    OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt" THEN
    RAISE EXCEPTION 'discount_usage_frozen: o utilizare trece doar din «active» în «released»';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "discount_usage_guard_trg" BEFORE UPDATE OR DELETE ON "discount_usage"
  FOR EACH ROW EXECUTE FUNCTION "discount_usage_guard"();
