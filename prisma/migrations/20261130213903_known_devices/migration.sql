-- CreateTable
CREATE TABLE "known_device" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "sessionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "known_device_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "known_device_tokenHash_idx" ON "known_device"("tokenHash");

-- CreateIndex
CREATE INDEX "known_device_sessionId_idx" ON "known_device"("sessionId");

-- CreateIndex
CREATE UNIQUE INDEX "known_device_userId_tokenHash_key" ON "known_device"("userId", "tokenHash");

-- AddForeignKey
ALTER TABLE "known_device" ADD CONSTRAINT "known_device_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
