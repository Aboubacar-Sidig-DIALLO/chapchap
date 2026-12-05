import {
  Injectable,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Subject, type Subscription } from 'rxjs';
import { isReactionEmoji } from '../chat/chat.constants';
import { ChatService } from '../chat/chat.service';
import type { ChatUser, MessageActionAck } from '../chat/chat.types';
import { recipientsOf } from '../chat/message-audience';
import type { Conversation } from '../social/conversation-access.service';
import { OngoingCallsService } from '../social/ongoing-calls.service';
import { toPublicUser } from '../social/social.utils';
import { CallTransport } from './call-transport';
import {
  CallService,
  MAX_GROUP_CALL_PARTICIPANTS,
  type CallRoom,
} from './call.service';
import { isAdhocCallKey } from './invitees/call-invitees.constants';
import type { CallFloor, SpeakingFloor } from './speaking-floor';
import type {
  CallFlash,
  CallJoinAck,
  CallMedia,
  CallParticipant,
  CallSummary,
} from './call.types';

const FLOOR_OFF = 'Le tour de parole n’est pas activé dans ce direct';

/** Ce que chacun fait du tour de parole pour lui-même. */
export type OwnFloorAction = 'request' | 'cancel' | 'release';

/** Sans réponse au bout de ce délai, un appel entre amis cesse de sonner. */
const RING_TIMEOUT_MS = 30_000;

/** Une connexion qui participe (ou veut participer) à un appel. */
export interface CallPeer {
  /** Identifiant de la connexion : l'adresse de la signalisation WebRTC. */
  peerId: string;
  user: ChatUser;
}

export function parseMedia(value: unknown): CallMedia {
  const { audio, video } = (value ?? {}) as Record<string, unknown>;
  return { audio: audio === true, video: video === true };
}

/**
 * Le déroulement des appels, quel que soit l'endroit d'où l'on s'y connecte
 * (membre de la conversation, ou invité d'un appel de groupe). Le son et
 * l'image passent directement d'un navigateur à l'autre (WebRTC) ; le serveur
 * tient la liste des participants et relaie les messages de mise en relation,
 * sans jamais sortir de l'appel.
 *
 * - Entre amis : un appel à deux. Il sonne chez l'autre, qui répond ou refuse
 *   (sinon il s'arrête après {@link RING_TIMEOUT_MS}), et prend fin pour les
 *   deux dès que l'un raccroche. Dès qu'on y invite quelqu'un, il s'élargit
 *   (maillage, départs individuels) sans créer de groupe ni d'amitié.
 * - En groupe : un direct ouvert, que chaque membre rejoint ou quitte
 *   librement. Les invités n'y restent pas seuls : quand le dernier membre
 *   part, l'appel prend fin pour tous. Le propriétaire et les administrateurs
 *   peuvent y couper un micro ou en retirer quelqu'un (droits vérifiés par
 *   l'appelant, `CallGateway`).
 */
@Injectable()
export class CallCoordinator implements OnModuleInit, OnModuleDestroy {
  /** Appels entre amis qui sonnent, par conversation. */
  private readonly ringTimers = new Map<string, NodeJS.Timeout>();
  /** Appels éclair en cours : leur fin programmée, par conversation. */
  private readonly flashTimers = new Map<
    string,
    { endsAt: string; timer: NodeJS.Timeout }
  >();
  private subscription?: Subscription;
  /** Un appel vient de prendre fin (clé de sa conversation). */
  readonly ended$ = new Subject<string>();

  constructor(
    private readonly callService: CallService,
    private readonly chatService: ChatService,
    private readonly ongoingCalls: OngoingCallsService,
    private readonly transport: CallTransport,
  ) {}

  /** Refus venus de l'accueil (la sonnerie hors de la conversation). */
  onModuleInit() {
    this.subscription = this.ongoingCalls.declines$.subscribe(
      ({ conversationKey, userId }) => this.decline(conversationKey, userId),
    );
  }

  onModuleDestroy() {
    this.subscription?.unsubscribe();
    this.ringTimers.forEach((timer) => clearTimeout(timer));
    this.flashTimers.forEach(({ timer }) => clearTimeout(timer));
    this.ended$.complete();
  }

  /** Participants de l'appel en cours dans la conversation `key` (aucun s'il n'y en a pas). */
  participants(key: string): CallParticipant[] {
    return this.callService.find(key)?.list() ?? [];
  }

  /** L'appel éclair en cours dans la conversation `key` ; `null` : appel ordinaire, ou aucun. */
  flash(key: string): CallFlash | null {
    return this.callService.find(key)?.flash() ?? null;
  }

