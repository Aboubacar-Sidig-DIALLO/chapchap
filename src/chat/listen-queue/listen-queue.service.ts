import { Injectable, NotFoundException } from '@nestjs/common';
import { ConversationAccessService } from '../../social/conversation-access.service';
import { ChatGateway } from '../chat.gateway';
import { ChatService } from '../chat.service';
import type { ChatUser, UnheardVoice } from '../chat.types';
import type { VoiceListenInput } from './listen-queue.schemas';
import { orderListenQueue, toUnheardVoice } from './listen-queue';

const GONE = 'Ce vocal n’est plus à écouter';

/**
 * File d'écoute de l'accueil : les vocaux en attente de toutes vos
 * conversations, à enchaîner (« Écouter les 7 vocaux en attente »).
 *
 * L'adresse d'un fichier vaut clé d'accès : on ne la donne que pour les
 * conversations où l'on a toujours sa place (amitié, membre du groupe),
 * vérifiée en base à chaque demande.
 */
@Injectable()
export class ListenQueueService {
  constructor(
    private readonly chatService: ChatService,
    private readonly conversationAccess: ConversationAccessService,
    private readonly chatGateway: ChatGateway,
  ) {}

  /** Les vocaux que `userId` n'a pas encore écoutés, dans l'ordre d'écoute. */
  async unheardFor(userId: string): Promise<UnheardVoice[]> {
    const found = this.chatService.unheardVoicesFor(userId);
    const voices = await Promise.all(
      found.map(async ({ conversation, messages }) => {
        const access = await this.conversationAccess.open(userId, conversation);
        if (!access) return [];
        const groupName = access.type === 'group' ? access.title : null;
        return messages.flatMap(
          (message) =>
            toUnheardVoice(message, conversation, groupName, userId) ?? [],
        );
      }),
    );
    return orderListenQueue(voices.flat());
  }

  /** Où en est l'écoute d'un vocal de la file (à 100 % : écouté, et vu). */
  async record(
    user: ChatUser,
    { conversation: ref, messageId, percent }: VoiceListenInput,
  ): Promise<void> {
    const conversation = await this.conversationAccess.open(user.id, ref);
    if (
      !conversation ||
      !this.chatGateway.recordListen(conversation, user, messageId, percent)
    ) {
      throw new NotFoundException(GONE);
    }
  }
}
