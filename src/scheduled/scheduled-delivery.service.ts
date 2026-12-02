import { Injectable } from '@nestjs/common';
import { AttachmentsService } from '../attachments/attachments.service';
import { ChatService } from '../chat/chat.service';
import type { ChatMessage } from '../chat/chat.types';
import { recipientsOf } from '../chat/message-audience';
import { parseMentions } from '../chat/mentions';
import { parseReplyTo } from '../chat/replies';
import {
  type Conversation,
  ConversationAccessService,
  type ConversationRef,
  rightsIn,
} from '../social/conversation-access.service';
import { actionsOfMessage, restrictionError } from '../social/group-rights';
import type { ScheduledMessage } from './scheduled.types';

export type Delivery =
  | { ok: true; message: ChatMessage; conversation: Conversation }
  | { ok: false; error: string };

const NO_ACCESS = "Vous n'avez plus accès à cette conversation";

/** La conversation, telle qu'on la redemande pour revérifier l'accès. */
export function refOf(conversation: Conversation): ConversationRef | null {
  if (conversation.type === 'direct' && conversation.friendId) {
    return { type: 'direct', userId: conversation.friendId };
  }
  if (conversation.type === 'group' && conversation.groupId) {
    return { type: 'group', groupId: conversation.groupId };
  }
  return null;
}

/**
 * Fait partir un message programmé, comme un envoi immédiat de son auteur :
 * l'accès et les droits sont relus en base à l'instant de l'envoi (une
 * amitié, un groupe ou une autorisation a pu changer pendant l'attente).
 */
@Injectable()
export class ScheduledDeliveryService {
  constructor(
    private readonly chatService: ChatService,
    private readonly attachmentsService: AttachmentsService,
    private readonly conversationAccess: ConversationAccessService,
  ) {}

  async deliver(entry: ScheduledMessage): Promise<Delivery> {
    const { author, content, attachments, viewOnce, important } = entry;
    const conversation = await this.conversationAccess.open(
      author.id,
      entry.ref,
    );
    const rights = conversation && rightsIn(conversation, author.id);
    if (!conversation || !rights) return { ok: false, error: NO_ACCESS };

    const restricted = restrictionError(
      rights,
      actionsOfMessage(content, attachments),
    );
    if (restricted) return { ok: false, error: restricted };
    if (attachments.some(({ id }) => !this.attachmentsService.find(id))) {
      return { ok: false, error: 'Une pièce jointe a expiré entre-temps' };
    }

    const store = this.chatService.conversation(conversation.key);
    // Le message cité a pu disparaître pendant l'attente : on envoie sans la citation.
    const reply = parseReplyTo(entry.replyTo, (id) => store.find(id));
    const replyTo = reply.ok ? reply.replyTo : undefined;
    // Un membre mentionné a pu partir entre-temps : il n'est plus mentionné.
    const mentioned = parseMentions(
      entry.mentionIds,
      content,
      conversation.members,
      author.id,
    );
    const mentions = mentioned.ok ? mentioned.mentions : [];

    const { message, isNew } = store.addMessage(
      {
        id: entry.id,
        author,
        content,
        attachments,
        createdAt: new Date().toISOString(),
        ...(replyTo && { replyTo }),
        ...(important && { important: true as const }),
        ...(mentions.length > 0 && { mentions }),
      },
      { recipientIds: recipientsOf(conversation, author.id), viewOnce },
    );
    if (!isNew) return { ok: false, error: 'Ce message a déjà été envoyé' };

    // Gardés jusque-là pour l'attente : les fichiers vivent désormais autant que le message.
    this.attachmentsService.expireAt(attachments, message.expiresAt);
    return { ok: true, message, conversation };
  }
}
