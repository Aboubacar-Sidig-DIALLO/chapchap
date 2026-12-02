import type { Attachment } from '../attachments/attachment.types';
import type { ChatUser, ReplyRef } from '../chat/chat.types';
import type { ConversationRef } from '../social/conversation-access.service';

/**
 * Un message qui attend son heure, en mémoire seulement (jamais en base) :
 * il part à `scheduledAt`, ou disparaît s'il est annulé ou si le serveur
 * redémarre — comme tout le reste de la conversation.
 */
export interface ScheduledMessage {
  /** Id du futur message, choisi par le client (idempotence). */
  id: string;
  author: ChatUser;
  /** Où il partira : de quoi revérifier l'accès au moment de l'envoi. */
  conversationKey: string;
  ref: ConversationRef;
  content: string;
  attachments: Attachment[];
  viewOnce: boolean;
  /** Vocal marqué important. */
  important: boolean;
  replyTo?: ReplyRef;
  /**
   * Membres mentionnés à la programmation : revérifiés au départ (un membre
   * a pu quitter le groupe entre-temps).
   */
  mentionIds: string[];
  /** Instants en millisecondes. */
  scheduledAt: number;
  createdAt: number;
}

/** Ce que l'auteur voit d'un de ses messages programmés. */
export interface ScheduledMessageView {
  id: string;
  content: string;
  attachments: Attachment[];
  viewOnce: boolean;
  /** Vocal marqué important. */
  important: boolean;
  replyTo?: ReplyRef;
  /** Dates ISO 8601. */
  scheduledAt: string;
  createdAt: string;
}

export type ScheduleAck =
  { ok: true; scheduled: ScheduledMessageView } | { ok: false; error: string };

/** Un message programmé n'a pas pu partir à son heure (accès retiré, fichier disparu…). */
export interface ScheduledFailure {
  id: string;
  error: string;
}
