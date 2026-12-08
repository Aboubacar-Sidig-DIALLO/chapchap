import { Injectable } from '@nestjs/common';
import type { ChatUser } from '../chat/chat.types';
import type { Conversation } from '../social/conversation-access.service';
import { type CallRole, callAuthority } from '../social/group-rights';
import type {
  CallFlash,
  CallMedia,
  CallParticipant,
  CallSummary,
} from './call.types';
import { type CallFloor, SpeakingFloor } from './speaking-floor';

/** Au-delà, la connexion en maillage (chacun envoie à chacun) sature les réseaux mobiles. */
export const MAX_GROUP_CALL_PARTICIPANTS = 8;

/** Un membre qu'on vient de faire sonner ne resonne pas avant ce délai : pas de harcèlement. */
export const RING_AGAIN_AFTER_MS = 30_000;

/**
 * À partir de ce nombre de personnes déjà dans un direct de groupe, qui
 * arrive entre micro coupé : son arrivée n'interrompt personne, et il ouvre
 * son micro quand il veut parler (pas de brouhaha).
 */
export const MUTED_ARRIVAL_FROM = 3;

/** Un participant tel que la salle le garde : son rôle se déduit du groupe, à jour. */
type StoredParticipant = Omit<CallParticipant, 'role' | 'micLockedBy'>;

/**
 * Combien de personnes, hors `userId`, comptent ces connexions : une même
 * personne peut être là depuis son téléphone et son ordinateur. Même compte
 * que le bandeau qui annonce l'arrivée micro coupé, côté client.
 */
function peopleAmong(participants: StoredParticipant[], userId: string) {
  const ids = new Set(participants.map((item) => item.user.id));
  ids.delete(userId);
  return ids.size;
}

/** Une entrée dans le direct : à qui se connecter, et avec quel micro. */
export interface CallArrival {
  /** Ceux qui étaient déjà là. */
  others: CallParticipant[];
  /**
   * Il entre micro coupé parce que le direct compte déjà du monde
   * ({@link MUTED_ARRIVAL_FROM}) : il reste libre de l'ouvrir.
   */
  mutedOnArrival: boolean;
}

/** Ce que l'on retient d'un appel en cours, pour sa trace. */
interface CallHistory {
  startedAt: string;
  /** En groupe : qui a lancé l'appel (son hôte, s'il n'est que membre). */
  hostId: string | null;
  /** Entre amis : quand l'appelé a répondu. */
  answeredAt: string | null;
  /** Par identifiant d'utilisateur, dans l'ordre d'arrivée. */
  users: Map<string, ChatUser>;
  hadVideo: boolean;
  declined: boolean;
  /** Appel éclair : sa durée, choisie par celui qui l'a lancé ; `null` sinon. */
  flashMs: number | null;
  /** Le minuteur de l'appel éclair est arrivé au bout. */
  ranOut: boolean;
}

/**
 * L'appel d'une conversation : qui y est, avec quel média, et son histoire.
 *
 * Entre amis, c'est d'abord un appel à deux : l'un appelle, l'autre répond ou
 * refuse, et il prend fin dès que l'un des deux raccroche. Dès qu'on y invite
 * quelqu'un d'autre (ami ou non), il s'élargit : maillage ouvert, sans créer
 * de groupe ni d'amitié — les invités n'y restent que le temps de l'appel.
 * En groupe, c'est un direct ouvert : chacun entre et sort quand il veut, le
 * dernier à partir le clôt. Le propriétaire et les administrateurs peuvent en
 * retirer quelqu'un : il n'y revient pas de lui-même tant qu'il dure, mais eux
 * peuvent l'y rajouter. Ils peuvent aussi y organiser la parole : une seule
 * personne parle à la fois. Le simple membre qui a lancé l'appel en est
 * l'hôte : en leur absence, il le gère à leur place (parole, micros, retraits).
 */
