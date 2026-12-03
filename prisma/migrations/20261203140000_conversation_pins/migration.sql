-- AlterTable
ALTER TABLE "friendship" ADD COLUMN     "userAPinnedAt" TIMESTAMP(3),
ADD COLUMN     "userBPinnedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "group_member" ADD COLUMN     "pinnedAt" TIMESTAMP(3);
