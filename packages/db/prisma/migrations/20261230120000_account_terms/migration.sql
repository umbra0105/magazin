-- Acordul pentru Termeni și Politica de confidențialitate la crearea contului. Doar coloane noi; conturile existente rămân fără.
ALTER TABLE "user"
    ADD COLUMN "termsAcceptedAt" TIMESTAMP(3),
    ADD COLUMN "termsConsentText" TEXT,
    ADD COLUMN "termsConsentVersion" TEXT;

-- Toate trei setate sau toate trei nule.
ALTER TABLE "user" ADD CONSTRAINT "user_terms_consent_check" CHECK (
    ("termsAcceptedAt" IS NULL AND "termsConsentText" IS NULL AND "termsConsentVersion" IS NULL)
    OR ("termsAcceptedAt" IS NOT NULL AND "termsConsentText" IS NOT NULL AND "termsConsentVersion" IS NOT NULL)
);