  /** Le tour de parole de l'appel en cours dans la conversation `key` ; `null` sans lui. */
  floor(key: string): CallFloor | null {
    return this.callService.find(key)?.floorState() ?? null;
  }

  /** Active ou désactive le tour de parole (droits vérifiés par l'appelant). */
  setFloorMode(room: CallRoom, enabled: boolean, by: ChatUser) {
    const changed = enabled ? room.enableFloor(by) : room.disableFloor();
    if (changed) this.broadcastParticipants(room);
  }

  /** Change le tour de parole (droits vérifiés par l'appelant) ; tous le voient aussitôt. */
  changeFloor(room: CallRoom, change: (floor: SpeakingFloor) => boolean) {
    if (room.updateFloor(change)) this.broadcastParticipants(room);
  }

  /**
   * Le propriétaire ou un administrateur retire la parole à l'orateur (qui la
   * monopolise) : elle passe au premier de la file, et l'orateur sait qui la
   * lui a retirée. Droits vérifiés par l'appelant.
   */
  revokeFloor(room: CallRoom, by: ChatUser) {
    const speaker = speakerOf(room);
    if (!speaker) return;
    this.changeFloor(room, (floor) => floor.endTurn());
    this.tellFloorRevoked(speaker, by);
  }

  /**
   * Le propriétaire ou un administrateur donne la parole à ce participant,
   * hors de la file ; son micro, s'il était bloqué, est réactivé. L'orateur
   * qui la perd le sait. Droits vérifiés par l'appelant.
   */
  giveFloor(room: CallRoom, peerId: string, by: ChatUser) {
    const target = room.get(peerId);
    if (!target) return;
    const speaker = speakerOf(room);
    if (target.micLockedBy) this.unmute(room, peerId, by);
    this.changeFloor(room, (floor) => floor.give(target.user.id));
    if (speaker && speaker.user.id !== target.user.id) {
      this.tellFloorRevoked(speaker, by);
    }
  }

  /** Prévient l'orateur qu'on lui a retiré la parole (sauf s'il l'a fait lui-même). */
  private tellFloorRevoked(speaker: CallParticipant, by: ChatUser) {
    if (speaker.user.id !== by.id) {
      this.transport.floorRevoked(speaker.peerId, { by });
    }
  }

  /**
   * Ce que chaque participant, membre ou invité, fait du tour de parole pour
   * lui-même : demander la parole, retirer sa demande, rendre la parole (elle
   * passe alors au suivant).
   */
  floorForSelf(
    key: string,
    peerId: string,
    action: OwnFloorAction,
  ): MessageActionAck {
    const room = this.callService.find(key);
    const me = room?.get(peerId);
    if (!room || !me)
      return { ok: false, error: 'Vous n’êtes pas dans ce direct' };
    const floor = room.floorState();
    if (!floor) return { ok: false, error: FLOOR_OFF };
    if (action === 'request' && me.micLockedBy) {
      return {
        ok: false,
        error: `${me.micLockedBy.name} a coupé votre micro : seul qui gère le direct peut vous donner la parole`,
      };
    }
    if (action === 'release' && floor.speakerId !== me.user.id) {
      return { ok: false, error: 'Vous n’avez pas la parole' };
    }

    const userId = me.user.id;
    this.changeFloor(room, (speaking) => {
      if (action === 'request') return speaking.request(userId);
      if (action === 'cancel') return speaking.cancel(userId);
      return speaking.endTurn();
    });
    return { ok: true };
  }

  /**
   * Entre dans l'appel ; la réponse liste les participants à qui se
   * connecter, et dit si l'on entre micro coupé (direct déjà bien rempli).
   * `flashMs` : qui lance l'appel en fait un appel éclair de cette durée
   * (sans effet pour qui rejoint un appel déjà en cours).
   */
  join(
    room: CallRoom,
    peer: CallPeer,
    media: CallMedia,
    flashMs: number | null = null,
  ): CallJoinAck {
    const error = joinError(room, peer);
    if (error) {
      this.callService.release(room.key);
      return { ok: false, error };
    }
    const { others, mutedOnArrival } = room.join(
      peer.peerId,
      peer.user,
      media,
      flashMs,
    );
    this.refresh(room);
    return { ok: true, participants: others, mutedOnArrival };
  }

  /**
   * Départ (volontaire, coupure ou retrait). À deux, l'appel prend fin pour
   * les deux ; à plusieurs, il prend fin quand il n'y reste que des invités
   * sans compte, ou plus personne.
   */
  leave(key: string, peerId: string) {
    const room = this.callService.find(key);
    if (room?.leave(peerId)) this.afterDeparture(room);
  }

