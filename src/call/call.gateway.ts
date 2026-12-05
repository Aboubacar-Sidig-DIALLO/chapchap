import type { OnModuleDestroy } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import type { Subscription } from 'rxjs';
import type { Server, Socket } from 'socket.io';
import type {
  ChatUser,
  MessageActionAck,
  ServerToClientEvents,
  SocketData,
} from '../chat/chat.types';
import { CLIENT_ORIGIN } from '../config';
import {
  ConversationAccessService,
  groupKey,
} from '../social/conversation-access.service';
import {
  type CallManagerRole,
  canModerateCall,
  canOverrule,
  managesCall,
  restrictionError,
} from '../social/group-rights';
import { SocialEvents } from '../social/social-events.service';
import { GROUP_MAX_MEMBERS } from '../social/social.constants';
import { CallTransport } from './call-transport';
import { CallCoordinator, type CallPeer, parseMedia } from './call.coordinator';
import { type CallRoom, CallService } from './call.service';
import type { CallJoinAck, CallParticipant, CallRingAck } from './call.types';
import {
  FLASH_CALL_MAX_MINUTES,
  FLASH_CALL_MIN_MINUTES,
  flashMinutesOf,
  parseFlashMinutes,
} from './flash-call';
import { CallGuestsService } from './guests/call-guests.service';
import { CallInviteesService } from './invitees/call-invitees.service';

type CallServer = Server<
  Record<string, never>,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;
type CallSocket = Socket<
  Record<string, never>,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

const NO_ACCESS = "Vous n'avez plus accès à cette conversation";
const NOT_MODERATOR =
  'Seuls le propriétaire, les administrateurs et l’hôte peuvent gérer le direct';
const HOST_OUTRANKED =
  'Le propriétaire ou un administrateur est dans le direct : c’est lui qui le gère';
const RING_RESERVED =
  'Seuls le propriétaire et les administrateurs peuvent faire venir des membres';

/** Qui, faute de droits, ne peut pas être géré par un moins haut que lui. */
const OUT_OF_REACH: Record<CallManagerRole, string> = {
  owner: 'Le propriétaire du groupe ne peut pas être géré',
  admin: 'Seul le propriétaire peut agir sur un administrateur',
  host: 'Seuls le propriétaire et les administrateurs peuvent agir sur l’hôte',
};
const ALREADY_GONE = 'Cette personne a déjà quitté le direct';

/**
 * Qui gère le direct de son groupe (propriétaire, administrateur, ou hôte en
 * leur absence), droits relus en base.
 */
interface Moderator {
  room: CallRoom;
  /** Le rôle qui lui donne la main, compte tenu de qui est présent. */
  role: CallManagerRole;
  /** Sa propre connexion : on n'agit pas sur soi-même (sa touche micro est là pour ça). */
  peerId: string;
}

/** Ce qu'un propriétaire ou administrateur fait d'un participant (droits déjà vérifiés). */
type ModerationAction = (room: CallRoom, peerId: string, by: ChatUser) => void;

/** Ce qui, propre à une action, l'empêche sur ce participant ; `null` : rien. */
type ModerationGuard = (
  moderator: Moderator,
  target: CallParticipant,
) => string | null;

type ModeratorCheck =
  { ok: true; moderator: Moderator } | { ok: false; error: string };

function peerOf(client: CallSocket): CallPeer {
  return { peerId: client.id, user: client.data.user };
}

/**
 * Les appels vus par les membres d'une conversation, sur la connexion du chat
 * (session et accès vérifiés par ses middlewares). Le déroulement lui-même
 * est confié à `CallCoordinator`, partagé avec les invités d'un appel de groupe.
 *
 * Lancer un appel peut être réservé aux administrateurs par le propriétaire ;
 * le rejoindre, jamais. Pendant un direct de groupe, le propriétaire et les
 * administrateurs le gèrent : faire venir les autres membres, couper un
 * micro (ou tous), retirer quelqu'un.
 * Chaque fois, les rôles sont relus en base, et nul n'agit sur plus haut ou
 * égal à lui (`canModerateCall`).
 */
