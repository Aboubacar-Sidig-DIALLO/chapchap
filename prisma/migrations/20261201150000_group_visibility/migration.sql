-- AlterTable
ALTER TABLE "friend_group" ADD COLUMN     "isPublic" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "group_join_request" (
    "groupId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_join_request_pkey" PRIMARY KEY ("groupId","userId")
);

-- CreateIndex
CREATE INDEX "group_join_request_userId_idx" ON "group_join_request"("userId");

-- AddForeignKey
ALTER TABLE "group_join_request" ADD CONSTRAINT "group_join_request_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "friend_group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_join_request" ADD CONSTRAINT "group_join_request_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

