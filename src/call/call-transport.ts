import { Injectable } from '@nestjs/common';
import type { Namespace, Server } from 'socket.io';
import type { ChatMessage, SocketData } from '../chat/chat.types';
import type { CallFloor } from './speaking-floor';
import type {
  CallFlash,
  CallModeration,
  CallParticipant,
  CallReaction,
  CallServerEvents,
  CallSignal,
  GuestServerEvents,
} from './call.types';

type MembersServer = Server<
  Record<string, never>,
  CallServerEvents & { 'message:new': (message: ChatMessage) => void },
  Record<string, never>,
  SocketData
>;
type GuestsNamespace = Namespace<Record<string, never>, GuestServerEvents>;

/**
 * Acheminement des événements d'appel vers ses participants, où qu'ils soient
 * connectés : les membres sur l'espace principal (celui du chat), les invités
 * sans compte sur `/call-guests`, les invités d'un appel entre amis sur
 * `/call-invitees`. Un participant est désigné par l'identifiant de sa
 * connexion (`peerId`) ; un envoi vers une connexion d'un autre espace est
 * simplement sans effet.
 */
@Injectable()
export class CallTransport {
  private members?: MembersServer;
  private guests?: GuestsNamespace;
  private invitees?: GuestsNamespace;

  attachMembers(server: MembersServer) {
    this.members = server;
  }

  attachGuests(namespace: GuestsNamespace) {
    this.guests = namespace;
  }

  attachInvitees(namespace: GuestsNamespace) {
    this.invitees = namespace;
  }

  /** Participants à jour, pour tous ceux qui suivent l'appel de la conversation `key`. */
  participants(key: string, participants: CallParticipant[]) {
    this.members?.to(key).emit('call:participants', participants);
    this.guests?.to(key).emit('call:participants', participants);
    this.invitees?.to(key).emit('call:participants', participants);
  }

  /** Le tour de parole à jour, pour tous ceux qui suivent l'appel `key`. */
  floor(key: string, floor: CallFloor | null) {
    this.members?.to(key).emit('call:floor', floor);
    this.guests?.to(key).emit('call:floor', floor);
    this.invitees?.to(key).emit('call:floor', floor);
  }

  /** L'appel éclair à jour (heure de fin), pour tous ceux qui suivent l'appel `key`. */
  flash(key: string, flash: CallFlash | null) {
    this.members?.to(key).emit('call:flash', flash);
    this.guests?.to(key).emit('call:flash', flash);
    this.invitees?.to(key).emit('call:flash', flash);
  }

  /** Le propriétaire ou un administrateur a retiré la parole à ce participant. */
  floorRevoked(peerId: string, moderation: CallModeration) {
    this.members?.to(peerId).emit('call:floor-revoked', moderation);
    this.guests?.to(peerId).emit('call:floor-revoked', moderation);
    this.invitees?.to(peerId).emit('call:floor-revoked', moderation);
  }

  signal(peerId: string, signal: CallSignal) {
    this.members?.to(peerId).emit('call:signal', signal);
    this.guests?.to(peerId).emit('call:signal', signal);
    this.invitees?.to(peerId).emit('call:signal', signal);
  }

  reaction(peerIds: string[], reaction: CallReaction) {
    if (peerIds.length === 0) return;
    this.members?.to(peerIds).emit('call:reaction', reaction);
    this.guests?.to(peerIds).emit('call:reaction', reaction);
    this.invitees?.to(peerIds).emit('call:reaction', reaction);
  }

  /** L'appel est fini pour eux. */
  ended(peerIds: string[]) {
    if (peerIds.length === 0) return;
    this.members?.to(peerIds).emit('call:ended');
    this.guests?.to(peerIds).emit('call:ended');
    this.invitees?.to(peerIds).emit('call:ended');
  }

  /** Message déposé dans la conversation (trace de l'appel) : pour ses membres seulement. */
  newMessage(key: string, message: ChatMessage) {
    this.members?.to(key).emit('message:new', message);
  }

  /** Ferme les connexions des invités sans compte de l'appel `key` (appel terminé). */
  dismissGuests(key: string) {
    this.guests?.in(key).disconnectSockets(true);
  }

  /**
   * Prévient puis ferme les connexions des invités d'un appel entre amis
   * (appel terminé) : y compris ceux connectés mais pas encore entrés.
   */
  dismissInvitees(key: string) {
    this.invitees?.to(key).emit('call:ended');
    this.invitees?.in(key).disconnectSockets(true);
  }

  /** Un propriétaire ou administrateur a coupé (et bloqué) le micro de ce participant. */
  muted(peerId: string, moderation: CallModeration) {
    this.members?.to(peerId).emit('call:muted', moderation);
    this.guests?.to(peerId).emit('call:muted', moderation);
    this.invitees?.to(peerId).emit('call:muted', moderation);
  }

  /** Un propriétaire ou administrateur a réactivé le micro de ce participant. */
  unmuted(peerId: string, moderation: CallModeration) {
    this.members?.to(peerId).emit('call:unmuted', moderation);
    this.guests?.to(peerId).emit('call:unmuted', moderation);
    this.invitees?.to(peerId).emit('call:unmuted', moderation);
  }

  /**
   * Ce participant est retiré de l'appel `key` : il en est prévenu. Un invité
   * (sans compte, ou d'un appel entre amis) perd sa connexion. Un membre la
   * garde (c'est aussi celle du chat), et tous ses onglets ouverts sur la
   * conversation l'apprennent : aucun ne lui propose plus de rejoindre.
   */
  removed(
    key: string,
    participant: CallParticipant,
    moderation: CallModeration,
  ) {
    if (participant.user.isGuest) {
      const guest = this.guests?.sockets.get(participant.peerId);
      guest?.emit('call:removed', moderation);
      guest?.disconnect(true);
      return;
    }
    const invitee = this.invitees?.sockets.get(participant.peerId);
    if (invitee) {
      invitee.emit('call:removed', moderation);
      invitee.disconnect(true);
      return;
    }
    void this.toUser(key, participant.user.id, (socket) =>
      socket.emit('call:removed', moderation),
    );
  }

  /** Ces personnes, retirées, sont rajoutées : leurs onglets peuvent de nouveau rejoindre. */
  readmitted(key: string, userIds: string[], moderation: CallModeration) {
    for (const userId of userIds) {
      void this.toUser(key, userId, (socket) =>
        socket.emit('call:readmitted', moderation),
      );
    }
  }

  /** Chaque connexion de `userId` ouverte sur la conversation `key`. */
  private async toUser(
    key: string,
    userId: string,
    send: (socket: { emit: MembersServer['emit'] }) => void,
  ) {
    const sockets = (await this.members?.in(key).fetchSockets()) ?? [];
    for (const socket of sockets) {
      if (socket.data.user?.id === userId) send(socket);
    }
  }
}