  /**
   * Coupe et bloque le micro d'un participant : il est prévenu, et seuls le
   * propriétaire ou un administrateur pourront le réactiver.
   */
  mute(room: CallRoom, peerId: string, by: ChatUser) {
    if (!room.lockMic(peerId, by)) return;
    this.transport.muted(peerId, { by });
    this.broadcastParticipants(room);
  }

  /** Réactive le micro bloqué d'un participant : il est prévenu, et son micro se rouvre. */
  unmute(room: CallRoom, peerId: string, by: ChatUser) {
    if (!room.unlockMic(peerId)) return;
    this.transport.unmuted(peerId, { by });
    this.broadcastParticipants(room);
  }

  /**
   * Retire un participant de l'appel : il est prévenu, et n'y revient pas de
   * lui-même (le propriétaire ou un administrateur peut l'y rajouter).
   */
  remove(room: CallRoom, peerId: string, by: ChatUser) {
    const participant = room.get(peerId);
    if (!participant || !room.remove(peerId, by)) return;
    this.transport.removed(room.key, participant, { by });
    this.afterDeparture(room);
  }

  /**
   * Fait sonner ces membres pour le direct en cours (droits et membres déjà
   * vérifiés par l'appelant) : sur leur accueil, et par notification.
   */
  ring(room: CallRoom, userIds: string[], by: ChatUser) {
    room.markRung(userIds);
    // Faire sonner quelqu'un qu'on avait retiré, c'est le rajouter.
    const readmitted = room.readmit(userIds);
    if (readmitted.length > 0) {
      this.transport.readmitted(room.key, readmitted, { by });
      // Leur accueil le sait aussi : « Rejoindre » leur est de nouveau proposé.
      this.broadcastParticipants(room);
    }
    this.ongoingCalls.invite(room.conversation, userIds, toPublicUser(by));
  }

  /** Le groupe a changé (rôles, membres) : l'appel en cours suit, pour tous. */
  updateConversation(conversation: Conversation) {
    const room = this.callService.find(conversation.key);
    if (!room) return;
    room.updateConversation(conversation);
    this.broadcastParticipants(room);
  }

  /** Micro coupé ou rétabli, caméra allumée ou éteinte. */
  setMedia(key: string, peerId: string, media: CallMedia) {
    const room = this.callService.find(key);
    if (room?.setMedia(peerId, media)) this.broadcastParticipants(room);
  }

  /** Relaie un message WebRTC à un autre participant du même appel (jamais au-delà). */
  signal(key: string, peerId: string, payload: unknown) {
    const { peerId: targetId, data } = (payload ?? {}) as Record<
      string,
      unknown
    >;
    const room = this.callService.find(key);
    if (
      !room ||
      typeof targetId !== 'string' ||
      typeof data !== 'object' ||
      data === null ||
      !room.has(peerId) ||
      !room.has(targetId)
    ) {
      return;
    }
    this.transport.signal(targetId, { peerId, data });
  }

  /** Réaction envoyée pendant l'appel : elle s'envole chez tous les participants. */
  react(key: string, peerId: string, emoji: unknown) {
    const room = this.callService.find(key);
    if (!room?.has(peerId) || !isReactionEmoji(emoji)) return;
    const peerIds = room.list().map((item) => item.peerId);
    this.transport.reaction(peerIds, { peerId, emoji });
  }

  /** L'appelé refuse : l'appel s'arrête aussitôt chez l'appelant. */
  decline(conversationKey: string, userId: string) {
    const room = this.callService.find(conversationKey);
    if (
      !room?.isRinging() ||
      room.hasUser(userId) ||
      !room.conversation.memberIds.includes(userId)
    ) {
      return;
    }
    room.markDeclined();
    this.end(room);
  }

  /** Termine l'appel en cours dans la conversation `key`, s'il y en a un (ex. amis qui se bloquent). */
  endCall(key: string) {
    const room = this.callService.find(key);
    if (room) this.end(room);
  }

  /**
   * Après un départ : à deux (y compris encore en sonnerie : l’appelant
   * raccroche → fin immédiate pour l’appelé), l’appel prend fin ; à plusieurs,
   * dès qu’il ne reste plus de membre d’origine (hôte d’un appel adhoc, ou les
   * deux amis d’un appel élargi). Les invités ne restent jamais seuls.
   */
  private afterDeparture(room: CallRoom) {
    if (!room.isMultiparty || !room.hasMembers()) this.end(room);
    else this.refresh(room);
  }

  /** Termine l'appel pour tous ceux qui y sont encore. */
  private end(room: CallRoom) {
    const remaining = room.clear().map((participant) => participant.peerId);
    this.transport.ended(remaining);
    this.refresh(room);
  }

