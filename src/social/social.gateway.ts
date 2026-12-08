import type { OnModuleDestroy } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Subscription } from 'rxjs';
import type { Namespace, Socket } from 'socket.io';
import { accountEvents } from '../auth/account-events';
import { type AuthSocketData, authenticateSocket } from '../auth/socket-auth';
import { CLIENT_ORIGIN } from '../config';
import {
  CALL_PUSH_TTL_S,
  MESSAGE_PUSH_TTL_S,
  SOCIAL_PUSH_TTL_S,
} from '../push/push.config';
import {
  callNotification,
  messageNotification,
  socialNotification,
} from '../push/push.notifications';
import { PushService } from '../push/push.service';
import type { MessagePreview } from '../push/push.types';
import {
  type Conversation,
  directKey,
  parseConversationRef,
} from './conversation-access.service';
import { FriendsService } from './friends.service';
import { GroupsService } from './groups.service';
import {
  type OngoingCallUpdate,
  OngoingCallsService,
} from './ongoing-calls.service';
import { PresenceService } from './presence.service';
import type {
  CallInvite,
  ConversationTarget,
  MessageNotice,
  MessageRemovedNotice,
  MessagesReadNotice,
  PresenceChange,
  PublicUser,
  SocialClientEvents,
  SocialNotice,
  SocialServerEvents,
  VoiceListenedNotice,
} from './social.types';
import { userRoom } from './social.utils';

type SocialNamespace = Namespace<
  SocialClientEvents,
  SocialServerEvents,
  Record<string, never>,
  AuthSocketData
>;
type SocialSocket = Socket<
  SocialClientEvents,
  SocialServerEvents,
  Record<string, never>,
  AuthSocketData
>;

/**
 * Temps réel de l'accueil (espace `/social`, distinct des conversations).
 * Relaie aussi la présence
 * de chacun (en ligne, hors ligne depuis…) à ses seuls amis, et les appels
 * des conversations privées et de groupe à leurs seuls membres.
 *
 * Le serveur ne fait que prévenir : le client recharge ensuite ses listes
 * depuis l'API, qui reste la seule source de vérité. Seul message accepté du
 * client : le refus d'un appel qui sonne (« Refuser » sur l'accueil).
 */
