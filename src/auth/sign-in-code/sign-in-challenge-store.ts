import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { prisma } from '../../database/prisma';
import {
  SIGN_IN_CODE_IDENTIFIER_PREFIX,
  SIGN_IN_CODE_TTL_SECONDS,
} from './sign-in-code.constants';

/**
 * Pourquoi un code est demandé :
 * - `new-device` : mot de passe juste, mais appareil inconnu du compte ;
 * - `verify-email` : adresse pas encore vérifiée (ancien compte, adresse changée) ;
 * - `sign-up` : compte tout juste créé ;
 * - `reset-password` : mot de passe oublié (`../password-reset/`) : le code
 *   n'ouvre pas de session, il permet de choisir un nouveau mot de passe.
 */
export const SIGN_IN_CODE_PURPOSES = [
  'new-device',
  'verify-email',
  'sign-up',
  'reset-password',
] as const;
export type SignInCodePurpose = (typeof SIGN_IN_CODE_PURPOSES)[number];

const challengeSchema = z.object({
  /** `null` : demande leurre (inscription d'une adresse déjà prise), qui n'aboutit jamais. */
  userId: z.string().nullable(),
  /** Adresse où part le code (plafonds d'envoi par destinataire). */
  email: z.string(),
  codeHash: z.string(),
  attempts: z.number().int().min(0),
  /** « Se souvenir de cet appareil », demandé avec le mot de passe. */
  trust: z.boolean(),
  purpose: z.enum(SIGN_IN_CODE_PURPOSES),
  /** Code juste, demande pas encore aboutie (mot de passe oublié : reste à choisir le nouveau). */
  isVerified: z.boolean().default(false),
  /** Le code en cours est bien parti (sinon, plafond d'envoi atteint : à redemander plus tard). */
  isSent: z.boolean(),
  /** Date ISO 8601 à partir de laquelle un nouveau code peut être demandé. */
  resendAt: z.string(),
});

export type SignInChallenge = z.infer<typeof challengeSchema>;

/** Une demande lue en base, telle quelle : sa valeur sert de verrou optimiste. */
export interface StoredChallenge {
  id: string;
  value: string;
  expiresAt: Date;
  data: SignInChallenge;
}

function identifierOf(challengeId: string) {
  return `${SIGN_IN_CODE_IDENTIFIER_PREFIX}${challengeId}`;
}

function expiresFrom(now: Date) {
  return new Date(now.getTime() + SIGN_IN_CODE_TTL_SECONDS * 1000);
}

/**
 * Demandes de code en cours, dans la table `verification` de Better Auth.
 * Chaque écriture compare la valeur lue (verrou optimiste) : deux essais
 * simultanés ne peuvent pas compter pour un, ni un code servir deux fois.
 */
export const signInChallengeStore = {
  async create(challengeId: string, data: SignInChallenge) {
    const now = new Date();
    await prisma.$transaction([
      // Au passage, les demandes échues disparaissent.
      prisma.verification.deleteMany({
        where: {
          identifier: { startsWith: SIGN_IN_CODE_IDENTIFIER_PREFIX },
          expiresAt: { lt: now },
        },
      }),
      prisma.verification.create({
        data: {
          id: randomUUID(),
          identifier: identifierOf(challengeId),
          value: JSON.stringify(data),
          expiresAt: expiresFrom(now),
        },
      }),
    ]);
  },

  /** La demande en cours, si elle existe et n'a pas expiré. */
  async find(challengeId: string): Promise<StoredChallenge | null> {
    const row = await prisma.verification.findFirst({
      where: {
        identifier: identifierOf(challengeId),
        expiresAt: { gt: new Date() },
      },
      select: { id: true, value: true, expiresAt: true },
    });
    if (!row) return null;
    const parsed = challengeSchema.safeParse(JSON.parse(row.value));
    return parsed.success ? { ...row, data: parsed.data } : null;
  },

  /** Remplace la demande si personne ne l'a modifiée entre-temps ; `false` sinon. */
  async replace(
    stored: StoredChallenge,
    data: SignInChallenge,
    { renew = false } = {},
  ): Promise<boolean> {
    const { count } = await prisma.verification.updateMany({
      where: { id: stored.id, value: stored.value },
      data: {
        value: JSON.stringify(data),
        ...(renew && { expiresAt: expiresFrom(new Date()) }),
      },
    });
    return count === 1;
  },

  /** Consomme la demande (code juste) : une seule fois, même en cas de course. */
  async consume(stored: StoredChallenge): Promise<boolean> {
    const { count } = await prisma.verification.deleteMany({
      where: { id: stored.id, value: stored.value },
    });
    return count === 1;
  },

  async remove(challengeId: string) {
    await prisma.verification.deleteMany({
      where: { identifier: identifierOf(challengeId) },
    });
  },
};