@WebSocketGateway({ cors: { origin: CLIENT_ORIGIN, credentials: true } })
export class CallGateway
  implements
    OnGatewayInit,
    OnGatewayConnection,
    OnGatewayDisconnect,
    OnModuleDestroy
{
  private subscription?: Subscription;

  constructor(
    private readonly callService: CallService,
    private readonly coordinator: CallCoordinator,
    private readonly transport: CallTransport,
    private readonly conversationAccess: ConversationAccessService,
    private readonly callGuests: CallGuestsService,
    private readonly callInvitees: CallInviteesService,
    private readonly socialEvents: SocialEvents,
  ) {}

  afterInit(server: CallServer) {
    this.transport.attachMembers(server);
    // Rôles changés en plein direct : ce que chacun peut y faire suit aussitôt.
    this.subscription = this.socialEvents.groupUpdated$.subscribe(
      (groupId) => void this.followGroup(groupId),
    );
    // Deux amis se bloquent : leur appel s'arrête aussitôt, pour les deux.
    this.subscription.add(
      this.socialEvents.directBlockChanged$.subscribe(
        ({ conversationKey, isBlocked }) => {
          if (isBlocked) this.coordinator.endCall(conversationKey);
        },
      ),
    );
  }

  onModuleDestroy() {
    this.subscription?.unsubscribe();
  }

  /**
   * Chacun voit s'il y a un appel en cours dans sa conversation, même sans y
   * être ; et s'il en a été retiré, il le sait dès l'ouverture : rien ne lui
   * propose d'y entrer.
   */
  handleConnection(client: CallSocket) {
    const { conversation, user } = client.data;
    client.emit(
      'call:participants',
      this.coordinator.participants(conversation.key),
    );
    client.emit('call:floor', this.coordinator.floor(conversation.key));
    client.emit('call:flash', this.coordinator.flash(conversation.key));
    const removedBy = this.callService
      .find(conversation.key)
      ?.removerOf(user.id);
    if (removedBy) client.emit('call:removed', { by: removedBy });
  }

  handleDisconnect(client: CallSocket) {
    const { conversation } = client.data;
    if (conversation) this.coordinator.leave(conversation.key, client.id);
  }

  /**
   * Lance l'appel ou y entre ; la réponse liste les participants à qui se
   * connecter. `flashMinutes` (de 1 à 60) : qui lance l'appel en fait un
   * appel éclair, qui se terminera tout seul.
   */
  @SubscribeMessage('call:join')
  async handleJoin(
    @ConnectedSocket() client: CallSocket,
    @MessageBody() payload: unknown,
  ): Promise<CallJoinAck> {
    const flashMs = parseFlashMinutes(flashMinutesOf(payload));
    if (flashMs === 'invalid') {
      return {
        ok: false,
        error: `Un appel éclair dure de ${FLASH_CALL_MIN_MINUTES} à ${FLASH_CALL_MAX_MINUTES} minutes`,
      };
    }
    const startError = await this.startError(client);
    if (startError) return { ok: false, error: startError };

    const room = this.callService.room(client.data.conversation);
    return this.coordinator.join(
      room,
      peerOf(client),
      parseMedia(payload),
      flashMs,
    );
  }

  /** Raccroche (entre amis, l'appel prend fin pour les deux) ou quitte le direct. */
  @SubscribeMessage('call:leave')
  handleLeave(@ConnectedSocket() client: CallSocket) {
    this.coordinator.leave(client.data.conversation.key, client.id);
  }

  /** Refuse l'appel d'un ami qui sonne, depuis la conversation. */
  @SubscribeMessage('call:decline')
  handleDecline(@ConnectedSocket() client: CallSocket) {
    this.coordinator.decline(client.data.conversation.key, client.data.user.id);
  }

  /** Micro coupé ou rétabli, caméra allumée ou éteinte. */
  @SubscribeMessage('call:media')
  handleMedia(
    @ConnectedSocket() client: CallSocket,
    @MessageBody() media: unknown,
  ) {
    this.coordinator.setMedia(
      client.data.conversation.key,
      client.id,
      parseMedia(media),
    );
  }

  /** Relaie un message WebRTC à un autre participant du même appel (jamais au-delà). */
  @SubscribeMessage('call:signal')
  handleSignal(
    @ConnectedSocket() client: CallSocket,
    @MessageBody() payload: unknown,
  ) {
    this.coordinator.signal(client.data.conversation.key, client.id, payload);
  }

  /** Réaction envoyée pendant l'appel : elle s'envole chez tous les participants. */
  @SubscribeMessage('call:react')
  handleReact(
    @ConnectedSocket() client: CallSocket,
    @MessageBody() emoji: unknown,
  ) {
    this.coordinator.react(client.data.conversation.key, client.id, emoji);
  }

  /**
   * Coupe le micro d'un participant (même déjà coupé par lui) et le bloque :
   * seuls le propriétaire ou un administrateur pourront le réactiver.
   */
  @SubscribeMessage('call:mute')
  handleMute(
    @ConnectedSocket() client: CallSocket,
    @MessageBody() peerId: unknown,
  ): Promise<MessageActionAck> {
    return this.moderateOne(client, peerId, (room, target, by) =>
      this.coordinator.mute(room, target, by),
    );
  }

  /**
   * Réactive le micro bloqué d'un participant : il se rouvre chez lui. Pas
   * si plus haut que soi l'a coupé (un hôte ne lève pas le choix d'un admin).
   */
  @SubscribeMessage('call:unmute')
  handleUnmute(
    @ConnectedSocket() client: CallSocket,
    @MessageBody() peerId: unknown,
  ): Promise<MessageActionAck> {
    return this.moderateOne(
      client,
      peerId,
      (room, target, by) => this.coordinator.unmute(room, target, by),
      micLockError,
    );
  }

  /** Coupe et bloque tous les micros que l'on a le droit de gérer (ni le sien, ni ceux de ses pairs). */
  @SubscribeMessage('call:mute-all')
  handleMuteAll(
    @ConnectedSocket() client: CallSocket,
  ): Promise<MessageActionAck> {
    return this.moderateAll(client, (room, target, by) =>
      this.coordinator.mute(room, target, by),
    );
  }

  /** Réactive tous les micros bloqués que l'on a le droit de gérer (pas ceux coupés de plus haut). */
  @SubscribeMessage('call:unmute-all')
  handleUnmuteAll(
    @ConnectedSocket() client: CallSocket,
  ): Promise<MessageActionAck> {
    return this.moderateAll(
      client,
      (room, target, by) => this.coordinator.unmute(room, target, by),
      micLockError,
    );
  }

  /**
   * Retire un participant du direct : un membre n'y revient pas tant qu'il
   * dure ; un invité perd aussi son laissez-passer.
   */
  @SubscribeMessage('call:remove')
  handleRemove(
    @ConnectedSocket() client: CallSocket,
    @MessageBody() peerId: unknown,
  ): Promise<MessageActionAck> {
    return this.moderateOne(client, peerId, (room, target, by) => {
      if (!this.callGuests.removeGuest(room, target, by)) {
        this.coordinator.remove(room, target, by);
      }
    });
  }

  /**
   * Fait sonner pour rejoindre l'appel en cours.
   * - Groupe : membres absents (propriétaire / administrateurs).
   * - Entre amis : amis de l'appelant, sans créer de groupe ni d'amitié avec
   *   l'autre interlocuteur ; l'appel s'élargit le temps qu'il dure.
   */
  @SubscribeMessage('call:ring')
  async handleRing(
    @ConnectedSocket() client: CallSocket,
    @MessageBody() userIds: unknown,
  ): Promise<CallRingAck> {
    if (
      !Array.isArray(userIds) ||
      userIds.length > GROUP_MAX_MEMBERS ||
      !userIds.every((id): id is string => typeof id === 'string')
    ) {
      return { ok: false, error: 'Choisissez qui faire venir' };
    }

    const room = this.callService.find(client.data.conversation.key);
    if (!room?.has(client.id)) {
      return { ok: false, error: 'Vous n’êtes pas dans cet appel' };
    }

    if (room.isDirect) {
      const result = await this.callInvitees.invite(
        room,
        client.data.user,
        userIds,
      );
      if ('error' in result) return { ok: false, error: result.error };
      return { ok: true, rungIds: result.rungIds };
    }

    const check = await this.moderatorOf(client);
    if (!check.ok) return check;
    // Rajouter quelqu'un (et lever un retrait) reste au propriétaire et aux administrateurs.
    if (check.moderator.role === 'host') {
      return { ok: false, error: RING_RESERVED };
    }

    const members = new Set(check.moderator.room.conversation.memberIds);
    const rungIds = [...new Set(userIds)].filter(
      (id) => members.has(id) && check.moderator.room.canRing(id),
    );
    if (rungIds.length === 0) {
      return {
        ok: false,
        error: 'Ils sont déjà dans le direct, ou viennent d’être appelés',
      };
    }
    this.coordinator.ring(check.moderator.room, rungIds, client.data.user);
    return { ok: true, rungIds };
  }

  /**
   * Active ou désactive le tour de parole : une seule personne parle à la
   * fois, et la parole passe de l'un à l'autre dans l'ordre des demandes.
   */
  @SubscribeMessage('call:floor-mode')
  async handleFloorMode(
    @ConnectedSocket() client: CallSocket,
    @MessageBody() enabled: unknown,
  ): Promise<MessageActionAck> {
    if (typeof enabled !== 'boolean')
      return { ok: false, error: 'Réglage invalide' };
    const check = await this.moderatorOf(client);
    if (!check.ok) return check;
    const { room, role } = check.moderator;
    // Libérer la parole qu'a organisée plus haut que soi : non.
    const enabledBy = room.floorState()?.enabledBy;
    if (!enabled && enabledBy && !canOverrule(role, room.roleOf(enabledBy))) {
      return {
        ok: false,
        error: `${enabledBy.name} a organisé la parole : vous ne pouvez pas la libérer`,
      };
    }
    this.coordinator.setFloorMode(room, enabled, client.data.user);
    return { ok: true };
  }

  /** Demande la parole (aussitôt si elle est libre, sinon en file). */
  @SubscribeMessage('call:floor-request')
  handleFloorRequest(@ConnectedSocket() client: CallSocket): MessageActionAck {
    return this.coordinator.floorForSelf(
      client.data.conversation.key,
      client.id,
      'request',
    );
  }

  /** Retire sa demande de parole. */
  @SubscribeMessage('call:floor-cancel')
  handleFloorCancel(@ConnectedSocket() client: CallSocket): MessageActionAck {
    return this.coordinator.floorForSelf(
      client.data.conversation.key,
      client.id,
      'cancel',
    );
  }

  /** Rend la parole : elle passe au premier de la file. */
  @SubscribeMessage('call:floor-release')
  handleFloorRelease(@ConnectedSocket() client: CallSocket): MessageActionAck {
    return this.coordinator.floorForSelf(
      client.data.conversation.key,
      client.id,
      'release',
    );
  }

  /**
   * Donne la parole à quelqu'un de précis, hors de la file (soi compris) ;
   * son micro, s'il était bloqué, est réactivé. On ne la reprend pas à plus
   * haut que soi.
   */
  @SubscribeMessage('call:floor-give')
  async handleFloorGive(
    @ConnectedSocket() client: CallSocket,
    @MessageBody() peerId: unknown,
  ): Promise<MessageActionAck> {
    const check = await this.moderatorOf(client);
    if (!check.ok) return check;
    const { room } = check.moderator;
    const target = typeof peerId === 'string' ? room.get(peerId) : undefined;
    if (!target) return { ok: false, error: ALREADY_GONE };
    // Lui donner la parole rouvre son micro : pas s'il a été coupé de plus haut.
    const error =
      floorTakeoverError(check.moderator, client.data.user.id) ??
      micLockError(check.moderator, target);
    if (error) return { ok: false, error };

    this.coordinator.giveFloor(room, target.peerId, client.data.user);
    return { ok: true };
  }

  /**
   * Retire la parole à l'orateur (s'il la monopolise) : elle passe au premier
   * de la file, et il sait qui la lui a retirée. Pas à plus haut que soi.
   */
  @SubscribeMessage('call:floor-revoke')
  async handleFloorRevoke(
    @ConnectedSocket() client: CallSocket,
  ): Promise<MessageActionAck> {
    const check = await this.moderatorOf(client);
    if (!check.ok) return check;
    const error = floorTakeoverError(check.moderator, client.data.user.id);
    if (error) return { ok: false, error };

    this.coordinator.revokeFloor(check.moderator.room, client.data.user);
    return { ok: true };
  }

  /**
   * Une action de gestion sur un participant, si l'on a la main sur lui
   * (et si `guard`, propre à l'action, ne s'y oppose pas).
   */
  private async moderateOne(
    client: CallSocket,
    peerId: unknown,
    action: ModerationAction,
    guard?: ModerationGuard,
  ): Promise<MessageActionAck> {
    const check = await this.moderatorOf(client);
    if (!check.ok) return check;
    const { moderator } = check;
    const target =
      typeof peerId === 'string' ? moderator.room.get(peerId) : undefined;
    const error =
      targetError(moderator, target) ??
      (target && guard ? guard(moderator, target) : null);
    if (error) return { ok: false, error };

    action(check.moderator.room, peerId as string, client.data.user);
    return { ok: true };
  }

  /** Une action de gestion sur chaque participant dont on a la main (jamais soi-même). */
  private async moderateAll(
    client: CallSocket,
    action: ModerationAction,
    guard?: ModerationGuard,
  ): Promise<MessageActionAck> {
    const check = await this.moderatorOf(client);
    if (!check.ok) return check;

    const { moderator } = check;
    const { room, role } = moderator;
    for (const participant of room.list()) {
      if (
        canModerateCall(role, participant.role) &&
        !guard?.(moderator, participant)
      ) {
        action(room, participant.peerId, client.data.user);
      }
    }
    return { ok: true };
  }

  /**
   * Le participant peut-il gérer le direct de son groupe ? Il doit y être, et
   * y être propriétaire, administrateur, ou hôte en leur absence : rôles
   * relus en base, que la salle reprend au passage (ce que chacun voit reste
   * juste).
   */
  private async moderatorOf(client: CallSocket): Promise<ModeratorCheck> {
    const { user, conversation } = client.data;
    const room = this.callService.find(conversation.key);
    if (!conversation.groupId || !room?.has(client.id)) {
      return { ok: false, error: 'Vous n’êtes pas dans ce direct' };
    }
    const fresh = await this.conversationAccess.group(conversation.groupId);
    if (!fresh?.rolesByUser[user.id]) return { ok: false, error: NO_ACCESS };
    room.updateConversation(fresh);
    const role = room.authorityOf(user);
    if (!managesCall(role)) {
      const error =
        room.roleOf(user) === 'host' ? HOST_OUTRANKED : NOT_MODERATOR;
      return { ok: false, error };
    }
    return { ok: true, moderator: { room, role, peerId: client.id } };
  }

  /** Le groupe a changé : le direct en cours reprend ses rôles. */
  private async followGroup(groupId: string) {
    if (!this.callService.find(groupKey(groupId))) return;
    const conversation = await this.conversationAccess.group(groupId);
    if (!conversation) return;
    // Verrouillé : plus rien ne s'y dit, l'appel en cours s'arrête pour tous.
    if (conversation.isLocked) this.coordinator.endCall(conversation.key);
    else this.coordinator.updateConversation(conversation);
  }

  /**
   * Lancer un appel (personne n'y est encore) exige d'en avoir le droit, relu
   * en base ; rejoindre un appel en cours, seulement d'être membre.
   */
  private async startError(client: CallSocket): Promise<string | null> {
    const { user, conversation } = client.data;
    if (this.coordinator.participants(conversation.key).length > 0) return null;

    const rights = await this.conversationAccess.rights(user.id, conversation);
    if (!rights) return NO_ACCESS;
    return restrictionError(rights, ['call']);
  }
}