  /**
   * Après chaque changement : sonnerie, participants diffusés, et, si l'appel
   * vient de se vider, sa trace déposée dans la conversation.
   */
  private refresh(room: CallRoom) {
    this.updateRinging(room);
    this.updateFlashTimer(room);
    this.broadcastParticipants(room);

    const summary = room.endIfEmpty();
    this.callService.release(room.key);
    if (summary) {
      this.postSummary(room.conversation, summary);
      this.ended$.next(room.key);
    }
  }

  /** Arme le délai de sonnerie d'un appel entre amis, ou le désarme dès qu'il n'a plus lieu d'être. */
  private updateRinging(room: CallRoom) {
    const timer = this.ringTimers.get(room.key);
    if (room.isRinging() === (timer !== undefined)) return;

    if (timer) {
      clearTimeout(timer);
      this.ringTimers.delete(room.key);
      return;
    }
    const ringTimer = setTimeout(() => {
      this.ringTimers.delete(room.key);
      if (room.isRinging()) this.end(room);
    }, RING_TIMEOUT_MS);
    ringTimer.unref();
    this.ringTimers.set(room.key, ringTimer);
  }

  /**
   * Appel éclair : programme sa fin dès qu'elle est connue (entre amis, à la
   * réponse), et l'oublie quand l'appel se termine avant. Le serveur fait
   * foi : à l'heure dite, l'appel prend fin pour tous, quoi que montrent les
   * appareils.
   */
  private updateFlashTimer(room: CallRoom) {
    const endsAt = room.isEmpty() ? null : (room.flash()?.endsAt ?? null);
    const scheduled = this.flashTimers.get(room.key);
    if (scheduled?.endsAt === endsAt) return;

    if (scheduled) {
      clearTimeout(scheduled.timer);
      this.flashTimers.delete(room.key);
    }
    if (!endsAt) return;

    const timer = setTimeout(
      () => {
        this.flashTimers.delete(room.key);
        // Toujours le même appel (pas un suivant, lancé entre-temps) : il s'arrête.
        if (room.flash()?.endsAt !== endsAt) return;
        room.markRanOut();
        this.end(room);
      },
      Math.max(0, Date.parse(endsAt) - Date.now()),
    );
    timer.unref();
    this.flashTimers.set(room.key, { endsAt, timer });
  }

  /**
   * Dépose la trace de l'appel dans la conversation, au nom de celui qui l'a
   * lancé (toujours un membre). Éphémère comme tout message : un appel
   * manqué attend les absents, puis disparaît une heure après avoir été vu.
   */
  private postSummary(conversation: Conversation, summary: CallSummary) {
    // Appel à plusieurs sans fil : rien à déposer, il n’y a pas de conversation.
    if (isAdhocCallKey(conversation.key)) return;
    const author = summary.participants[0];
    const { message } = this.chatService
      .conversation(conversation.key)
      .addMessage(
        {
          id: randomUUID(),
          author,
          content: '',
          attachments: [],
          createdAt: summary.endedAt,
          call: summary,
        },
        { recipientIds: recipientsOf(conversation, author.id) },
      );
    this.transport.newMessage(conversation.key, message);
  }

  /**
   * Participants à jour pour tous ceux qui suivent l'appel, et pour l'accueil
   * des membres (appel visible sans entrer, sonnerie quand il commence).
   */
  private broadcastParticipants(room: CallRoom) {
    const participants = room.list();
    const flash = room.flash();
    this.transport.participants(room.key, participants);
    this.transport.floor(room.key, room.floorState());
    this.transport.flash(room.key, flash);
    this.ongoingCalls.update(
      room.conversation,
      participants.map((participant) => participant.user),
      room.startedAt(),
      room.removals(),
      flash,
    );
  }
}

/** L'orateur du tour de parole, s'il y en a un. */
function speakerOf(room: CallRoom): CallParticipant | undefined {
  const speakerId = room.floorState()?.speakerId;
  return room.list().find((participant) => participant.user.id === speakerId);
}

/** Pourquoi cette connexion ne peut pas entrer dans l'appel ; `null` si elle le peut. */
function joinError(room: CallRoom, peer: CallPeer): string | null {
  if (room.has(peer.peerId)) return null;
  if (room.isRemoved(peer.user.id)) {
    return 'Vous avez été retiré de ce direct : le propriétaire ou un administrateur peut vous y rajouter';
  }
  // Deux onglets dans le même appel : on s'entendrait en écho.
  if (room.hasUser(peer.user.id)) {
    return 'Vous êtes déjà dans cet appel depuis un autre onglet ou appareil';
  }
  if (room.isFull()) {
    return room.isMultiparty
      ? `L’appel est complet (${MAX_GROUP_CALL_PARTICIPANTS} personnes)`
      : 'Un appel est déjà en cours';
  }
  return null;
}
