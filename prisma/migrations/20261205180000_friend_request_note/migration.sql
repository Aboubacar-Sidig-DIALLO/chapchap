-- AlterTable
ALTER TABLE "friendship" ADD COLUMN "message" TEXT,
ADD COLUMN "messageVoice" TEXT,
ADD COLUMN "messageVoiceMs" INTEGER,
ADD COLUMN "messageVoiceWaveform" INTEGER[] DEFAULT ARRAY[]::INTEGER[];
