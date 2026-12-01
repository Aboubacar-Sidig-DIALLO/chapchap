import { prisma } from '../../database/prisma';
import { hashDeviceToken, staleBefore, touchedBefore } from './device-token';

/**
 * Appareils de confiance, rangés par empreinte de jeton : un même navigateur
 * (ordinateur familial) peut l'être pour plusieurs comptes.
 */
export const knownDeviceStore = {
  /** Ce navigateur est-il un appareil de confiance de ce compte ? */
  async isKnownFor(userId: string, token: string): Promise<boolean> {
    const device = await prisma.knownDevice.findFirst({
      where: {
        userId,
        tokenHash: hashDeviceToken(token),
        lastUsedAt: { gte: staleBefore() },
      },
      select: { id: true },
    });
    return device !== null;
  },

  /** Ce navigateur est-il un appareil de confiance d'au moins un compte ? */
  async isKnownAnywhere(token: string): Promise<boolean> {
    const count = await prisma.knownDevice.count({
      where: {
        tokenHash: hashDeviceToken(token),
        lastUsedAt: { gte: staleBefore() },
      },
    });
    return count > 0;
  },

  /** Retient (ou rafraîchit) l'appareil pour ce compte ; les appareils périmés sont oubliés. */
  async remember(userId: string, token: string, sessionId: string) {
    const tokenHash = hashDeviceToken(token);
    const now = new Date();
    await prisma.$transaction([
      prisma.knownDevice.deleteMany({
        where: { userId, lastUsedAt: { lt: staleBefore(now) } },
      }),
      prisma.knownDevice.upsert({
        where: { userId_tokenHash: { userId, tokenHash } },
        create: { userId, tokenHash, sessionId, lastUsedAt: now },
        update: { sessionId, lastUsedAt: now },
      }),
    ]);
  },

  /**
   * Repousse l'échéance d'un appareil déjà de confiance, au plus une fois par
   * jour ; jamais n'en crée un. Renvoie `true` si l'échéance a bougé.
   */
  async touch(userId: string, token: string): Promise<boolean> {
    const now = new Date();
    const { count } = await prisma.knownDevice.updateMany({
      where: {
        userId,
        tokenHash: hashDeviceToken(token),
        lastUsedAt: { gte: staleBefore(now), lt: touchedBefore(now) },
      },
      data: { lastUsedAt: now },
    });
    return count > 0;
  },

  /** Oublie ce navigateur pour ce compte. Renvoie `true` s'il reste de confiance pour un autre. */
  async forget(userId: string, token: string): Promise<boolean> {
    const tokenHash = hashDeviceToken(token);
    await prisma.knownDevice.deleteMany({ where: { userId, tokenHash } });
    return (await prisma.knownDevice.count({ where: { tokenHash } })) > 0;
  },

  /** Oublie les appareils d'où ces sessions ont été ouvertes (déconnectés à distance). */
  async forgetBySessions(userId: string, sessionIds: string[]) {
    if (sessionIds.length === 0) return;
    await prisma.knownDevice.deleteMany({
      where: { userId, sessionId: { in: sessionIds } },
    });
  },

  /** Oublie tous les appareils du compte, sauf ce navigateur. */
  async forgetAllExcept(userId: string, token: string | null) {
    await prisma.knownDevice.deleteMany({
      where: token
        ? { userId, tokenHash: { not: hashDeviceToken(token) } }
        : { userId },
    });
  },
};
