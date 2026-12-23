-- Mini-faza oblio, stornoul rambursării parțiale: liniile de factură admit «refund» (banii rambursați fără retur) și
-- «refund_offset» (pe stornoul de rest, ce s-a stornat deja în bani). Ambele fără linie de comandă și fără SKU.
-- Cele două constrângeri se refac doar lărgite: niciun rând, tabel sau coloană nu se atinge.
-- migrare-periculoasa-aprobata: extinde invoice_line_kind_check și invoice_line_source_check cu «refund» și «refund_offset» (aprobat de utilizator, 2026-12-23)
ALTER TABLE "invoice_line" DROP CONSTRAINT "invoice_line_kind_check";
ALTER TABLE "invoice_line" ADD CONSTRAINT "invoice_line_kind_check"
    CHECK ("kind" IN ('product', 'shipping', 'cod_fee', 'discount', 'voucher', 'refund', 'refund_offset'));

ALTER TABLE "invoice_line" DROP CONSTRAINT "invoice_line_source_check";
ALTER TABLE "invoice_line" ADD CONSTRAINT "invoice_line_source_check" CHECK (
    ("kind" = 'product' AND "orderLineId" IS NOT NULL AND "sku" IS NOT NULL)
    OR ("kind" IN ('shipping', 'cod_fee', 'refund', 'refund_offset') AND "orderLineId" IS NULL AND "sku" IS NULL)
    OR ("kind" = 'discount' AND "orderLineId" IS NOT NULL AND "sku" IS NULL)
    OR ("kind" = 'voucher' AND "sku" IS NULL)
);
