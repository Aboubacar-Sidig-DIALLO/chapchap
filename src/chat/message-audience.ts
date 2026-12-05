import { messagePreview } from '../push/push.notifications';
import type { Conversation } from '../social/conversation-access.service';
import type { SocialGateway } from '../social/social.gateway';
import type { ConversationTarget } from '../social/social.types';
import { toPublicUser } from '../social/social.utils';
import type { ChatMessage } from './chat.types';
import { isMentioned } from './mentions';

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
 * de groupe, sur leur accueil et par notification (sans son contenu). Ceux
 * qu'il mentionne l'apprennent : « Aboubacar vous a mentionné ».
 */
export function notifyNewMessage(
  socialGateway: SocialGateway,
  conversation: Conversation,
  message: ChatMessage,
) {
  const target = targetForOthers(conversation, message.author.id);
  if (!target) return;

  const recipientIds = recipientsOf(conversation, message.author.id);
  const preview = messagePreview(message);
  const notice = {
    conversation: target,
    from: toPublicUser(message.author),
    messageId: message.id,
    expiresAt: message.expiresAt,
    // Tonalité d'accueil : texte et vocal se distinguent, sans rien dévoiler.
    kind:
      preview.type === 'voice'
        ? ('voice' as const)
        : preview.type === 'text'
          ? ('text' as const)
          : ('other' as const),
  };
  const mentionedIds = recipientIds.filter((id) => isMentioned(message, id));

  void socialGateway.notifyMessage(
    recipientIds.filter((id) => !mentionedIds.includes(id)),
    notice,
    preview,
  );
  void socialGateway.notifyMessage(
    mentionedIds,
    { ...notice, mentioned: true },
    preview,
  );
}
