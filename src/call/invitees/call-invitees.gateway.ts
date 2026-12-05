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
import type { Namespace, Socket } from 'socket.io';
import {
  type AuthSocketData,
  authenticateSocket,
} from '../../auth/socket-auth';
import type { MessageActionAck } from '../../chat/chat.types';
import { CLIENT_ORIGIN } from '../../config';
import { CallTransport } from '../call-transport';
import { CallCoordinator, parseMedia } from '../call.coordinator';
import type {
  CallJoinAck,
  CallRingAck,
  GuestServerEvents,
} from '../call.types';
import { CallService } from '../call.service';
import {
  CALL_INVITE_TOKEN_PATTERN,
  CALL_INVITEES_NAMESPACE,
  MAX_CALL_INVITEES,
} from './call-invitees.constants';
import { CallInviteesService } from './call-invitees.service';

/** Ce que le middleware garantit sur toute connexion d'invité d'appel acceptée. */
interface InviteeSocketData extends AuthSocketData {
  conversationKey: string;
  token: string;
}

type InviteeNamespace = Namespace<
  Record<string, never>,
  GuestServerEvents,
  Record<string, never>,
  InviteeSocketData
>;
type InviteeSocket = Socket<
  Record<string, never>,
  GuestServerEvents,
  Record<string, never>,
  InviteeSocketData
>;

const CALL_ENDED = 'CALL_ENDED';

/**
 * Invités d'un appel entre amis, avec compte. Ils se connectent à
 * `/call-invitees` : session + jeton d'invitation. Ils n'ont accès qu'à
 * l'appel (pas à la conversation privée des deux interlocuteurs).
 */
@WebSocketGateway({
  namespace: CALL_INVITEES_NAMESPACE,
  cors: { origin: CLIENT_ORIGIN },
})
export class CallInviteesGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  private readonly namespace!: InviteeNamespace;

  constructor(
    private readonly coordinator: CallCoordinator,
    private readonly transport: CallTransport,
    private readonly invitees: CallInviteesService,
    private readonly callService: CallService,
  ) {}

  afterInit(namespace: InviteeNamespace) {
    this.transport.attachInvitees(namespace);
    namespace.use(authenticateSocket);
    namespace.use((socket, next) => {
      const { token } = (socket.handshake.auth ?? {}) as Record<string, unknown>;
      const found =
        typeof token === 'string' && CALL_INVITE_TOKEN_PATTERN.test(token)
          ? this.invitees.authenticate(token, socket.data.user.id)
          : null;
      if (!found) return next(new Error(CALL_ENDED));

      socket.data.conversationKey = found.room.key;
      socket.data.token = token as string;
      next();
    });
  }

  handleConnection(client: InviteeSocket) {
    const { user, conversationKey } = client.data;
    for (const other of this.namespace.sockets.values()) {
      if (other.id !== client.id && other.data.user?.id === user.id) {
        other.disconnect(true);
      }
    }
    void client.join(conversationKey);
    client.emit(
      'call:participants',
      this.coordinator.participants(conversationKey),
    );
    client.emit('call:floor', this.coordinator.floor(conversationKey));
    client.emit('call:flash', this.coordinator.flash(conversationKey));
  }

  handleDisconnect(client: InviteeSocket) {
    const { conversationKey } = client.data;
    if (conversationKey) this.coordinator.leave(conversationKey, client.id);
  }

  @SubscribeMessage('call:join')
  handleJoin(
    @ConnectedSocket() client: InviteeSocket,
    @MessageBody() media: unknown,
  ): CallJoinAck {
    const found = this.invitees.authenticate(
      client.data.token,
      client.data.user.id,
    );
    if (!found) return { ok: false, error: 'L’appel est terminé' };
    return this.coordinator.join(
      found.room,
      { peerId: client.id, user: client.data.user },
      parseMedia(media),
    );
  }

  @SubscribeMessage('call:leave')
  handleLeave(@ConnectedSocket() client: InviteeSocket) {
    this.coordinator.leave(client.data.conversationKey, client.id);
  }

  @SubscribeMessage('call:media')
  handleMedia(
    @ConnectedSocket() client: InviteeSocket,
    @MessageBody() media: unknown,
  ) {
    this.coordinator.setMedia(
      client.data.conversationKey,
      client.id,
      parseMedia(media),
    );
  }

  @SubscribeMessage('call:signal')
  handleSignal(
    @ConnectedSocket() client: InviteeSocket,
    @MessageBody() payload: unknown,
  ) {
    this.coordinator.signal(client.data.conversationKey, client.id, payload);
  }

  @SubscribeMessage('call:floor-request')
  handleFloorRequest(
    @ConnectedSocket() client: InviteeSocket,
  ): MessageActionAck {
    return this.coordinator.floorForSelf(
      client.data.conversationKey,
      client.id,
      'request',
    );
  }

  @SubscribeMessage('call:floor-cancel')
  handleFloorCancel(@ConnectedSocket() client: InviteeSocket): MessageActionAck {
    return this.coordinator.floorForSelf(
      client.data.conversationKey,
      client.id,
      'cancel',
    );
  }

  @SubscribeMessage('call:floor-release')
  handleFloorRelease(
    @ConnectedSocket() client: InviteeSocket,
  ): MessageActionAck {
    return this.coordinator.floorForSelf(
      client.data.conversationKey,
      client.id,
      'release',
    );
  }

  @SubscribeMessage('call:react')
  handleReact(
    @ConnectedSocket() client: InviteeSocket,
    @MessageBody() emoji: unknown,
  ) {
    this.coordinator.react(client.data.conversationKey, client.id, emoji);
  }

  /**
   * L’hôte (membre d’origine) fait sonner d’autres amis : l’appel s’élargit
   * sans groupe. Les simples invités ne peuvent pas inviter.
   */
  @SubscribeMessage('call:ring')
  async handleRing(
    @ConnectedSocket() client: InviteeSocket,
    @MessageBody() userIds: unknown,
  ): Promise<CallRingAck> {
    if (
      !Array.isArray(userIds) ||
      userIds.length === 0 ||
      userIds.length > MAX_CALL_INVITEES ||
      !userIds.every((id): id is string => typeof id === 'string')
    ) {
      return { ok: false, error: 'Choisissez qui faire venir' };
    }

    const room = this.callService.find(client.data.conversationKey);
    if (!room?.has(client.id)) {
      return { ok: false, error: 'Vous n’êtes pas dans cet appel' };
    }

    const result = await this.invitees.invite(
      room,
      client.data.user,
      userIds,
    );
    if ('error' in result) return { ok: false, error: result.error };
    return { ok: true, rungIds: result.rungIds };
  }
}
