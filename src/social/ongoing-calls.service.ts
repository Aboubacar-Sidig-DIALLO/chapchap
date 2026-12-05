import { Injectable } from '@nestjs/common';
import { Subject } from 'rxjs';
import type { Conversation } from './conversation-access.service';
import type { OngoingCall, PublicUser } from './social.types';
import { toPublicUser } from './social.utils';

/** L'appel tel que le serveur le garde ; chacun en reçoit sa propre vue (`removedBy`). */
type StoredCall = Omit<OngoingCall, 'removedBy'> & {
  /** Retirés par le propriétaire ou un administrateur, et par qui. */
  removals: ReadonlyMap<string, PublicUser>;
};

/** Un appel commence, change de participants ou prend fin (`call: null`). */
export interface OngoingCallUpdate {
  conversation: Conversation;
  /** L'appel en cours, tel que chaque membre le voit : `call?.view(userId)`. */
  call: { view: (userId: string) => OngoingCall } | null;
  /** Celui qui vient de lancer l'appel ; `null` si l'appel existait déjà. */
  startedBy: PublicUser | null;
}

/** Le propriétaire ou un administrateur fait sonner des membres pour le direct en cours. */
export interface CallInvitation {
  conversation: Conversation;
  userIds: string[];
  by: PublicUser;
}

/**
 * Invitation à rejoindre un appel entre amis élargi : jeton dédié, sans accès
 * à la conversation privée des deux interlocuteurs.
 */
export interface CallInviteeRing {
  userId: string;
  token: string;
  title: string;
  by: PublicUser;
}

/** Refus d'un appel entre amis, demandé depuis l'accueil. */
export interface CallDecline {
  /** Conversation privée de celui qui refuse (clé calculée par le serveur). */
  conversationKey: string;
  userId: string;
}

/**
 * Appels en cours dans les conversations privées et de groupe, en mémoire :
 * de quoi les montrer sur l'accueil sans entrer dans la conversation, et faire
 * sonner les membres quand un appel commence.
 *
 * Le module d'appel le tient à jour ; l'accueil le lit et relaie ses
 * changements (`changes$`) et ses invitations (`invitations$`). Dans l'autre
 * sens, l'accueil lui transmet les refus d'appel (`declines$`), que le module
 * d'appel applique.
 *
 * Chacun voit l'appel à sa façon : qui en a été retiré le sait (`removedBy`),
 * et rien ne lui propose d'y entrer.
 */
@Injectable()
export class OngoingCallsService {
  private readonly calls = new Map<string, StoredCall>();
  readonly changes$ = new Subject<OngoingCallUpdate>();
  readonly declines$ = new Subject<CallDecline>();
  readonly invitations$ = new Subject<CallInvitation>();
  readonly inviteeRings$ = new Subject<CallInviteeRing>();
  /** Sonnerie d’invitation à un appel entre amis : l’appel vient de se terminer. */
  readonly inviteeEnded$ = new Subject<Pick<CallInviteeRing, 'userId' | 'token'>>();

  /** Fait sonner `userIds` pour le direct en cours (droits vérifiés par le module d'appel). */
  invite(conversation: Conversation, userIds: string[], by: PublicUser) {
    if (userIds.length > 0 && this.calls.has(conversation.key)) {
      this.invitations$.next({ conversation, userIds, by });
    }
  }

  /** Fait sonner un ami pour rejoindre un appel entre amis élargi (jeton dédié). */
  ringInvitee(ring: CallInviteeRing) {
    this.inviteeRings$.next(ring);
  }

  /**
   * L’appel lié à ce jeton est terminé : retire la sonnerie chez l’invité
   * (bandeau d’accueil), même s’il n’avait pas encore décroché.
   */
  endInviteeRing(ended: Pick<CallInviteeRing, 'userId' | 'token'>) {
    this.inviteeEnded$.next(ended);
  }

  /** `userId` refuse l'appel en cours dans sa conversation `conversationKey`. */
  decline(conversationKey: string, userId: string) {
    if (this.calls.has(conversationKey)) {
      this.declines$.next({ conversationKey, userId });
    }
  }

  /** L'appel en cours dans la conversation `key`, tel que `userId` le voit ; `null` sans appel. */
  viewFor(key: string, userId: string): OngoingCall | null {
    const call = this.calls.get(key);
    return call ? toView(call, userId) : null;
  }

  /**
   * Enregistre les participants actuels de l'appel d'une conversation (liste
   * vide : l'appel est terminé), et ceux qui en ont été retirés. Ne signale
   * que les vrais changements : un micro coupé ou un deuxième onglet de la
   * même personne ne changent rien ici.
   */
  update(
    conversation: Conversation,
    participants: { id: string; name: string }[],
    startedAt: string | null,
    removedBy: ReadonlyMap<string, { id: string; name: string }> = new Map(),
    flash: OngoingCall['flash'] = null,
  ) {
    const previous = this.calls.get(conversation.key);
    const users = uniqueById(participants).map(toPublicUser);

    if (users.length === 0 || !startedAt) {
      if (!previous) return;
      this.calls.delete(conversation.key);
      this.changes$.next({ conversation, call: null, startedBy: null });
      return;
    }

    const removals = new Map(
      [...removedBy].map(([userId, by]) => [userId, toPublicUser(by)]),
    );
    if (
      previous &&
      sameUsers(previous.participants, users) &&
      sameKeys(previous.removals, removals) &&
      previous.flash?.endsAt === flash?.endsAt
    ) {
      return;
    }

    const call: StoredCall = {
      startedAt,
      participants: users,
      removals,
      flash,
    };
    this.calls.set(conversation.key, call);
    this.changes$.next({
      conversation,
      call: { view: (userId) => toView(call, userId) },
      startedBy: previous ? null : users[0],
    });
  }
}

function toView(
  { startedAt, participants, removals, flash }: StoredCall,
  userId: string,
): OngoingCall {
  return {
    startedAt,
    participants,
    removedBy: removals.get(userId) ?? null,
    flash,
  };
}

function uniqueById<T extends { id: string }>(items: T[]): T[] {
  return [...new Map(items.map((item) => [item.id, item])).values()];
}

function sameUsers(a: PublicUser[], b: PublicUser[]) {
  return (
    a.length === b.length && a.every((user, index) => user.id === b[index].id)
  );
}

function sameKeys(
  a: ReadonlyMap<string, unknown>,
  b: ReadonlyMap<string, unknown>,
) {
  return a.size === b.size && [...a.keys()].every((key) => b.has(key));
}
