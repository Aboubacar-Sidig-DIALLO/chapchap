import type { ChatUser } from '../../chat/chat.types';
import type { ReactionEmoji } from '../../chat/chat.constants';

/**
 * Une écoute ensemble, telle que l'annonce le serveur. Les instants sont en
 * heure du serveur : chaque client les convertit grâce à `time:sync`.
 */
export interface TogetherEvent {
  id: string;
  messageId: string;
  /** Qui l'a lancée (lui, ou un modérateur, peut l'arrêter pour tous). */
  by: ChatUser;
  /** Instant du premier son (ms, heure du serveur) ; décalé à chaque reprise. */
  startsAt: number;
  durationMs: number;
  /**
   * Pause partagée : où en était le vocal (`now - startsAt`, ms) quand on l'a
   * mise — négatif pendant le décompte ; `null` : la lecture avance.
   */
  pausedElapsedMs: number | null;
}

/** Une réaction en direct ; `atMs` : où en était le vocal (calculé par le serveur). */
export interface TogetherReactionEvent {
  id: string;
  user: ChatUser;
  emoji: ReactionEmoji;
  atMs: number;
}

export interface TogetherEndedEvent {
  id: string;
  /**
   * `finished` : le vocal est allé au bout (ou la pause s'est éternisée) ;
   * `cancelled` : son émetteur l'a annulée, et le vocal a été retiré.
   */
  reason: 'finished' | 'cancelled';
}

/** Réponse à un lancement ; refusé, la raison est prête à afficher. */
export type TogetherStartAck =
  { ok: true; session: TogetherEvent } | { ok: false; error: string };