export class CallRoom {
  private readonly participants = new Map<string, StoredParticipant>();
  private history: CallHistory | null = null;
  /**
   * Retirés par un propriétaire ou administrateur : pas de retour de leur
   * propre chef, jusqu'à la fin de l'appel ou à ce que l'un d'eux les rajoute.
   */
  private readonly removedBy = new Map<string, ChatUser>();
  /**
   * Micros coupés par un propriétaire ou administrateur, par utilisateur (et
   * qui l'a fait) : ils le restent, même en revenant ou d'un autre onglet,
   * jusqu'à ce que l'un d'eux les réactive.
   */
  private readonly micLocks = new Map<string, ChatUser>();
  /** Quand chaque membre a été invité à sonner pour la dernière fois (ms). */
  private readonly rungAt = new Map<string, number>();
  /** Tour de parole, s'il est activé : seul l'orateur peut ouvrir son micro. */
  private floor: SpeakingFloor | null = null;
  /**
   * Invités d'un appel entre amis : autorisés à y entrer sans être dans la
   * conversation (pas d'amitié créée, pas de groupe). Une fois non vide, l'appel
   * s'élargit (`isMultiparty`).
   */
  private readonly inviteeIds = new Set<string>();
  /** Appel entre amis élargi à plus de deux (après une invitation). */
  private expanded = false;

  constructor(private current: Conversation) {}

  /** La conversation, telle qu'au dernier changement du groupe (membres, rôles). */
  get conversation(): Conversation {
    return this.current;
  }

  /** Le groupe a changé : les rôles affichés et vérifiés suivent. */
  updateConversation(conversation: Conversation) {
    if (conversation.key === this.key) this.current = conversation;
  }

  get key(): string {
    return this.conversation.key;
  }

  /** Appel entre deux amis (sinon, direct de groupe). */
  get isDirect(): boolean {
    return this.conversation.type === 'direct';
  }

  /**
   * Appel à plusieurs : groupe, ou appel entre amis élargi après invitation.
   * Capacité, départs et micro à l'arrivée suivent alors les règles du direct.
   */
  get isMultiparty(): boolean {
    return !this.isDirect || this.expanded;
  }

  list(): CallParticipant[] {
    return [...this.participants.values()].map((participant) =>
      this.withRole(participant),
    );
  }

  has(peerId: string): boolean {
    return this.participants.has(peerId);
  }

  get(peerId: string): CallParticipant | undefined {
    const participant = this.participants.get(peerId);
    return participant && this.withRole(participant);
  }

  /**
   * Au moins un participant « de fond » est là : membre de la conversation,
   * ou (en groupe) un compte non invité sans compte. Sans eux, les invités
   * d'un appel entre amis / sans compte ne restent pas seuls.
   */
  hasMembers(): boolean {
    if (this.isDirect) {
      return this.list().some((participant) =>
        this.conversation.memberIds.includes(participant.user.id),
      );
    }
    return this.list().some((participant) => !participant.user.isGuest);
  }

  guestCount(): number {
    return this.list().filter((participant) => participant.user.isGuest).length;
  }

  hasUser(userId: string): boolean {
    return this.list().some((participant) => participant.user.id === userId);
  }

  /** Invité à cet appel entre amis (sans être membre de la conversation). */
  isInvitee(userId: string): boolean {
    return this.inviteeIds.has(userId);
  }

  /** Peut rejoindre cet appel : membre de la conversation, ou invité. */
  mayJoin(userId: string): boolean {
    return (
      this.conversation.memberIds.includes(userId) || this.isInvitee(userId)
    );
  }

  /**
   * Élargit un appel entre amis et y autorise ces personnes : elles n'entrent
   * qu'en acceptant ; aucune amitié ni groupe n'est créé. Renvoie celles
   * nouvellement ajoutées (déjà présentes ou membres : ignorées).
   */
  addInvitees(userIds: string[]): string[] {
    if (!this.isDirect) return [];
    const added: string[] = [];
    for (const userId of userIds) {
      if (
        this.conversation.memberIds.includes(userId) ||
        this.inviteeIds.has(userId)
      ) {
        continue;
      }
      this.inviteeIds.add(userId);
      added.push(userId);
    }
    if (added.length > 0 || this.inviteeIds.size > 0) this.expanded = true;
    return added;
  }