/** Pourquoi ce modérateur ne peut pas agir sur `target` ; `null` s'il le peut. */
function targetError(
  moderator: Moderator,
  target: CallParticipant | undefined,
): string | null {
  if (!target) return ALREADY_GONE;
  if (target.peerId === moderator.peerId) {
    return 'Utilisez vos propres commandes du direct';
  }
  if (!canModerateCall(moderator.role, target.role)) {
    return managesCall(target.role) ? OUT_OF_REACH[target.role] : NOT_MODERATOR;
  }
  return null;
}

/**
 * Pourquoi ce modérateur ne peut pas rouvrir le micro de `target` : coupé
 * par plus haut que lui ; `null` s'il le peut (ou s'il n'est pas bloqué).
 */
function micLockError(
  { room, role }: Moderator,
  target: CallParticipant,
): string | null {
  const lockedBy = target.micLockedBy;
  if (!lockedBy || canOverrule(role, room.roleOf(lockedBy))) return null;
  return `${lockedBy.name} a coupé ce micro : vous ne pouvez pas le réactiver`;
}

/**
 * Pourquoi ce modérateur ne peut pas reprendre la parole à l'orateur ; `null`
 * s'il le peut (parole libre, c'est lui, ou il a la main sur l'orateur).
 */
function floorTakeoverError(
  { room, role }: Moderator,
  userId: string,
): string | null {
  const floor = room.floorState();
  if (!floor) return 'Le tour de parole n’est pas activé dans ce direct';
  const speaker = room
    .list()
    .find((participant) => participant.user.id === floor.speakerId);
  if (
    !speaker ||
    speaker.user.id === userId ||
    canModerateCall(role, speaker.role)
  ) {
    return null;
  }
  return `${speaker.user.name} a la parole : attendez la fin de son tour`;
}
