import { createHash } from 'node:crypto';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import type { Attachment } from '../attachments/attachment.types';
import { AttachmentsService } from '../attachments/attachments.service';
import { MessagePublisher } from '../chat/message-publisher';
import { ChatService } from '../chat/chat.service';
import type { ChatUser } from '../chat/chat.types';
import { recipientsOf } from '../chat/message-audience';
import {
  ConversationAccessService,
  rightsIn,
} from '../social/conversation-access.service';
import { restrictionError } from '../social/group-rights';
import type { VoiceBroadcastInput } from './broadcast.schemas';
import type { VoiceBroadcastResult } from './broadcast.types';

const NOT_FRIEND = "Vous n'êtes plus amis";
const EXPIRED = 'Ce vocal a expiré : enregistrez-le à nouveau';
const FAILED = "Le vocal n'a pas pu partir";

/**
 * L'id du message chez un ami : toujours le même pour un même envoi (un
 * renvoi ne le fait pas partir deux fois), au format d'un UUID comme tout
 * message, et sans rien laisser deviner des autres destinataires.
 */
export function broadcastMessageId(broadcastId: string, friendId: string) {
  const hex = createHash('sha256')
    .update(`${broadcastId}:${friendId}`)
    .digest('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join('-');
}

/**
 * Un vocal, plusieurs amis, sans groupe : chacun le reçoit dans sa
 * conversation privée, comme un vocal ordinaire, et y répond en privé.
 * Chacun a sa propre copie du fichier (sa propre adresse, sa propre durée
 * de vie) : rien ne trahit qui d'autre l'a reçu.
 */
@Injectable()
export class VoiceBroadcastService {
  private readonly logger = new Logger(VoiceBroadcastService.name);

  constructor(
    private readonly chatService: ChatService,
    private readonly messages: MessagePublisher,
    private readonly attachmentsService: AttachmentsService,
    private readonly conversationAccess: ConversationAccessService,
  ) {}

  async send(
    author: ChatUser,
    { id, attachmentId, friendIds }: VoiceBroadcastInput,
  ): Promise<VoiceBroadcastResult> {
    // Absent : déjà parti (renvoi), ou expiré ; chaque ami le dira.
    const voice = this.attachmentsService.findPublic(attachmentId)?.attachment;
    if (voice && !voice.voice) {
      throw new BadRequestException(
        'Seul un vocal peut être envoyé à plusieurs',
      );
    }

    const outcomes = await Promise.all(
      friendIds.map(async (userId) => ({
        userId,
        error: await this.sendTo(author, userId, voice, id),
      })),
    );
    const failed = outcomes.flatMap(({ userId, error }) =>
      error ? [{ userId, error }] : [],
    );

    // L'original n'a servi qu'aux copies. En cas d'échec, il reste le temps
    // d'un nouvel essai (et disparaît de lui-même sinon).
    if (voice && failed.length === 0) {
      void this.attachmentsService.discard([voice]);
    }
    return {
      sentTo: outcomes
        .filter(({ error }) => !error)
        .map(({ userId }) => userId),
      failed,
    };
  }

  /** Fait partir le vocal chez un ami ; renvoie ce qui l'en a empêché, ou `null`. */
  private async sendTo(
    author: ChatUser,
    friendId: string,
    voice: Attachment | undefined,
    broadcastId: string,
  ): Promise<string | null> {
    try {
      // L'amitié est relue en base, à l'instant de l'envoi.
      const conversation = await this.conversationAccess.open(author.id, {
        type: 'direct',
        userId: friendId,
      });
      const rights = conversation && rightsIn(conversation, author.id);
      if (!conversation || !rights) return NOT_FRIEND;

      const store = this.chatService.conversation(conversation.key);
      const messageId = broadcastMessageId(broadcastId, friendId);
      // Renvoi après une réponse perdue : il est déjà parti.
      const existing = store.find(messageId);
      if (existing) return existing.author.id === author.id ? null : FAILED;

      if (!voice) return EXPIRED;
      const restricted = restrictionError(rights, ['voice']);
      if (restricted) return restricted;

      const copy = await this.attachmentsService.duplicate(voice);
      const { message } = store.addMessage(
        {
          id: messageId,
          author,
          content: '',
          attachments: [copy],
          createdAt: new Date().toISOString(),
        },
        { recipientIds: recipientsOf(conversation, author.id) },
      );
      this.attachmentsService.expireAt([copy], message.expiresAt);
      this.messages.publish(conversation, message);
      return null;
    } catch (error) {
      this.logger.error(`Vocal à plusieurs : échec vers ${friendId}`, error);
      return FAILED;
    }
  }
}
