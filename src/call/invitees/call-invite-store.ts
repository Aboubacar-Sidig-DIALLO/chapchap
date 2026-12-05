import { randomBytes } from 'node:crypto';
import {
  CALL_INVITE_TTL_MS,
  CALL_INVITE_TOKEN_BYTES,
} from './call-invitees.constants';

/** Invitation à rejoindre un appel entre amis, le temps qu'il dure. */
export interface CallInviteRecord {
  token: string;
  conversationKey: string;
  inviteeId: string;
  inviterId: string;
  inviterName: string;
  /** L'autre personne de l'appel d'origine (nom affiché). */
  peerName: string;
  /** Horodatage (ms) au-delà duquel l'invitation ne marche plus. */
  expiresAt: number;
}

function randomToken() {
  return randomBytes(CALL_INVITE_TOKEN_BYTES).toString('base64url');
}

/**
 * Invitations à un appel entre amis, en mémoire seulement : un redémarrage
 * du serveur les efface, comme les appels eux-mêmes.
 */
export class CallInviteStore {
  private readonly invites = new Map<string, CallInviteRecord>();

  constructor(private readonly generateToken: () => string = randomToken) {}

  create(
    invite: Omit<CallInviteRecord, 'token' | 'expiresAt'>,
    now = Date.now(),
  ): CallInviteRecord {
    this.prune(now);
    // Une seule invitation active par personne et par appel : la nouvelle remplace.
    for (const [token, current] of this.invites) {
      if (
        current.conversationKey === invite.conversationKey &&
        current.inviteeId === invite.inviteeId
      ) {
        this.invites.delete(token);
      }
    }
    const created: CallInviteRecord = {
      ...invite,
      token: this.generateToken(),
      expiresAt: now + CALL_INVITE_TTL_MS,
    };
    this.invites.set(created.token, created);
    return created;
  }

  find(token: string, now = Date.now()): CallInviteRecord | undefined {
    const invite = this.invites.get(token);
    if (!invite || invite.expiresAt > now) return invite;
    this.invites.delete(token);
    return undefined;
  }

  /** Invitations encore valables pour cet appel. */
  forConversation(conversationKey: string, now = Date.now()): CallInviteRecord[] {
    this.prune(now);
    return [...this.invites.values()].filter(
      (invite) => invite.conversationKey === conversationKey,
    );
  }

  revokeConversation(conversationKey: string) {
    for (const [token, invite] of this.invites) {
      if (invite.conversationKey === conversationKey) this.invites.delete(token);
    }
  }

  revokeToken(token: string) {
    this.invites.delete(token);
  }

  private prune(now: number) {
    for (const [token, invite] of this.invites) {
      if (invite.expiresAt <= now) this.invites.delete(token);
    }
  }
}
