/**
 * Conversations épinglées, sans accès à la base — les mêmes limites côté client
 * (`chat-nextjs/src/features/social/lib/pins.ts`).
 *
 * Chacun garde en haut de son accueil ses amis et groupes préférés. On
 * épingle une conversation, jamais un message : les messages, eux, continuent
 * de disparaître. C'est un choix personnel : l'autre n'en sait rien.
 */

import { pairOf } from './social.utils';

/**
 * Au plus 3 amis et 3 groupes, comptés chacun de son côté : au-delà, ce ne
 * sont plus des préférés, et l'accueil perdrait sa clarté.
 */
export const MAX_PINNED = { direct: 3, group: 3 } as const;

/** Une épingle de trop, expliquée : on sait quoi faire. */
export const PIN_LIMIT_ERRORS = {
  direct: `Vous avez déjà épinglé ${MAX_PINNED.direct} amis : désépinglez-en un d'abord`,
  group: `Vous avez déjà épinglé ${MAX_PINNED.group} groupes : désépinglez-en un d'abord`,
} as const;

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