  /** Personnes invitées à cet appel entre amis (hors conversation). */
  listInviteeIds(): string[] {
    return [...this.inviteeIds];
  }

  isFull(): boolean {
    const capacity = this.isMultiparty ? MAX_GROUP_CALL_PARTICIPANTS : 2;
    return this.participants.size >= capacity;
  }

  isEmpty(): boolean {
    return this.participants.size === 0;
  }

  /** Entre amis (pas encore élargi) : l'appelant attend encore la réponse. */
  isRinging(): boolean {
    return (
      this.isDirect &&
      !this.isMultiparty &&
      this.participants.size === 1 &&
      !this.history?.answeredAt
    );
  }

  /**
   * Date ISO 8601 du début de l'appel en cours (entre amis, de la réponse une
   * fois décroché) ; `null` s'il n'y en a pas.
   */
  startedAt(): string | null {
    if (!this.history) return null;
    return this.history.answeredAt ?? this.history.startedAt;
  }

  /**
   * Appel éclair : sa durée, et l'heure de fin une fois l'appel commencé
   * (entre amis, à la réponse) ; `null` pour un appel ordinaire.
   */
  flash(): CallFlash | null {
    const durationMs = this.history?.flashMs;
    if (!durationMs) return null;
    const startedAt = this.isRinging() ? null : this.startedAt();
    return {
      durationMs,
      endsAt: startedAt
        ? new Date(Date.parse(startedAt) + durationMs).toISOString()
        : null,
    };
  }

  /** Le minuteur de l'appel éclair est arrivé au bout (noté dans la trace). */
  markRanOut() {
    if (this.history) this.history.ranOut = true;
  }

  /**
   * Ajoute le participant ; dit à qui il se connecte, et s'il entre micro
   * coupé. `flashMs` ne compte que pour celui qui lance l'appel : c'est lui
   * qui en choisit la durée.
   */
  join(
    peerId: string,
    user: ChatUser,
    media: CallMedia,
    flashMs: number | null = null,
  ): CallArrival {
    const others = this.list().filter((item) => item.peerId !== peerId);
    const now = new Date().toISOString();
    // Micro bloqué, ou pas son tour de parole : coupé de toute façon (et dit autrement).
    const mayTalk = this.mayTalk(user.id);
    const mutedOnArrival =
      media.audio &&
      mayTalk &&
      !this.participants.has(peerId) &&
      this.arrivesMuted(peopleAmong(others, user.id));

    this.history ??= {
      startedAt: now,
      hostId: this.isDirect || user.isGuest ? null : user.id,
      answeredAt: null,
      users: new Map(),
      hadVideo: false,
      declined: false,
      flashMs,
      ranOut: false,
    };
    if (!this.history.users.has(user.id)) this.history.users.set(user.id, user);
    if (media.video) this.history.hadVideo = true;
    if (this.isDirect && others.length > 0) this.history.answeredAt ??= now;

    this.participants.set(peerId, {
      peerId,
      user,
      ...media,
      audio: media.audio && mayTalk && !mutedOnArrival,
      joinedAt: this.participants.get(peerId)?.joinedAt ?? now,
    });
    return { others, mutedOnArrival };
  }

  /**
   * Entre-t-on micro coupé, avec `present` personnes déjà là ? En appel à
   * plusieurs, à partir de {@link MUTED_ARRIVAL_FROM} ; jamais à deux.
   */
  private arrivesMuted(present: number): boolean {
    return this.isMultiparty && present >= MUTED_ARRIVAL_FROM;
  }

  /** `true` si le participant était dans l'appel. S'il avait la parole, elle passe au suivant. */
  leave(peerId: string): boolean {
    const participant = this.participants.get(peerId);
    if (!participant) return false;
    this.floor?.forget(participant.user.id);
    return this.participants.delete(peerId);
  }

  /** Le tour de parole, tel que tous le voient ; `null` : chacun parle librement. */
  floorState(): CallFloor | null {
    return this.floor?.toState() ?? null;
  }

