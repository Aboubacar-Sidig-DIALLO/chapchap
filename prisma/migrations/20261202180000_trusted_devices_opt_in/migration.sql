-- Appareils de confiance : désormais sur demande (« Se souvenir de cet appareil »), avec une
-- échéance absolue. Ceux mis en confiance d'office jusqu'ici sont oubliés : chacun saisira
-- une fois son mot de passe, et choisira.
DELETE FROM "known_device";

-- DropIndex
DROP INDEX "known_device_sessionId_idx";

-- AlterTable
ALTER TABLE "known_device" DROP COLUMN "sessionId",
ADD COLUMN     "expiresAt" TIMESTAMP(3) NOT NULL,
ADD COLUMN     "location" TEXT,
ADD COLUMN     "userAgent" TEXT;

-- AlterTable
ALTER TABLE "session" ADD COLUMN     "deviceTokenHash" TEXT;
