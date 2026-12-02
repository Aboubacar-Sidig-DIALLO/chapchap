-- Plafonds d'envoi d'emails (`src/mail/mail-quota.ts`) et limitation des tentatives de
-- Better Auth gardée en base (partagée entre instances, conservée au redémarrage).

-- CreateTable
CREATE TABLE "email_send" (
    "id" TEXT NOT NULL,
    "recipientHash" TEXT NOT NULL,
    "ipHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_send_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rate_limit" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "lastRequest" BIGINT NOT NULL,

    CONSTRAINT "rate_limit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "email_send_recipientHash_createdAt_idx" ON "email_send"("recipientHash", "createdAt");

-- CreateIndex
CREATE INDEX "email_send_ipHash_createdAt_idx" ON "email_send"("ipHash", "createdAt");

-- CreateIndex
CREATE INDEX "email_send_createdAt_idx" ON "email_send"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "rate_limit_key_key" ON "rate_limit"("key");
