import {
  BadRequestException,
  GoneException,
  Injectable,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Subscription } from 'rxjs';
import type { ChatUser } from '../../chat/chat.types';
import type { Conversation } from '../../social/conversation-access.service';
import { FriendsService } from '../../social/friends.service';
import { directRights } from '../../social/group-rights';
import { OngoingCallsService } from '../../social/ongoing-calls.service';
import { toPublicUser } from '../../social/social.utils';
import { CallTransport } from '../call-transport';
import { CallCoordinator } from '../call.coordinator';
import { CallService, type CallRoom } from '../call.service';
import {
  ADHOC_CALL_KEY_PREFIX,
  CALL_INVITE_TTL_MS,
  isAdhocCallKey,
  MAX_CALL_INVITEES,
} from './call-invitees.constants';
import type {
  CallInvitePreview,
  StartedAdhocCall,
} from './call-invitees.types';
import { CallInviteStore } from './call-invite-store';

/** Même réponse pour une invitation inconnue, expirée, ou un appel terminé. */
const INVITE_GONE =
  'Cette invitation n’est plus valable : elle a expiré, ou l’appel est terminé.';

/**
 * Invités d'un appel entre amis : des comptes, le temps de l'appel seulement.
 *
 * L'un des deux amis, déjà dans l'appel (décroché), invite des personnes
 * avec qui il est ami. Elles reçoivent une sonnerie et un jeton : en
 * acceptant, elles rejoignent l'appel via un espace Socket dédié — sans
 * accéder à la conversation, sans créer de groupe, sans devenir amies avec
 * l'autre interlocuteur. Quand l'appel prend fin, tout disparaît.
 *
 * On peut aussi lancer d’emblée un appel à plusieurs amis (`startAdhoc`) :
 * salle éphémère `adhoc:…`, sans fil de messages, l’hôte et les amis
 * rejoignent tous via le même espace d’invitation.
 */
@Injectable()
export class CallInviteesService implements OnModuleInit, OnModuleDestroy {
  private readonly store = new CallInviteStore();
  private subscription?: Subscription;
  private readonly pendingTimers = new Map<string, NodeJS.Timeout>();

  constructor(
    private readonly callService: CallService,
    private readonly coordinator: CallCoordinator,
    private readonly transport: CallTransport,
    private readonly friends: FriendsService,
    private readonly ongoingCalls: OngoingCallsService,
  ) {}

  onModuleInit() {
    this.subscription = this.coordinator.ended$.subscribe((key) => {
      this.clearPending(key);
      this.finishInvites(key);
    });
  }

  onModuleDestroy() {
    this.subscription?.unsubscribe();
    for (const timer of this.pendingTimers.values()) clearTimeout(timer);
    this.pendingTimers.clear();
  }

  /**
   * Lance un appel à plusieurs amis d’un coup : crée une salle éphémère,
   * fait sonner chacun, et renvoie le jeton de l’hôte pour y entrer aussitôt.
   * Aucun groupe, aucune conversation, aucune amitié créée.
   */
  async startAdhoc(
    host: ChatUser,
    friendIds: string[],
  ): Promise<StartedAdhocCall> {
    const unique = [...new Set(friendIds)].filter((id) => id !== host.id);
    if (unique.length < 2) {
      throw new BadRequestException('Choisissez au moins deux amis');
    }
    if (unique.length > MAX_CALL_INVITEES) {
      throw new BadRequestException(
        `Un appel accueille au plus ${MAX_CALL_INVITEES} personnes en plus`,
      );
    }

    const overview = await this.friends.overview(host.id);
    const reachable = new Map(
      overview.friends
        .filter((friend) => !friend.blocking)
        .map((friend) => [friend.id, friend.name] as const),
    );
    const friends = unique.flatMap((id) => {
      const name = reachable.get(id);
      return name ? [{ id, name }] : [];
    });
    if (friends.length < 2) {
      throw new BadRequestException(
        'Choisissez au moins deux personnes avec qui vous êtes ami(e)',
      );
    }

    const names = friends.map((friend) => friend.name);
    const peerName = formatPeerNames(names);
    const conversation = adhocConversation(host, peerName);
    const room = this.callService.room(conversation);
    room.addInvitees(friends.map((friend) => friend.id));
    room.markRung(friends.map((friend) => friend.id));

    const hostInvite = this.store.create({
      conversationKey: room.key,
      inviteeId: host.id,
      inviterId: host.id,
      inviterName: host.name,
      peerName,
    });

    const by = toPublicUser(host);
    const title = `Appel avec ${host.name}`;
    for (const friend of friends) {
      const invite = this.store.create({
        conversationKey: room.key,
        inviteeId: friend.id,
        inviterId: host.id,
        inviterName: host.name,
        peerName,
      });
      this.ongoingCalls.ringInvitee({
        userId: friend.id,
        token: invite.token,
        title,
        by,
      });
    }

    this.schedulePendingExpiry(room.key);
    return { token: hostInvite.token, title: `Appel avec ${peerName}` };
  }

