-- AlterTable
ALTER TABLE "friendship" ADD COLUMN     "endingNoticeAt" TIMESTAMP(3),
ADD COLUMN     "expiresAt" TIMESTAMP(3),
ADD COLUMN     "userAKeepsAt" TIMESTAMP(3),
ADD COLUMN     "userBKeepsAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "friendship_expiresAt_idx" ON "friendship"("expiresAt");
