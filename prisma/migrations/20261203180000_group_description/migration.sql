-- AlterTable
ALTER TABLE "friend_group" ADD COLUMN     "description" TEXT,
ADD COLUMN     "voiceDescription" TEXT,
ADD COLUMN     "voiceDescriptionMs" INTEGER,
ADD COLUMN     "voiceDescriptionWaveform" INTEGER[] DEFAULT ARRAY[]::INTEGER[];
