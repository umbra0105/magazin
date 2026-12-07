-- Mini-faza utilizatori-roluri: invitațiile pentru conturi de administrare. DOAR un tabel nou; nimic existent nu se schimbă.

-- CreateTable
CREATE TABLE "admin_invitation" (
    "id" TEXT NOT NULL,
    "emailNormalized" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "invitedById" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "acceptedUserId" TEXT,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_invitation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "admin_invitation_tokenHash_key" ON "admin_invitation"("tokenHash");

-- CreateIndex
CREATE INDEX "admin_invitation_roleId_idx" ON "admin_invitation"("roleId");

-- CreateIndex
CREATE INDEX "admin_invitation_invitedById_idx" ON "admin_invitation"("invitedById");

-- CreateIndex
CREATE INDEX "admin_invitation_expiresAt_idx" ON "admin_invitation"("expiresAt");

-- AddForeignKey
ALTER TABLE "admin_invitation" ADD CONSTRAINT "admin_invitation_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "role"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_invitation" ADD CONSTRAINT "admin_invitation_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Cel mult o invitație deschisă pe email (expirarea o verifică aplicația, care o revocă înainte de una nouă).
CREATE UNIQUE INDEX "admin_invitation_one_open" ON "admin_invitation"("emailNormalized")
  WHERE "acceptedAt" IS NULL AND "revokedAt" IS NULL;

-- Constrângerile tabelului NOU, cu comparații explicite pe fiecare coloană.
ALTER TABLE "admin_invitation" ADD CONSTRAINT "admin_invitation_email_check" CHECK (
  "emailNormalized" IS NOT NULL
  AND "emailNormalized" = lower(btrim("emailNormalized"))
  AND char_length("emailNormalized") BETWEEN 3 AND 320
);

ALTER TABLE "admin_invitation" ADD CONSTRAINT "admin_invitation_token_hash_check" CHECK (
  "tokenHash" IS NOT NULL AND "tokenHash" ~ '^[0-9a-f]{64}$'
);

ALTER TABLE "admin_invitation" ADD CONSTRAINT "admin_invitation_expiry_check" CHECK (
  "expiresAt" IS NOT NULL AND "createdAt" IS NOT NULL AND "expiresAt" > "createdAt"
);

ALTER TABLE "admin_invitation" ADD CONSTRAINT "admin_invitation_accepted_check" CHECK (
  ("acceptedAt" IS NULL AND "acceptedUserId" IS NULL)
  OR ("acceptedAt" IS NOT NULL AND "acceptedUserId" IS NOT NULL)
);

ALTER TABLE "admin_invitation" ADD CONSTRAINT "admin_invitation_outcome_check" CHECK (
  "acceptedAt" IS NULL OR "revokedAt" IS NULL
);
