import { prisma } from '../../database/prisma';
import type { Prisma } from '../../generated/prisma/client';
import {
  hashDeviceToken,
  staleBefore,
  touchedBefore,
  trustExpiresAt,
} from './device-token';

/** D'où l'appareil a été mis en confiance (affiché, et comparé ensuite). */
export interface DeviceOrigin {
  userAgent: string | null;
  location: string | null;
}

/** Ni inutilisé depuis trop longtemps, ni arrivé à son échéance absolue. */
function active(now = new Date()): Prisma.KnownDeviceWhereInput {
  return { lastUsedAt: { gte: staleBefore(now) }, expiresAt: { gt: now } };
}

/** L'inverse : ce qui n'est plus reconnu, à effacer. */
function inactive(now = new Date()): Prisma.KnownDeviceWhereInput {
  return {
    OR: [{ lastUsedAt: { lt: staleBefore(now) } }, { expiresAt: { lte: now } }],
  };
}

const DEVICE_SELECT = {
  id: true,
  tokenHash: true,
  userAgent: true,
  location: true,
  createdAt: true,
  lastUsedAt: true,
  expiresAt: true,
} satisfies Prisma.KnownDeviceSelect;

export type StoredKnownDevice = Prisma.KnownDeviceGetPayload<{
  select: typeof DEVICE_SELECT;
}>;

/**
 * Appareils de confiance, rangés par empreinte de jeton : un même navigateur
 * (ordinateur familial) peut l'être pour plusieurs comptes. Seul endroit qui
 * lit ou écrit la table `known_device`.
 */
export const knownDeviceStore = {
  /** Ce navigateur, s'il est un appareil de confiance de ce compte. */
  findActive(userId: string, token: string) {
    return prisma.knownDevice.findFirst({
      where: { userId, tokenHash: hashDeviceToken(token), ...active() },
      select: DEVICE_SELECT,
    });
  },

  /** Ce navigateur est-il un appareil de confiance d'au moins un compte ? */
  async isKnownAnywhere(token: string): Promise<boolean> {
    const count = await prisma.knownDevice.count({
      where: { tokenHash: hashDeviceToken(token), ...active() },
    });
    return count > 0;
  },

  /** Les appareils de confiance du compte, le plus récemment utilisé d'abord. */
  listFor(userId: string) {
    return prisma.knownDevice.findMany({
      where: { userId, ...active() },
      select: DEVICE_SELECT,
      orderBy: { lastUsedAt: 'desc' },
    });
  },

  /**
   * Accorde (ou renouvelle, mot de passe saisi) la confiance à ce navigateur
   * pour ce compte, jusqu'à une nouvelle échéance absolue. Les appareils qui
   * ne sont plus reconnus sont effacés au passage.
   */
  async remember(userId: string, token: string, origin: DeviceOrigin) {
    const tokenHash = hashDeviceToken(token);
    const now = new Date();
    const trust = {
      ...origin,
      createdAt: now,
      lastUsedAt: now,
      expiresAt: trustExpiresAt(now),
    };
    await prisma.$transaction([
      prisma.knownDevice.deleteMany({ where: { userId, ...inactive(now) } }),
      prisma.knownDevice.upsert({
        where: { userId_tokenHash: { userId, tokenHash } },
        create: { userId, tokenHash, ...trust },
        update: trust,
      }),
    ]);
  },

  /**
   * Repousse l'échéance glissante d'un appareil déjà de confiance, au plus
   * une fois par jour ; jamais son échéance absolue, et jamais n'en crée un.
   * Renvoie `true` si l'échéance a bougé.
   */
  async touch(userId: string, token: string): Promise<boolean> {
    const now = new Date();
    const { count } = await prisma.knownDevice.updateMany({
      where: {
        userId,
        tokenHash: hashDeviceToken(token),
        expiresAt: { gt: now },
        lastUsedAt: { gte: staleBefore(now), lt: touchedBefore(now) },
      },
      data: { lastUsedAt: now },
    });
    return count > 0;
  },

  /** Note sur la session que ce navigateur porte ce jeton : la déconnecter l'oubliera. */
  async linkSession(sessionId: string, token: string) {
    await prisma.session.updateMany({
      where: { id: sessionId },
      data: { deviceTokenHash: hashDeviceToken(token) },
    });
  },

  /** Le jeton sert-il encore à un compte ? Sinon, le cookie peut disparaître. */
  async isTokenInUse(token: string): Promise<boolean> {
    const count = await prisma.knownDevice.count({
      where: { tokenHash: hashDeviceToken(token) },
    });
    return count > 0;
  },

  /** Oublie ce navigateur pour ce compte. */
  async forget(userId: string, token: string) {
    await prisma.knownDevice.deleteMany({
      where: { userId, tokenHash: hashDeviceToken(token) },
    });
  },

  /** Oublie ce navigateur pour tous les comptes (« Ce n'est pas mon appareil »). */
  async forgetEverywhere(token: string) {
    await prisma.knownDevice.deleteMany({
      where: { tokenHash: hashDeviceToken(token) },
    });
  },

  /** Oublie un appareil du compte par son identifiant ; renvoie l'empreinte oubliée, ou `null`. */
  async forgetById(userId: string, id: string): Promise<string | null> {
    const device = await prisma.knownDevice.findFirst({
      where: { id, userId },
      select: { tokenHash: true },
    });
    if (!device) return null;
    await prisma.knownDevice.deleteMany({ where: { id, userId } });
    return device.tokenHash;
  },

  /** Oublie l'appareil d'où une session a été ouverte (déconnectée à distance). */
  async forgetByHash(userId: string, tokenHash: string | null | undefined) {
    if (!tokenHash) return;
    await prisma.knownDevice.deleteMany({ where: { userId, tokenHash } });
  },

  /** Oublie tous les appareils du compte, sauf ce navigateur s'il est donné. */
  async forgetAllExcept(userId: string, token: string | null) {
    await prisma.knownDevice.deleteMany({
      where: token
        ? { userId, tokenHash: { not: hashDeviceToken(token) } }
        : { userId },
    });
  },
};
