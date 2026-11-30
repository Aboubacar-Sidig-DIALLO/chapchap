import type { Conversation } from '../social/conversation-access.service';
import type { ChatMessage } from './chat.types';

/**
 * Dépose un message dans une conversation depuis ailleurs qu'une connexion
 * de chat (vocal envoyé à plusieurs depuis l'accueil). Implémenté par la
 * passerelle de chat (`ChatModule`) ; les autres modules n'en connaissent
 * que ce contrat.
 */
export abstract class MessagePublisher {
  /** Le message arrive chez tous ceux qui ont la conversation ouverte, et ses destinataires en sont prévenus. */
  abstract publish(conversation: Conversation, message: ChatMessage): void;
}
