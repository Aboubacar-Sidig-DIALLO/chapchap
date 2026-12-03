/**
 * Conversations épinglées, sans accès à la base — la même limite côté client
 * (`chat-nextjs/src/features/social/lib/pins.ts`).
 *
 * Chacun garde en haut de son accueil quelques amis ou groupes préférés. On
 * épingle une conversation, jamais un message : les messages, eux, continuent
 * de disparaître. C'est un choix personnel : l'autre n'en sait rien.
 */

import { pairOf } from './social.utils';

/** Au-delà, ce ne sont plus des préférées : l'accueil perdrait sa clarté. */
export const MAX_PINNED_CONVERSATIONS = 3;

export const PIN_LIMIT_ERROR = `Vous avez déjà épinglé ${MAX_PINNED_CONVERSATIONS} conversations : désépinglez-en une d'abord`;

/** La colonne de l'amitié où `userId` range son épingle (une par côté de la paire). */
export type FriendshipPinField = 'userAPinnedAt' | 'userBPinnedAt';

/** Le côté de la paire (rangée dans l'ordre, voir `pairOf`) qui revient à `userId`. */
export function friendshipPinField(
  userId: string,
  otherId: string,
): FriendshipPinField {
  return pairOf(userId, otherId).userAId === userId
    ? 'userAPinnedAt'
    : 'userBPinnedAt';
}
