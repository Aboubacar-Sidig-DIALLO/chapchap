import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Subscription } from 'rxjs';
import type { Server, Socket } from 'socket.io';
import { AttachmentsService } from '../attachments/attachments.service';
import { accountEvents } from '../auth/account-events';
import type {
  MessageActionAck,
  ServerToClientEvents,
  SocketData,
} from '../chat/chat.types';
import { notifyNewMessage } from '../chat/message-audience';
import { CLIENT_ORIGIN } from '../config';
import { SocialEvents } from '../social/social-events.service';
import { SocialGateway } from '../social/social.gateway';
import { ScheduledDeliveryService } from './scheduled-delivery.service';
import { ScheduledMessagesService } from './scheduled-messages.service';
import { ScheduleRequestService } from './schedule-request.service';
import { toScheduledView } from './scheduled-store';
import { scheduledIdSchema } from './scheduled.schemas';
import type { ScheduleAck, ScheduledMessage } from './scheduled.types';

type ScheduledServer = Server<
  Record<string, never>,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;
type ScheduledSocket = Socket<
  Record<string, never>,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

const GONE = "Ce message programmé n'est plus en attente";

/** Les connexions d'un auteur à une conversation : là où vit sa liste de messages programmés. */
function authorRoom(conversationKey: string, userId: string) {
  return `scheduled:${userId}:${conversationKey}`;
}

/**
 * Envoi programmé : l'auteur confie un message (texte, fichiers, vocal) qui
 * partira seul à l'heure choisie, même s'il n'est plus connecté. Il attend
 * en mémoire, jamais en base ; seul son auteur le voit d'ici là.
 */
@WebSocketGateway({ cors: { origin: CLIENT_ORIGIN, credentials: true } })
export class ScheduledGateway
  implements OnGatewayConnection, OnModuleInit, OnModuleDestroy
{
  // `!` : assigné par Nest après la construction (`@WebSocketServer`).
  @WebSocketServer()
  private readonly server!: ScheduledServer;
  private readonly subscriptions: Subscription[] = [];

  constructor(
    private readonly scheduled: ScheduledMessagesService,
    private readonly requests: ScheduleRequestService,
    private readonly delivery: ScheduledDeliveryService,
    private readonly attachmentsService: AttachmentsService,
    private readonly socialEvents: SocialEvents,
    private readonly socialGateway: SocialGateway,
  ) {}

  onModuleInit() {
    this.subscriptions.push(
      this.scheduled.due$.subscribe((entry) => void this.deliver(entry)),
      // Plus d'accès à la conversation, ou plus de compte : ses messages n'ont plus à partir.
      this.socialEvents.accessRevoked$.subscribe(
        ({ conversationKey, userIds }) =>
          this.drop(
            (entry) =>
              entry.conversationKey === conversationKey &&
              userIds.includes(entry.author.id),
          ),
      ),
      accountEvents.deleted$.subscribe(({ userId }) =>
        this.drop((entry) => entry.author.id === userId),
      ),
    );
  }

  onModuleDestroy() {
    for (const subscription of this.subscriptions) subscription.unsubscribe();
  }

  handleConnection(client: ScheduledSocket) {
    const { user, conversation } = client.data;
    void client.join(authorRoom(conversation.key, user.id));
    client.emit('scheduled:list', this.viewsFor(conversation.key, user.id));
  }

  @SubscribeMessage('message:schedule')
  async handleSchedule(
    @ConnectedSocket() client: ScheduledSocket,
    @MessageBody() payload: unknown,
  ): Promise<ScheduleAck> {
    const result = await this.requests.schedule(client.data, payload);
    if (result.ok && result.isNew) this.emitList(result.entry);
    return result.ok
      ? { ok: true, scheduled: toScheduledView(result.entry) }
      : result;
  }

  @SubscribeMessage('scheduled:cancel')
  handleCancel(
    @ConnectedSocket() client: ScheduledSocket,
    @MessageBody() id: unknown,
  ): MessageActionAck {
    const parsed = scheduledIdSchema.safeParse(id);
    const entry =
      parsed.success && this.scheduled.cancel(parsed.data, client.data.user.id);
    if (!entry) return { ok: false, error: GONE };

    void this.attachmentsService.discard(entry.attachments);
    this.emitList(entry);
    return { ok: true };
  }

  @SubscribeMessage('scheduled:send-now')
  handleSendNow(
    @ConnectedSocket() client: ScheduledSocket,
    @MessageBody() id: unknown,
  ): MessageActionAck {
    const parsed = scheduledIdSchema.safeParse(id);
    const isSent =
      parsed.success &&
      this.scheduled.sendNow(parsed.data, client.data.user.id);
    return isSent ? { ok: true } : { ok: false, error: GONE };
  }

  /** L'heure est venue : le message part pour tous, son auteur compris (ses autres onglets). */
  private async deliver(entry: ScheduledMessage) {
    const result = await this.delivery.deliver(entry).catch(() => ({
      ok: false as const,
      error: "Le message programmé n'a pas pu partir",
    }));

    if (result.ok) {
      const { message, conversation } = result;
      this.server.to(conversation.key).emit('message:new', message);
      notifyNewMessage(this.socialGateway, conversation, message);
    } else {
      void this.attachmentsService.discard(entry.attachments);
      this.server
        .to(authorRoom(entry.conversationKey, entry.author.id))
        .emit('scheduled:failed', { id: entry.id, error: result.error });
    }
    this.emitList(entry);
  }

  private drop(predicate: (entry: ScheduledMessage) => boolean) {
    for (const entry of this.scheduled.dropWhere(predicate)) {
      void this.attachmentsService.discard(entry.attachments);
    }
  }

  private viewsFor(conversationKey: string, userId: string) {
    return this.scheduled.listFor(conversationKey, userId).map(toScheduledView);
  }

  /** La liste à jour, pour toutes les connexions de l'auteur à cette conversation. */
  private emitList({ conversationKey, author }: ScheduledMessage) {
    this.server
      .to(authorRoom(conversationKey, author.id))
      .emit('scheduled:list', this.viewsFor(conversationKey, author.id));
  }
}
