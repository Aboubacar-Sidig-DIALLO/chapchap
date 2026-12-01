import { Injectable } from '@nestjs/common';
import type { ChatUser } from '../chat/chat.types';
import type { Conversation } from '../social/conversation-access.service';
import type { CallRole } from '../social/group-rights';
import type { CallMedia, CallParticipant, CallSummary } from './call.types';

/** Au-delà, la connexion en maillage (chacun envoie à chacun) sature les réseaux mobiles. */
export const MAX_GROUP_CALL_PARTICIPANTS = 8;

/** Un membre qu'on vient de faire sonner ne resonne pas avant ce délai : pas de harcèlement. */
export const RING_AGAIN_AFTER_MS = 30_000;

/** Un participant tel que la salle le garde : son rôle se déduit du groupe, à jour. */
type StoredParticipant = Omit<CallParticipant, 'role' | 'micLockedBy'>;

/** Ce que l'on retient d'un appel en cours, pour sa trace. */
interface CallHistory {
  startedAt: string;
  /** Entre amis : quand l'appelé a répondu. */
  answeredAt: string | null;
  /** Par identifiant d'utilisateur, dans l'ordre d'arrivée. */
  users: Map<string, ChatUser>;
  hadVideo: boolean;
  declined: boolean;
}

/**
 * L'appel d'une conversation : qui y est, avec quel média, et son histoire.
 *
 * Entre amis, c'est un appel à deux : l'un appelle, l'autre répond ou refuse,
 * et il prend fin dès que l'un des deux raccroche. En groupe, c'est un direct
 * ouvert : chacun entre et sort quand il veut, le dernier à partir le clôt.
 * Le propriétaire et les administrateurs peuvent en retirer quelqu'un : il
 * n'y revient pas de lui-même tant qu'il dure, mais eux peuvent l'y rajouter.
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

  /** Au moins un membre de la conversation est là : sans eux, les invités ne restent pas. */
  hasMembers(): boolean {
    return this.list().some((participant) => !participant.user.isGuest);
  }

  guestCount(): number {
    return this.list().filter((participant) => participant.user.isGuest).length;
  }

  hasUser(userId: string): boolean {
    return this.list().some((participant) => participant.user.id === userId);
  }

  isFull(): boolean {
    const capacity = this.isDirect ? 2 : MAX_GROUP_CALL_PARTICIPANTS;
    return this.participants.size >= capacity;
  }

  isEmpty(): boolean {
    return this.participants.size === 0;
  }

  /** Entre amis : l'appelant attend encore la réponse de l'autre. */
  isRinging(): boolean {
    return (
      this.isDirect && this.participants.size === 1 && !this.history?.answeredAt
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

  /** Ajoute le participant ; retourne ceux qui étaient déjà là (à qui il se connecte). */
  join(peerId: string, user: ChatUser, media: CallMedia): CallParticipant[] {
    const others = this.list().filter((item) => item.peerId !== peerId);
    const now = new Date().toISOString();

    this.history ??= {
      startedAt: now,
      answeredAt: null,
      users: new Map(),
      hadVideo: false,
      declined: false,
    };
    if (!this.history.users.has(user.id)) this.history.users.set(user.id, user);
    if (media.video) this.history.hadVideo = true;
    if (this.isDirect && others.length > 0) this.history.answeredAt ??= now;

    this.participants.set(peerId, {
      peerId,
      user,
      ...media,
      // Micro bloqué : il entre micro coupé.
      audio: media.audio && !this.micLocks.has(user.id),
      joinedAt: this.participants.get(peerId)?.joinedAt ?? now,
    });
    return others;
  }

  /** `true` si le participant était dans l'appel. */
  leave(peerId: string): boolean {
    return this.participants.delete(peerId);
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

  /** `true` si quelque chose a changé. Un micro bloqué reste coupé, quoi qu'il demande. */
  setMedia(peerId: string, requested: CallMedia): boolean {
    const participant = this.participants.get(peerId);
    const media =
      participant && this.micLocks.has(participant.user.id)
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

  private withRole(participant: StoredParticipant): CallParticipant {
    return {
      ...participant,
      role: this.roleOf(participant.user),
      micLockedBy: this.micLocks.get(participant.user.id) ?? null,
    };
  }

  private roleOf(user: ChatUser): CallRole {
    if (user.isGuest) return 'guest';
    return this.current.rolesByUser[user.id] ?? 'member';
  }

  /**
   * Si plus personne n'est dans l'appel, le clôt et renvoie sa trace (une
   * seule fois) ; sinon `null`.
   */
  endIfEmpty(): CallSummary | null {
    if (!this.isEmpty() || !this.history) return null;

    const { startedAt, answeredAt, users, hadVideo, declined } = this.history;
    this.history = null;
    // Un nouvel appel repart de zéro : chacun peut y entrer.
    this.removedBy.clear();
    this.micLocks.clear();
    this.rungAt.clear();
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

  /** Oublie un appel terminé, pour ne rien garder inutilement en mémoire. */
  release(key: string) {
    if (this.rooms.get(key)?.isEmpty()) this.rooms.delete(key);
  }
}
