import { randomBytes } from 'node:crypto';
import type { Attachment } from '../attachments/attachment.types';
import {
  INVITE_TOKEN_BYTES,
  INVITE_TTL_MS,
  INVITE_VOICE_TTL_MS,
} from './invites.constants';
import type { InviteTarget } from './invites.types';

/** Le mot vocal d'un auteur pour une cible : il accompagne chacun de ses liens. */
interface VoiceNote {
  attachment: Attachment;
  /** Horodatage (ms) d'expiration. */
  expiresAt: number;
}

export interface Invite {
  token: string;
  creatorId: string;
  target: InviteTarget;
  /** Horodatage (ms) d'expiration. */
  expiresAt: number;
  /** Invitation d'ami tempo : horodatage (ms) de la fin de l'amitié ; `null` sinon. */
  friendshipExpiresAt: number | null;
}

function randomToken() {
  return randomBytes(INVITE_TOKEN_BYTES).toString('base64url');
}

/** Une seule invitation active par auteur et par cible (lui-même, ou tel groupe). */
function slotOf(creatorId: string, target: InviteTarget) {
  return target.type === 'friend'
    ? `${creatorId}:friend`
    : `${creatorId}:group:${target.groupId}`;
}

/**
 * Invitations en cours, en mémoire uniquement et pour une minute : rien
 * n'est écrit en base, un redémarrage les efface toutes. Chaque auteur n'a
 * qu'une invitation active par cible, ce qui borne la mémoire utilisée.
 */
export class InviteStore {
  private readonly byToken = new Map<string, Invite>();
  private readonly tokenBySlot = new Map<string, string>();
  /**
   * Mots vocaux, par auteur et par cible (et non par lien) : renouveler le
   * lien, ou en refaire un après expiration, garde le même mot.
   */
  private readonly voiceBySlot = new Map<string, VoiceNote>();

  constructor(private readonly generateToken: () => string = randomToken) {}

  /**
   * L'invitation de `creatorId` vers `target` : celle encore valable s'il y
   * en a une (rouvrir la fenêtre réaffiche le même QR code), sinon une
   * nouvelle. `renew` remplace l'ancienne : son lien cesse aussitôt de marcher.
   * Changer la durée d'une amitié tempo (`friendshipExpiresAt`) remplace
   * aussi l'ancienne : un lien ne promet jamais une autre durée que celle affichée.
   */
  issue(
    creatorId: string,
    target: InviteTarget,
    {
      renew = false,
      friendshipExpiresAt = null,
      now = Date.now(),
    }: {
      renew?: boolean;
      friendshipExpiresAt?: number | null;
      now?: number;
    } = {},
  ): Invite {
    this.prune(now);
    const slot = slotOf(creatorId, target);
    const current = this.liveByToken(this.tokenBySlot.get(slot), now);
    const isSame = current?.friendshipExpiresAt === friendshipExpiresAt;
    if (current && isSame && !renew) return current;
    if (current) this.delete(current);

    const invite: Invite = {
      token: this.generateToken(),
      creatorId,
      target,
      expiresAt: now + INVITE_TTL_MS,
      friendshipExpiresAt,
    };
    this.byToken.set(invite.token, invite);
    this.tokenBySlot.set(slot, invite.token);
    return invite;
  }

  /** L'invitation de ce jeton, si elle n'a pas expiré. */
  find(token: string, now = Date.now()): Invite | undefined {
    return this.liveByToken(token, now);
  }

  /** Son auteur la désactive avant l'heure ; `false` si elle n'est pas (ou plus) à lui. */
  revoke(token: string, creatorId: string): boolean {
    const invite = this.byToken.get(token);
    if (!invite || invite.creatorId !== creatorId) return false;
    this.delete(invite);
    return true;
  }

  /**
   * Attache (ou retire, `null`) le mot vocal des invitations de `creatorId`
   * vers `target`, pour `INVITE_VOICE_TTL_MS`. Renvoie le précédent, à effacer.
   */
  setVoice(
    creatorId: string,
    target: InviteTarget,
    attachment: Attachment | null,
    now = Date.now(),
  ): Attachment | null {
    const slot = slotOf(creatorId, target);
    const previous = this.voiceBySlot.get(slot)?.attachment ?? null;
    if (attachment) {
      this.voiceBySlot.set(slot, {
        attachment,
        expiresAt: now + INVITE_VOICE_TTL_MS,
      });
    } else {
      this.voiceBySlot.delete(slot);
    }
    return previous;
  }

  /** Le mot vocal qui accompagne les invitations de `creatorId` vers `target`, s'il vaut encore. */
  voiceOf(
    creatorId: string,
    target: InviteTarget,
    now = Date.now(),
  ): Attachment | null {
    const slot = slotOf(creatorId, target);
    const note = this.voiceBySlot.get(slot);
    if (!note) return null;
    if (note.expiresAt > now) return note.attachment;
    this.voiceBySlot.delete(slot);
    return null;
  }

  /** Oublie les invitations et les mots vocaux expirés. */
  prune(now = Date.now()) {
    for (const invite of this.byToken.values()) {
      if (invite.expiresAt <= now) this.delete(invite);
    }
    for (const [slot, note] of this.voiceBySlot) {
      if (note.expiresAt <= now) this.voiceBySlot.delete(slot);
    }
  }

  private liveByToken(token: string | undefined, now: number) {
    const invite = token ? this.byToken.get(token) : undefined;
    if (!invite) return undefined;
    if (invite.expiresAt > now) return invite;
    this.delete(invite);
    return undefined;
  }

  private delete(invite: Invite) {
    this.byToken.delete(invite.token);
    const slot = slotOf(invite.creatorId, invite.target);
    if (this.tokenBySlot.get(slot) === invite.token) {
      this.tokenBySlot.delete(slot);
    }
  }
}
