-- AlterTable
ALTER TABLE "friend_group" ADD COLUMN     "expiresAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "friend_group_expiresAt_idx" ON "friend_group"("expiresAt");
