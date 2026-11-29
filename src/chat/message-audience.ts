import { messagePreview } from '../push/push.notifications';
import type { Conversation } from '../social/conversation-access.service';
import type { SocialGateway } from '../social/social.gateway';
import type { ConversationTarget } from '../social/social.types';
import { toPublicUser } from '../social/social.utils';
import type { ChatMessage } from './chat.types';

/**
 * La conversation telle que la voient ses membres autres que `authorId` (sur
 * leur accueil) : l'ami qui écrit, ou le groupe.
 */
export function targetForOthers(
  conversation: Conversation,
  authorId: string,
): ConversationTarget | null {
  if (conversation.type === 'direct') {
    return { type: 'direct', userId: authorId };
  }
  if (conversation.groupId) {
    return {
      type: 'group',
      groupId: conversation.groupId,
      groupName: conversation.title,
    };
  }
  return null;
}

/** Ceux qui reçoivent les messages de `authorId` : tous les membres, sauf lui. */
export function recipientsOf(conversation: Conversation, authorId: string) {
  return conversation.memberIds.filter((id) => id !== authorId);
}

/**
 * Signale un nouveau message aux autres membres d'une conversation privée ou
 * de groupe, sur leur accueil et par notification (sans son contenu).
 */
export function notifyNewMessage(
  socialGateway: SocialGateway,
  conversation: Conversation,
  message: ChatMessage,
) {
  const target = targetForOthers(conversation, message.author.id);
  if (!target) return;

  socialGateway.notifyMessage(
    recipientsOf(conversation, message.author.id),
    {
      conversation: target,
      from: toPublicUser(message.author),
      messageId: message.id,
      expiresAt: message.expiresAt,
    },
    messagePreview(message),
  );
}