  /**
   * Active le tour de parole (`by` : qui) : tous les micros se coupent, et
   * la parole est libre jusqu'à la première demande. Jamais à deux.
   */
  enableFloor(by: ChatUser): boolean {
    if (!this.isMultiparty || this.floor) return false;
    this.floor = new SpeakingFloor(by);
    this.silenceWhoMayNotTalk();
    return true;
  }

  /** Désactive le tour de parole : chacun gère de nouveau son micro (qui reste coupé). */
  disableFloor(): boolean {
    if (!this.floor) return false;
    this.floor = null;
    return true;
  }

  /**
   * Applique un changement au tour de parole (demande, fin de tour…), puis
   * coupe le micro de qui n'a plus la parole. `false` : il n'est pas activé,
   * ou rien n'a changé.
   */
  updateFloor(change: (floor: SpeakingFloor) => boolean): boolean {
    if (!this.floor || !change(this.floor)) return false;
    this.silenceWhoMayNotTalk();
    return true;
  }

  /** Retire le participant (`by` : qui l'a fait), et l'empêche de revenir de lui-même. */
  remove(peerId: string, by: ChatUser): boolean {
    const participant = this.participants.get(peerId);
    if (!participant) return false;
    this.removedBy.set(participant.user.id, by);
    return this.leave(peerId);
  }

  /**
   * Coupe et bloque le micro du participant (`by` : qui l'a fait).
   * `true` si quelque chose a changé.
   */
  lockMic(peerId: string, by: ChatUser): boolean {
    const participant = this.participants.get(peerId);
    if (!participant || this.micLocks.has(participant.user.id)) return false;
    this.micLocks.set(participant.user.id, by);
    this.participants.set(peerId, { ...participant, audio: false });
    return true;
  }

  /** Débloque le micro du participant ; `true` s'il était bloqué. */
  unlockMic(peerId: string): boolean {
    const participant = this.participants.get(peerId);
    return participant ? this.micLocks.delete(participant.user.id) : false;
  }

  /**
   * Peut-on faire sonner `userId` pour cet appel ? Pas s'il y est déjà, ni
   * s'il vient de sonner. Retiré, il peut l'être : c'est ainsi qu'on le rajoute.
   */
  canRing(userId: string, now = Date.now()): boolean {
    const rungAt = this.rungAt.get(userId);
    return (
      !this.hasUser(userId) &&
      (rungAt === undefined || now - rungAt >= RING_AGAIN_AFTER_MS)
    );
  }

  /**
   * Le propriétaire ou un administrateur rajoute ces personnes : leur retrait
   * est levé. Renvoie celles qui étaient retirées.
   */
  readmit(userIds: string[]): string[] {
    return userIds.filter((userId) => this.removedBy.delete(userId));
  }

  markRung(userIds: string[], now = Date.now()) {
    for (const userId of userIds) this.rungAt.set(userId, now);
  }

  /** A-t-il été retiré de cet appel ? */
  isRemoved(userId: string): boolean {
    return this.removedBy.has(userId);
  }

  /** Qui a retiré `userId` de cet appel, s'il l'a été. */
  removerOf(userId: string): ChatUser | null {
    return this.removedBy.get(userId) ?? null;
  }

  /** Les personnes retirées de cet appel, et qui l'a fait. */
  removals(): ReadonlyMap<string, ChatUser> {
    return this.removedBy;
  }

  /** Fin de l'appel pour tous : retire chacun et retourne ceux qui y étaient encore. */
  clear(): CallParticipant[] {
    const remaining = this.list();
    this.participants.clear();
    return remaining;
  }

  /** L'appelé a refusé (noté dans la trace). */
  markDeclined() {
    if (this.history) this.history.declined = true;
  }

  /**
   * `true` si quelque chose a changé. Micro bloqué, ou pas son tour de
   * parole : il reste coupé, quoi qu'il demande.
   */
  setMedia(peerId: string, requested: CallMedia): boolean {
    const participant = this.participants.get(peerId);
    const media =
      participant && !this.mayTalk(participant.user.id)
        ? { ...requested, audio: false }
        : requested;
    if (
      !participant ||
      (participant.audio === media.audio && participant.video === media.video)
    ) {
      return false;
    }
    this.participants.set(peerId, { ...participant, ...media });
    if (media.video && this.history) this.history.hadVideo = true;
    return true;
  }