  /**
   * Invite des amis de `inviter` dans l'appel entre amis en cours. Élargit
   * l'appel, crée un jeton par personne, et fait sonner. Renvoie ceux chez
   * qui ça sonne vraiment.
   */
  async invite(
    room: CallRoom,
    inviter: ChatUser,
    userIds: string[],
  ): Promise<{ rungIds: string[] } | { error: string }> {
    if (!room.isDirect) {
      return { error: 'Cet appel n’accueille pas ce type d’invitation' };
    }
    // Appel à deux encore en sonnerie : attendre la réponse. Adhoc / déjà
    // élargi : l’hôte peut inviter dès qu’il est dans l’appel.
    if (!room.hasUser(inviter.id) || room.isRinging()) {
      return {
        error: 'Attendez que l’appel soit décroché pour y ajouter quelqu’un',
      };
    }
    if (!room.conversation.memberIds.includes(inviter.id)) {
      return {
        error: isAdhocCallKey(room.key)
          ? 'Seul l’hôte de l’appel peut inviter'
          : 'Seul un des deux interlocuteurs peut inviter',
      };
    }

    const unique = [...new Set(userIds)].filter(
      (id) => id !== inviter.id && room.canRing(id),
    );
    if (unique.length === 0) {
      return {
        error: 'Ils sont déjà dans l’appel, ou viennent d’être appelés',
      };
    }

    const peerId = room.conversation.memberIds.find((id) => id !== inviter.id);
    const peer =
      (peerId &&
        room.list().find((participant) => participant.user.id === peerId)
          ?.user) ||
      null;
    const peerName = peer?.name ?? room.conversation.title;

    const friends: string[] = [];
    for (const userId of unique) {
      if (room.conversation.memberIds.includes(userId)) continue;
      const friendship = await this.friends.liveFriendship(inviter.id, userId);
      if (friendship) friends.push(userId);
    }
    if (friends.length === 0) {
      return {
        error: 'Invitez des personnes avec qui vous êtes ami(e)',
      };
    }

    const already = room.listInviteeIds().length;
    const slots = Math.max(0, MAX_CALL_INVITEES - already);
    if (slots === 0) {
      return {
        error: `Un appel accueille au plus ${MAX_CALL_INVITEES} personnes en plus`,
      };
    }
    const toInvite = friends.slice(0, slots);
    room.addInvitees(toInvite);
    room.markRung(toInvite);

    const by = toPublicUser(inviter);
    const title = `Appel avec ${inviter.name}`;
    const rungIds: string[] = [];
    for (const inviteeId of toInvite) {
      const invite = this.store.create({
        conversationKey: room.key,
        inviteeId,
        inviterId: inviter.id,
        inviterName: inviter.name,
        peerName,
      });
      this.ongoingCalls.ringInvitee({
        userId: inviteeId,
        token: invite.token,
        title,
        by,
      });
      rungIds.push(inviteeId);
    }
    return { rungIds };
  }

