-- CreateTable
CREATE TABLE "group_invitation" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "inviteeId" TEXT NOT NULL,
    "inviterId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_invitation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "group_invitation_inviteeId_idx" ON "group_invitation"("inviteeId");

-- CreateIndex
CREATE UNIQUE INDEX "group_invitation_groupId_inviteeId_key" ON "group_invitation"("groupId", "inviteeId");

-- AddForeignKey
ALTER TABLE "group_invitation" ADD CONSTRAINT "group_invitation_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "friend_group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_invitation" ADD CONSTRAINT "group_invitation_inviteeId_fkey" FOREIGN KEY ("inviteeId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_invitation" ADD CONSTRAINT "group_invitation_inviterId_fkey" FOREIGN KEY ("inviterId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
