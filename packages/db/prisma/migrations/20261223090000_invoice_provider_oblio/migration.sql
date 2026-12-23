-- Mini-faza oblio (Oblio în locul SmartBill): `invoice.provider` admite și «oblio». «smartbill» rămâne permis pentru istoric.
-- Singura schimbare: constrângerea se reface cu o valoare în plus. Niciun rând, tabel sau coloană nu se atinge.
-- migrare-periculoasa-aprobata: extinde invoice_provider_check cu «oblio» (aprobat de utilizator, 2026-12-23)
ALTER TABLE "invoice" DROP CONSTRAINT "invoice_provider_check";
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_provider_check"
    CHECK (("provider" IS NULL) OR ("provider" IN ('smartbill', 'demo', 'oblio')));