  /** Ce que voit l'invité (ou l’hôte) avant d'entrer. */
  preview(token: string, userId: string): CallInvitePreview {
    const { invite, room } = this.requireInvite(token, userId);
    const isHost = invite.inviteeId === invite.inviterId;
    return {
      inviterName: invite.inviterName,
      peerName: invite.peerName,
      participantCount: room.list().length,
      title: isHost
        ? `Appel avec ${invite.peerName}`
        : `Appel avec ${invite.inviterName}`,
      isHost,
    };
  }

  /**
   * Le jeton, s'il mène encore à un appel vivant pour `userId`.
   * Ne consomme pas le jeton : l'invité peut se reconnecter tant que l'appel dure.
   */
  authenticate(
    token: string,
    userId: string,
  ): { room: CallRoom; inviteeId: string } | null {
    const invite = this.store.find(token);
    const room = invite && this.liveCall(invite.conversationKey);
    if (!invite || !room || invite.inviteeId !== userId) return null;
    if (room.isRemoved(userId)) return null;
    const mayEnter =
      room.isInvitee(userId) ||
      room.conversation.memberIds.includes(userId);
    if (!mayEnter) return null;
    return { room, inviteeId: userId };
  }

  private requireInvite(token: string, userId: string) {
    const found = this.authenticate(token, userId);
    if (!found) throw new GoneException(INVITE_GONE);
    const invite = this.store.find(token);
    if (!invite) throw new GoneException(INVITE_GONE);
    return { invite, room: found.room };
  }

  /**
   * Appel encore joignable pour une invitation. Un adhoc peut être vide le
   * temps que l’hôte entre ; un appel classique exige encore un membre.
   */
  private liveCall(key: string): CallRoom | null {
    if (isAdhocCallKey(key)) {
      return this.callService.lookup(key);
    }
    const room = this.callService.find(key);
    return room?.hasMembers() ? room : null;
  }

  /** Si l’hôte n’entre pas à temps, la salle adhoc disparaît sans trace. */
  private schedulePendingExpiry(key: string) {
    this.clearPending(key);
    const timer = setTimeout(() => {
      this.pendingTimers.delete(key);
      const room = this.callService.lookup(key);
      if (!room || room.hasMembers()) return;
      this.finishInvites(key);
      this.callService.discard(key);
    }, CALL_INVITE_TTL_MS);
    timer.unref();
    this.pendingTimers.set(key, timer);
  }

  /**
   * Révoque les jetons, coupe les connexions d’invités et retire leurs
   * sonneries d’accueil — l’appel n’existe plus.
   */
  private finishInvites(key: string) {
    const invites = this.store.forConversation(key);
    this.store.revokeConversation(key);
    this.transport.dismissInvitees(key);
    for (const invite of invites) {
      if (invite.inviteeId === invite.inviterId) continue;
      this.ongoingCalls.endInviteeRing({
        userId: invite.inviteeId,
        token: invite.token,
      });
    }
  }

  private clearPending(key: string) {
    const timer = this.pendingTimers.get(key);
    if (!timer) return;
    clearTimeout(timer);
    this.pendingTimers.delete(key);
  }
}

/** Conversation synthétique : seule l’hôte y « appartient », le temps de l’appel. */
function adhocConversation(host: ChatUser, title: string): Conversation {
  return {
    key: `${ADHOC_CALL_KEY_PREFIX}${randomUUID()}`,
    type: 'direct',
    title,
    photoUrl: null,
    memberIds: [host.id],
    members: [],
    rightsByUser: { [host.id]: directRights(null) },
    rolesByUser: { [host.id]: 'member' },
  };
}

/** « Alice et Bob », « Alice, Bob et Carol ». */
function formatPeerNames(names: string[]): string {
  if (names.length === 0) return 'plusieurs amis';
  if (names.length === 1) return names[0]!;
  if (names.length === 2) return `${names[0]} et ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} et ${names.at(-1)}`;
}