@WebSocketGateway({
  namespace: 'social',
  cors: { origin: CLIENT_ORIGIN, credentials: true },
})
export class SocialGateway
  implements
    OnGatewayInit,
    OnGatewayConnection,
    OnGatewayDisconnect,
    OnModuleDestroy
{
  // `!` : assigné par Nest après la construction (`@WebSocketServer`).
  @WebSocketServer()
  private readonly server!: SocialNamespace;
  private readonly subscriptions: Subscription[] = [];

  constructor(
    private readonly presence: PresenceService,
    private readonly friendsService: FriendsService,
    private readonly groupsService: GroupsService,
    private readonly ongoingCalls: OngoingCallsService,
    private readonly push: PushService,
  ) {}

  /** Seules les connexions avec une session valide sont acceptées. */
  afterInit(server: SocialNamespace) {
    server.use(authenticateSocket);
    this.subscriptions.push(
      this.presence.changes$.subscribe(
        (change) => void this.notifyPresence(change),
      ),
      this.ongoingCalls.changes$.subscribe(
        (update) => void this.notifyCall(update),
      ),
      this.ongoingCalls.invitations$.subscribe(
        ({ conversation, userIds, by }) =>
          this.ring(conversation, userIds, { by, reason: 'invited' }),
      ),
      this.ongoingCalls.inviteeRings$.subscribe((ring) =>
        this.ringInvitee(ring),
      ),
      this.ongoingCalls.inviteeEnded$.subscribe((ended) =>
        this.endInviteeRing(ended),
      ),
      accountEvents.signedOutEverywhere$.subscribe(({ userId }) =>
        this.endSessions(userId),
      ),
    );
  }

  onModuleDestroy() {
    for (const subscription of this.subscriptions) subscription.unsubscribe();
  }

  /** `client.data.user` vient de la session (voir `authenticateSocket`). */
  async handleConnection(client: SocialSocket) {
    // Une session « en tant que » ne met pas l'utilisateur en ligne.
    if (!client.data.readOnly) this.presence.connected(client.data.user.id);
    await client.join(userRoom(client.data.user.id));
  }

  handleDisconnect(client: SocialSocket) {
    if (client.data.user && !client.data.readOnly) {
      this.presence.disconnected(client.data.user.id);
    }
  }

  /**
   * Refuse l'appel d'un ami. La conversation est déduite de la session : on ne
   * peut refuser qu'un appel qui vous est destiné.
   */
  @SubscribeMessage('call:decline')
  handleDeclineCall(
    @ConnectedSocket() client: SocialSocket,
    @MessageBody() payload: unknown,
  ) {
    const { userId } = (payload ?? {}) as Record<string, unknown>;
    const ref = parseConversationRef({ type: 'direct', userId });
    const self = client.data.user.id;
    if (ref?.type !== 'direct' || ref.userId === self) return;
    this.ongoingCalls.decline(directKey(self, ref.userId), self);
  }

  /** Sessions fermées : prévient ses onglets, puis ferme leurs connexions. */
  private endSessions(userId: string) {
    this.server.to(userRoom(userId)).emit('session:ended');
    this.server.in(userRoom(userId)).disconnectSockets(true);
  }

  /** Annonce une arrivée ou un départ aux seuls amis de l'utilisateur. */
  private async notifyPresence(change: PresenceChange) {
    const friendIds = await this.friendsService.friendIds(change.userId);
    if (friendIds.length === 0) return;
    this.server.to(friendIds.map(userRoom)).emit('presence:changed', change);
  }

  /**
   * Annonce un appel (début, participants, fin) aux membres de la
   * conversation, et le fait sonner chez les autres quand il commence — pas
   * chez qui a mis le groupe en sourdine : il voit l'appel en cours, sans
   * sonnerie. Une invitation à le rejoindre, elle, sonne toujours.
   */
  private async notifyCall({
    conversation,
    call,
    startedBy,
  }: OngoingCallUpdate) {
    const memberIds = await this.membersOf(conversation);
    const mutedIds = new Set(
      startedBy && conversation.groupId
        ? await this.groupsService.mutedMemberIds(
            conversation.groupId,
            memberIds,
          )
        : [],
    );
    // Appel éclair : sa durée sonne avec lui (« 10 min »), on sait que ce sera bref.
    const flashMs = startedBy
      ? (call?.view(startedBy.id).flash?.durationMs ?? null)
      : null;
    for (const userId of memberIds) {
      const target = targetFor(conversation, userId);
      if (!target) continue;
      const room = userRoom(userId);
      this.server.to(room).emit('call:changed', {
        conversation: target,
        call: call?.view(userId) ?? null,
      });
      if (startedBy && startedBy.id !== userId && !mutedIds.has(userId)) {
        this.ring(conversation, [userId], {
          by: startedBy,
          reason: 'started',
          flashMs,
        });
      }
    }
  }

  /** C'est l'heure de l'appel prévu par `by` (et son sujet) : il sonne chez `userIds`. */
  ringScheduledCall(
    conversation: Conversation,
    userIds: string[],
    by: PublicUser,
    title: string | null,
  ) {
    this.ring(conversation, userIds, { by, reason: 'scheduled', title });
  }

  /**
   * Fait sonner l'appel chez `userIds`, dans l'application et, fermée, par
   * une notification le temps de la sonnerie.
   */
  private ring(
    conversation: Conversation,
    userIds: string[],
    invite: Omit<CallInvite, 'conversation'>,
  ) {
    const createdAt = new Date().toISOString();
    for (const userId of userIds) {
      const target = targetFor(conversation, userId);
      if (!target) continue;
      this.server
        .to(userRoom(userId))
        .emit('call:started', { conversation: target, ...invite });
      this.push.send([userId], callNotification(target, invite, createdAt), {
        ttl: CALL_PUSH_TTL_S,
        urgency: 'high',
      });
    }
  }

  /**
   * Fait sonner un ami pour rejoindre un appel entre amis élargi : jeton
   * dédié, sans ouvrir leur conversation privée.
   */
  private ringInvitee({
    userId,
    token,
    title,
    by,
  }: {
    userId: string;
    token: string;
    title: string;
    by: PublicUser;
  }) {
    const conversation: ConversationTarget = {
      type: 'call-invite',
      token,
      title,
    };
    const invite = { by, reason: 'invited' as const };
    const createdAt = new Date().toISOString();
    this.server
      .to(userRoom(userId))
      .emit('call:started', { conversation, ...invite });
    this.push.send(
      [userId],
      callNotification(conversation, invite, createdAt),
      { ttl: CALL_PUSH_TTL_S, urgency: 'high' },
    );
  }

  /**
   * Retire la sonnerie d’une invitation d’appel : l’hôte a raccroché, ou
   * l’appel s’est terminé avant que l’invité n’entre.
   */
  private endInviteeRing({ userId, token }: { userId: string; token: string }) {
    this.server.to(userRoom(userId)).emit('call:changed', {
      conversation: { type: 'call-invite', token, title: '' },
      call: null,
    });
  }

  /**
   * Membres à prévenir. Pour un groupe, relus en base : la liste connue à
   * l'ouverture de la conversation inclut peut-être quelqu'un qui l'a quitté.
   */
  private async membersOf(conversation: Conversation): Promise<string[]> {
    if (conversation.groupId) {
      return this.groupsService.memberIds(conversation.groupId);
    }
    return conversation.memberIds;
  }

  /**
   * Prévient `userIds` que leurs amis, demandes ou groupes ont changé, avec
   * éventuellement un événement à leur annoncer.
   */
  notifyChange(userIds: string[], notice: SocialNotice | null = null) {
    if (userIds.length === 0) return;
    this.server.to(userIds.map(userRoom)).emit('social:changed', { notice });
    if (notice) {
      this.push.send(
        userIds,
        socialNotification(notice, new Date().toISOString()),
        { ttl: SOCIAL_PUSH_TTL_S, urgency: 'normal' },
      );
    }
  }

  /**
   * Signale un nouveau message aux destinataires : pastille et annonce sur
   * l'accueil, notification push hors de l'application (`preview` : son genre,
   * jamais son contenu).
   *
   * Groupe en sourdine : la pastille compte toujours (l'accueil le sait et
   * n'annonce rien), mais aucune notification ne part — sauf s'il vous
   * mentionne.
   */
  async notifyMessage(
    userIds: string[],
    notice: MessageNotice,
    preview: MessagePreview,
  ) {
    if (userIds.length === 0) return;
    this.server.to(userIds.map(userRoom)).emit('social:message', notice);
    const { conversation } = notice;
    const mutedIds =
      conversation.type === 'group' && !notice.mentioned
        ? new Set(
            await this.groupsService.mutedMemberIds(
              conversation.groupId,
              userIds,
            ),
          )
        : new Set<string>();
    this.push.send(
      userIds.filter((id) => !mutedIds.has(id)),
      messageNotification(
        notice.conversation,
        notice.from,
        preview,
        new Date().toISOString(),
        notice.mentioned,
      ),
      { ttl: MESSAGE_PUSH_TTL_S, urgency: 'high' },
    );
  }

  /** Signale aux destinataires qu'un message annoncé n'est plus à lire (pastille décomptée). */
  notifyMessageRemoved(userIds: string[], notice: MessageRemovedNotice) {
    if (userIds.length === 0) return;
    this.server
      .to(userIds.map(userRoom))
      .emit('social:message-removed', notice);
  }

  /**
   * Signale à `userId` seul (tous ses écrans) qu'il a écouté ce vocal jusqu'au
   * bout : il quitte ses vocaux en attente, quel que soit l'endroit de l'écoute.
   */
  notifyVoiceListened(userId: string, notice: VoiceListenedNotice) {
    this.server.to(userRoom(userId)).emit('social:voice-listened', notice);
  }

  /**
   * Signale à `userId` seul (tous ses écrans) qu'il a vu ces messages, lus
   * sur l'un d'eux : ils quittent ses non-lus partout, sans attendre un
   * rechargement. Les vocaux restent à écouter : vus n'est pas entendus.
   */
  notifyMessagesRead(userId: string, notice: MessagesReadNotice) {
    if (notice.messageIds.length === 0) return;
    this.server.to(userRoom(userId)).emit('social:messages-read', notice);
  }
}

/** La conversation vue par `userId` : l'ami avec qui il parle, ou le groupe. */
function targetFor(
  conversation: Conversation,
  userId: string,
): ConversationTarget | null {
  if (conversation.groupId) {
    return {
      type: 'group',
      groupId: conversation.groupId,
      groupName: conversation.title,
    };
  }
  const friendId = conversation.memberIds.find((id) => id !== userId);
  return friendId ? { type: 'direct', userId: friendId } : null;
}
