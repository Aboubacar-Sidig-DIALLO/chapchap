/**
 * Amis tempo, sans accès à la base — les mêmes règles côté client
 * (`chat-nextjs/src/features/social/lib/friendship-lifetime.ts`).
 *
 * Un lien tempo (une soirée, un voyage, une vente entre particuliers)
 * se dissout tout seul à sa date de fin, avec sa conversation. Chacun peut
 * choisir, en secret, de le garder : les deux d'accord, l'amitié dure.
 * Personne n'apprend jamais que l'autre ne l'a pas gardé.
 */

import { lifetimeError } from './group-lifetime';
import {
  FRIENDSHIP_ENDING_NOTICE_MS,
  MAX_TEMPORARY_FRIENDS,
} from './social.constants';
import { pairOf } from './social.utils';

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export const TEMPORARY_LIMIT_ERRORS = {
  self: `Vous avez déjà ${MAX_TEMPORARY_FRIENDS} amis tempo : laissez-en partir un d'abord`,
  other: 'Cette personne a déjà trop d’amis tempo pour le moment',
} as const;

/** Repères de durée connus côté produit, pour rester synchronisés avec le front. */
export const FRIENDSHIP_LIFETIME_MS = {
  min: 15 * MINUTE_MS,
  tonightNoticeThreshold: 2 * FRIENDSHIP_ENDING_NOTICE_MS,
  day: DAY_MS,
  week: 7 * DAY_MS,
  month: 30 * DAY_MS,
} as const;

/** La colonne de l'amitié où `userId` range son choix de garder le lien. */
export type FriendshipKeepField = 'userAKeepsAt' | 'userBKeepsAt';

/** Le côté de la paire (rangée dans l'ordre, voir `pairOf`) qui revient à `userId`. */
export function friendshipKeepField(
  userId: string,
  otherId: string,
): FriendshipKeepField {
  return pairOf(userId, otherId).userAId === userId
    ? 'userAKeepsAt'
    : 'userBKeepsAt';
}

/** La raison pour laquelle un lien tempo ne peut pas finir à `expiresAt`, ou `null`. */
export function friendshipLifetimeError(
  expiresAt: Date,
  now = Date.now(),
): string | null {
  return lifetimeError(
    expiresAt,
    now,
    'Une amitié tempo dure au plus 30 jours',
  );
}

/** Ce qui fait d'un lien tempo une amitié qui dure : plus de fin, plus de choix en attente. */
export const LASTING = {
  expiresAt: null,
  userAKeepsAt: null,
  userBKeepsAt: null,
  endingNoticeAt: null,
} as const;

/** Filtre Prisma : les liens qui durent, ou dont la fin n'est pas encore arrivée. */
export function notExpired(now: Date) {
  return { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] };
}

/**
 * Un lien qui ne dure que deux heures au plus : on sait déjà que la fin est
 * proche, le « Garder ? » d'une heure avant serait de trop. On le tient pour
 * annoncé dès le départ (renvoie `now`) ; sinon `null`.
 */
export function endingNoticeAtStart(expiresAt: Date, now: Date): Date | null {
  return expiresAt.getTime() - now.getTime() <=
    FRIENDSHIP_LIFETIME_MS.tonightNoticeThreshold
    ? now
    : null;
}
