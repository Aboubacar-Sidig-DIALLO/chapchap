import { createHash } from 'node:crypto';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import type { Attachment } from '../attachments/attachment.types';
import { AttachmentsService } from '../attachments/attachments.service';
import { ChatService } from '../chat/chat.service';
import type { ChatUser } from '../chat/chat.types';
import { recipientsOf } from '../chat/message-audience';
import { MessagePublisher } from '../chat/message-publisher';
import {
  ConversationAccessService,
  rightsIn,
} from '../social/conversation-access.service';
import { restrictionError } from '../social/group-rights';
import type { GroupAction } from '../social/social.types';
import type {
  TextBroadcastInput,
  VoiceBroadcastInput,
} from './broadcast.schemas';
import type { BroadcastResult } from './broadcast.types';

const NOT_FRIEND = "Vous n'êtes plus amis";
const EXPIRED = 'Ce vocal a expiré : enregistrez-le à nouveau';
const FAILED = "Le message n'a pas pu partir";

/** Le contenu du message déposé chez un ami. */
interface Payload {
  content: string;
  attachments: Attachment[];
}

/** Ce qu'une annonce dépose chez chaque ami. */
interface Announcement {
  /** Ce qu'il faut avoir le droit de faire pour l'envoyer. */
  action: GroupAction;
  /** Le contenu, propre à cet ami ; ou pourquoi il ne peut plus partir. */
  payload: () => Promise<Payload | { error: string }>;
}

/**
 * L'id du message chez un ami : toujours le même pour une même annonce (un
 * renvoi ne la fait pas partir deux fois), au format d'un UUID comme tout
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
 * Une annonce, plusieurs amis, sans groupe : un vocal (de préférence) ou un
 * message écrit, que chacun reçoit dans sa conversation privée, comme un
 * message ordinaire, et auquel il répond en privé. Rien ne trahit qui
 * d'autre l'a reçu : un vocal est copié pour chacun (sa propre adresse, sa
 * propre durée de vie).
 */
@Injectable()
export class BroadcastService {
  private readonly logger = new Logger(BroadcastService.name);

  constructor(
    private readonly chatService: ChatService,
    private readonly messages: MessagePublisher,
    private readonly attachmentsService: AttachmentsService,
    private readonly conversationAccess: ConversationAccessService,
  ) {}

  async sendVoice(
    author: ChatUser,
    { id, attachmentId, friendIds }: VoiceBroadcastInput,
  ): Promise<BroadcastResult> {
    // Absent : déjà parti (renvoi), expiré, ou envoyé par quelqu'un d'autre ; chaque ami le dira.
    const voice = this.attachmentsService.claim(
      attachmentId,
      author.id,
    )?.attachment;
    if (voice && !voice.voice) {
      throw new BadRequestException(
        'Seul un vocal peut être envoyé à plusieurs',
      );
    }

    const result = await this.deliver(author, id, friendIds, {
      action: 'voice',
      payload: async () =>
        voice
          ? {
              content: '',
              attachments: [await this.attachmentsService.duplicate(voice)],
            }
          : { error: EXPIRED },
    });

    // L'original n'a servi qu'aux copies. En cas d'échec, il reste le temps
    // d'un nouvel essai (et disparaît de lui-même sinon).
    if (voice && result.failed.length === 0) {
      void this.attachmentsService.discard([voice]);
    }
    return result;
  }

  sendText(
    author: ChatUser,
    { id, content, friendIds }: TextBroadcastInput,
  ): Promise<BroadcastResult> {
    return this.deliver(author, id, friendIds, {
      action: 'write',
      payload: () => Promise.resolve({ content, attachments: [] }),
    });
  }

  private async deliver(
    author: ChatUser,
    broadcastId: string,
    friendIds: string[],
    announcement: Announcement,
  ): Promise<BroadcastResult> {
    const outcomes = await Promise.all(
      friendIds.map(async (userId) => ({
        userId,
        error: await this.sendTo(author, userId, broadcastId, announcement),
      })),
    );
    return {
      sentTo: outcomes
        .filter(({ error }) => !error)
        .map(({ userId }) => userId),
      failed: outcomes.flatMap(({ userId, error }) =>
        error ? [{ userId, error }] : [],
      ),
    };
  }

  /** Fait partir l'annonce chez un ami ; renvoie ce qui l'en a empêché, ou `null`. */
  private async sendTo(
    author: ChatUser,
    friendId: string,
    broadcastId: string,
    { action, payload }: Announcement,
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
      // Renvoi après une réponse perdue : elle est déjà partie.
      const existing = store.find(messageId);
      if (existing) return existing.author.id === author.id ? null : FAILED;

      const restricted = restrictionError(rights, [action]);
      if (restricted) return restricted;
      const body = await payload();
      if ('error' in body) return body.error;

      const { message } = store.addMessage(
        {
          id: messageId,
          author,
          ...body,
          createdAt: new Date().toISOString(),
        },
        { recipientIds: recipientsOf(conversation, author.id) },
      );
      this.attachmentsService.expireAt(body.attachments, message.expiresAt);
      this.messages.publish(conversation, message);
      return null;
    } catch (error) {
      this.logger.error(`Annonce : échec vers ${friendId}`, error);
      return FAILED;
    }
  }
}
