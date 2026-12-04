-- AlterTable
ALTER TABLE "friend_group" ADD COLUMN     "callVoice" TEXT,
ADD COLUMN     "callVoiceMs" INTEGER,
ADD COLUMN     "callVoiceWaveform" INTEGER[] DEFAULT ARRAY[]::INTEGER[];
