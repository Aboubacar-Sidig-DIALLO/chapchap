-- AlterTable
ALTER TABLE "friend_group" ADD COLUMN     "callScheduledAt" TIMESTAMP(3),
ADD COLUMN     "callScheduledById" TEXT;

-- CreateIndex
CREATE INDEX "friend_group_callScheduledAt_idx" ON "friend_group"("callScheduledAt");

-- AddForeignKey
ALTER TABLE "friend_group" ADD CONSTRAINT "friend_group_callScheduledById_fkey" FOREIGN KEY ("callScheduledById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
