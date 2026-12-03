import type { ConversationRef } from '../../social/conversation-access.service';
import type { ChatMessage, UnheardVoice } from '../chat.types';

/**
 * File d'écoute de l'accueil, sans accès aux données : ce qu'on dit d'un
 * vocal en attente, et l'ordre dans lequel on les écoute.
 */

/** Le vocal en attente d'un message, tel que `userId` le retrouve dans sa file ; `null` s'il n'en a pas. */
export function toUnheardVoice(
  message: ChatMessage,
  conversation: ConversationRef,
  groupName: string | null,
  userId: string,
): UnheardVoice | null {
  const voice = message.attachments.find((attachment) => attachment.voice);
  if (!voice?.voice) return null;

  const percent =
    message.listenProgress.find((entry) => entry.user.id === userId)?.percent ??
    0;
  return {
    conversation,
    groupName,
    messageId: message.id,
    author: message.author,
    voice: { ...voice, voice: voice.voice },
    createdAt: message.createdAt,
    ...(message.important && { important: true as const }),
    listenedPercent: Math.min(percent, 99),
  };
}

/** Une même conversation, quel que soit le vocal. */
function conversationKeyOf({ conversation }: UnheardVoice) {
  return conversation.type === 'direct'
    ? `direct:${conversation.userId}`
    : `group:${conversation.groupId}`;
}

/**
 * L'ordre d'écoute : les vocaux importants d'abord (comme « Écouter les
 * vocaux » dans une conversation), puis les autres, conversation par
 * conversation — celle qui attend depuis le plus longtemps en premier —,
 * chacune dans l'ordre d'arrivée. On garde ainsi le fil de chaque échange.
 */
export function orderListenQueue(voices: UnheardVoice[]): UnheardVoice[] {
  const byDate = [...voices].sort(
    (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt),
  );
  const important = byDate.filter((voice) => voice.important);

  const byConversation = new Map<string, UnheardVoice[]>();
  for (const voice of byDate) {
    if (voice.important) continue;
    const key = conversationKeyOf(voice);
    byConversation.set(key, [...(byConversation.get(key) ?? []), voice]);
  }
  return [...important, ...[...byConversation.values()].flat()];
}
