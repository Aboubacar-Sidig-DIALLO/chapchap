import { MAX_MOMENT_REACTIONS, type ReactionEmoji } from './chat.constants';
import type { ChatMessage, ChatUser, Reaction } from './chat.types';

/**
 * Règles des réactions, mêmes que le client (`features/chat/lib/reactions.ts`) :
 * - seuls les destinataires réagissent : jamais l'auteur, sur son propre message ;
 * - sur tout le message, une réaction par participant (une autre la remplace) ;
 * - sur un vocal, autant de moments que l'on veut (jusqu'à
 *   `MAX_MOMENT_REACTIONS`), une réaction par moment.
 * Les deux coexistent : réagir à un passage ne retire pas la réaction au message.
 */

/** `userId` peut-il réagir à ce message ? Pas à un message supprimé, ni au sien. */
export function canReact(message: ChatMessage, userId: string): boolean {
  return !message.deletedBy && message.author.id !== userId;
}

/** Même participant, même place (tout le message, ou ce moment-là). */
function isSlot(reaction: Reaction, userId: string, atMs: number | undefined) {
  return reaction.user.id === userId && reaction.atMs === atMs;
}

/**
 * Pose, remplace ou retire (`null`) la réaction de `user` à cette place.
 * Retourne les réactions à jour, ou `null` si rien ne change (déjà ainsi,
 * ou plafond de moments atteint).
 */
export function applyReaction(
  reactions: Reaction[],
  user: ChatUser,
  emoji: ReactionEmoji | null,
  atMs?: number,
): Reaction[] | null {
  const current = reactions.find((item) => isSlot(item, user.id, atMs));
  if (emoji === null) {
    return current ? reactions.filter((item) => item !== current) : null;
  }
  if (current?.emoji === emoji) return null;

  const next: Reaction = { user, emoji, ...(atMs !== undefined && { atMs }) };
  if (current) {
    return reactions.map((item) => (item === current ? next : item));
  }
  if (atMs !== undefined) {
    const moments = reactions.filter(
      (item) => item.user.id === user.id && item.atMs !== undefined,
    );
    if (moments.length >= MAX_MOMENT_REACTIONS) return null;
  }
  return [...reactions, next];
}

/**
 * Le vocal a disparu : ses moments n'existent plus. Chacun garde une seule
 * réaction, sur tout le message : la sienne s'il en avait une, sinon la
 * dernière posée sur un moment.
 */
export function withoutMoments(reactions: Reaction[]): Reaction[] {
  const byUser = new Map<string, Reaction>();
  for (const reaction of reactions) {
    const kept = byUser.get(reaction.user.id);
    const keepsWhole = kept !== undefined && kept.atMs === undefined;
    if (!keepsWhole) byUser.set(reaction.user.id, reaction);
  }
  return [...byUser.values()].map(({ user, emoji }) => ({ user, emoji }));
}
