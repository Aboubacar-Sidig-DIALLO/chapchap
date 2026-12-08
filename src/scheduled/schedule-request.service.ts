import { Injectable } from '@nestjs/common';
import { AttachmentsService } from '../attachments/attachments.service';
import { MESSAGE_TTL_MS } from '../chat/chat.constants';
import { ChatService } from '../chat/chat.service';
import type { SocketData } from '../chat/chat.types';
import { parseMentions } from '../chat/mentions';
import { parseMessageDraft } from '../chat/message-draft';
import { parseReplyTo } from '../chat/replies';
import { ConversationAccessService } from '../social/conversation-access.service';
import { actionsOfMessage, restrictionError } from '../social/group-rights';
import { refOf } from './scheduled-delivery.service';
import { ScheduledMessagesService } from './scheduled-messages.service';
import type { ScheduleResult } from './scheduled-store';
import { scheduleMessageSchema, scheduleTimeError } from './scheduled.schemas';
import type { ScheduledMessage } from './scheduled.types';

const INVALID = 'Message programmé invalide';

/**
 * Accepte (ou refuse) une demande d'envoi programmé : mêmes règles qu'un
 * envoi immédiat — contenu, pièces jointes, citation, droits relus en base —
 * plus une heure dans la fenêtre permise.
 */
@Injectable()
export class ScheduleRequestService {
  constructor(
    private readonly scheduled: ScheduledMessagesService,
    private readonly chatService: ChatService,
    private readonly attachmentsService: AttachmentsService,
    private readonly conversationAccess: ConversationAccessService,
  ) {}

  async schedule(
    { user, conversation }: SocketData,
    payload: unknown,
  ): Promise<ScheduleResult> {
    const parsed = scheduleMessageSchema.safeParse(payload);
    if (!parsed.success) return { ok: false, error: INVALID };
    const input = parsed.data;

    // Demande renvoyée (réponse perdue) : on la confirme telle quelle.
    const existing = this.scheduled.find(input.id);
    if (existing) {
      return existing.author.id === user.id
        ? { ok: true, entry: existing, isNew: false }
        : { ok: false, error: INVALID };
    }

    const store = this.chatService.conversation(conversation.key);
    const ref = refOf(conversation);
    if (!ref || store.find(input.id)) return { ok: false, error: INVALID };
    const timeError = scheduleTimeError(input.scheduledAt);
    if (timeError) return { ok: false, error: timeError };

    const draft = parseMessageDraft(input, (ids) =>
      this.attachmentsService.resolve(ids, user.id),
    );
    if (!draft.ok) return draft;
    const reply = parseReplyTo(input.replyTo, (id) => store.find(id));
    if (!reply.ok) return reply;
    const mentioned = parseMentions(
      input.mentions,
      draft.content,
      conversation.members,
      user.id,
    );
    if (!mentioned.ok) return mentioned;

    const rights = await this.conversationAccess.rights(user.id, conversation);
    if (!rights) {
      return {
        ok: false,
        error: "Vous n'avez plus accès à cette conversation",
      };
    }
    const restricted = restrictionError(
      rights,
      actionsOfMessage(draft.content, draft.attachments),
    );
    if (restricted) return { ok: false, error: restricted };

    const result = this.scheduled.schedule({
      id: input.id,
      author: user,
      conversationKey: conversation.key,
      ref,
      content: draft.content,
      attachments: draft.attachments,
      viewOnce: draft.viewOnce,
      important: draft.important,
      ...(reply.replyTo && { replyTo: reply.replyTo }),
      mentionIds: mentioned.mentions.map(({ id }) => id),
      scheduledAt: input.scheduledAt,
      createdAt: Date.now(),
    });
    if (result.ok && result.isNew) this.holdAttachments(result.entry);
    return result;
  }

  /**
   * Les fichiers attendent avec le message (sans quoi ils expireraient
   * avant son heure), puis vivent une heure après, comme lui. À vue unique,
   * leur adresse publique cesse dès maintenant de les servir.
   */
  private holdAttachments({
    attachments,
    scheduledAt,
    viewOnce,
  }: ScheduledMessage) {
    const until = new Date(scheduledAt + MESSAGE_TTL_MS).toISOString();
    this.attachmentsService.expireAt(attachments, until);
    if (viewOnce) this.attachmentsService.seal(attachments);
  }
}