  /** Peut-il ouvrir son micro ? Pas bloqué, et, au tour de parole, c'est le sien. */
  private mayTalk(userId: string): boolean {
    if (this.micLocks.has(userId)) return false;
    return !this.floor || this.floor.speakerId === userId;
  }

  /** Coupe le micro de qui ne peut plus parler (la parole a changé de mains). */
  private silenceWhoMayNotTalk() {
    for (const [peerId, participant] of this.participants) {
      if (participant.audio && !this.mayTalk(participant.user.id)) {
        this.participants.set(peerId, { ...participant, audio: false });
      }
    }
  }

  private withRole(participant: StoredParticipant): CallParticipant {
    return {
      ...participant,
      role: this.roleOf(participant.user),
      micLockedBy: this.micLocks.get(participant.user.id) ?? null,
    };
  }

  /** Sa place dans l'appel : son rôle dans le groupe, hôte, ou invité. */
  roleOf(user: ChatUser): CallRole {
    if (user.isGuest) return 'guest';
    const role = this.current.rolesByUser[user.id] ?? 'member';
    return role === 'member' && user.id === this.history?.hostId
      ? 'host'
      : role;
  }

  /**
   * Le rôle qui lui donne la main sur l'appel, selon qui y est : l'hôte la
   * perd tant que le propriétaire ou un administrateur est présent.
   */
  authorityOf(user: ChatUser): CallRole {
    const present = this.list().map((participant) => participant.role);
    return callAuthority(this.roleOf(user), present);
  }

  /**
   * Si plus personne n'est dans l'appel, le clôt et renvoie sa trace (une
   * seule fois) ; sinon `null`.
   */
  endIfEmpty(): CallSummary | null {
    if (!this.isEmpty() || !this.history) return null;

    const {
      startedAt,
      answeredAt,
      users,
      hadVideo,
      declined,
      flashMs,
      ranOut,
    } = this.history;
    this.history = null;
    // Un nouvel appel repart de zéro : chacun peut y entrer.
    this.removedBy.clear();
    this.micLocks.clear();
    this.rungAt.clear();
    this.floor = null;
    const endedAt = new Date().toISOString();
    // Entre amis, seule compte la conversation : la sonnerie n'en fait pas partie.
    const from = this.isDirect ? answeredAt : startedAt;
    return {
      startedAt,
      endedAt,
      durationMs: from ? Date.parse(endedAt) - Date.parse(from) : 0,
      participants: [...users.values()],
      hadVideo,
      declined,
      flash: flashMs ? { durationMs: flashMs, ranOut } : null,
    };
  }
}

/**
 * Les appels en cours, un par conversation (ami ou groupe), en mémoire.
 * Le son et l'image ne passent jamais par le serveur (WebRTC).
 */
@Injectable()
export class CallService {
  private readonly rooms = new Map<string, CallRoom>();

  /** L'appel de la conversation (vide s'il n'y en a pas). */
  room(conversation: Conversation): CallRoom {
    let room = this.rooms.get(conversation.key);
    if (!room) {
      room = new CallRoom(conversation);
      this.rooms.set(conversation.key, room);
    }
    return room;
  }

  /** L'appel en cours dans la conversation `key`, s'il y en a un. */
  find(key: string): CallRoom | null {
    const room = this.rooms.get(key);
    return room && !room.isEmpty() ? room : null;
  }

  /**
   * La salle même encore vide : invitations adhoc en attente que l’hôte
   * rejoigne, avant la première entrée.
   */
  lookup(key: string): CallRoom | null {
    return this.rooms.get(key) ?? null;
  }

  /** Oublie un appel terminé, pour ne rien garder inutilement en mémoire. */
  release(key: string) {
    if (this.rooms.get(key)?.isEmpty()) this.rooms.delete(key);
  }

  /** Efface une salle (ex. appel adhoc jamais rejoint, délai écoulé). */
  discard(key: string) {
    this.rooms.delete(key);
  }
}
