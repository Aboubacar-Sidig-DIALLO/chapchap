import { randomBytes } from 'node:crypto';
import {
  QR_LOGIN_CONFIRM_MS,
  QR_LOGIN_MAX_PENDING,
  QR_LOGIN_SETTLE_MS,
  QR_LOGIN_TOKEN_BYTES,
  QR_LOGIN_TTL_MS,
} from './qr-login.constants';

/**
 * - `pending` : affiché sur l'ordinateur, pas encore scanné ;
 * - `scanned` : ouvert sur un téléphone connecté, qui doit confirmer ;
 * - `approved` / `denied` : confirmé ou refusé, en attente que l'ordinateur l'apprenne.
 */
export type QrLoginStatus = 'pending' | 'scanned' | 'approved' | 'denied';

export interface QrLogin {
  /** Public : c'est lui que porte le QR code. */
  code: string;
  /** Connu de l'ordinateur seul : lui seul peut ouvrir la session. */
  secret: string;
  /** L'ordinateur qui demande, tel que le téléphone le présente (« Chrome · Windows »). */
  device: string;
  status: QrLoginStatus;
  /** Le compte qui l'a scanné, puis confirmé. */
  userId?: string;
  /** Horodatage (ms) d'expiration de l'étape en cours. */
  expiresAt: number;
}

/** Ce que l'ordinateur apprend en interrogeant : la session n'est remise qu'une fois. */
export type QrLoginPoll =
  | { status: 'pending' | 'scanned' | 'denied' | 'expired' }
  | { status: 'approved'; userId: string };

export type QrLoginScan =
  { ok: true; login: QrLogin } | { ok: false; reason: 'expired' | 'taken' };

function randomToken() {
  return randomBytes(QR_LOGIN_TOKEN_BYTES).toString('base64url');
}

/**
 * Demandes de connexion par QR code, en mémoire seulement (un redémarrage
 * les efface). Chacune est à usage unique : une fois remise à l'ordinateur,
 * refusée ou expirée, elle disparaît.
 */
export class QrLoginStore {
  private readonly byCode = new Map<string, QrLogin>();
  private readonly bySecret = new Map<string, QrLogin>();

  constructor(private readonly generateToken: () => string = randomToken) {}

  /**
   * Une nouvelle demande pour l'ordinateur `device`. `replaces` : le secret
   * de la précédente, que l'ordinateur abandonne (son code cesse de marcher).
   * `null` si trop de demandes sont en cours.
   */
  start(
    device: string,
    { replaces, now = Date.now() }: { replaces?: string; now?: number } = {},
  ): QrLogin | null {
    this.prune(now);
    const previous = replaces ? this.bySecret.get(replaces) : undefined;
    if (previous) this.delete(previous);
    if (this.byCode.size >= QR_LOGIN_MAX_PENDING) return null;

    const login: QrLogin = {
      code: this.generateToken(),
      secret: this.generateToken(),
      device,
      status: 'pending',
      expiresAt: now + QR_LOGIN_TTL_MS,
    };
    this.byCode.set(login.code, login);
    this.bySecret.set(login.secret, login);
    return login;
  }

  /** L'ordinateur demande où en est sa demande ; une issue n'est dite qu'une fois. */
  poll(secret: string, now = Date.now()): QrLoginPoll {
    const login = this.live(this.bySecret.get(secret), now);
    if (!login) return { status: 'expired' };

    if (login.status === 'pending' || login.status === 'scanned') {
      return { status: login.status };
    }

    // Confirmée ou refusée : dit une fois, puis oubliée.
    this.delete(login);
    return login.status === 'approved' && login.userId
      ? { status: 'approved', userId: login.userId }
      : { status: 'denied' };
  }

  /**
   * Un téléphone connecté ouvre le code : la demande lui est réservée, le
   * temps de confirmer. Rouvrir la page sur le même compte ne change rien.
   */
  scan(code: string, userId: string, now = Date.now()): QrLoginScan {
    const login = this.live(this.byCode.get(code), now);
    if (!login || login.status === 'approved' || login.status === 'denied') {
      return { ok: false, reason: 'expired' };
    }
    if (login.status === 'scanned') {
      return login.userId === userId
        ? { ok: true, login }
        : { ok: false, reason: 'taken' };
    }

    login.status = 'scanned';
    login.userId = userId;
    login.expiresAt = now + QR_LOGIN_CONFIRM_MS;
    return { ok: true, login };
  }

  /**
   * Le téléphone qui l'a scanné confirme (« Oui, c'est moi ») ou refuse.
   * `false` si la demande n'attend plus de réponse de ce compte.
   */
  confirm(
    code: string,
    userId: string,
    approve: boolean,
    now = Date.now(),
  ): boolean {
    const login = this.live(this.byCode.get(code), now);
    if (!login || login.status !== 'scanned' || login.userId !== userId) {
      return false;
    }
    login.status = approve ? 'approved' : 'denied';
    login.expiresAt = now + QR_LOGIN_SETTLE_MS;
    return true;
  }

  /** Oublie les demandes expirées. */
  prune(now = Date.now()) {
    for (const login of this.byCode.values()) {
      if (login.expiresAt <= now) this.delete(login);
    }
  }

  private live(login: QrLogin | undefined, now: number) {
    if (!login) return undefined;
    if (login.expiresAt > now) return login;
    this.delete(login);
    return undefined;
  }

  private delete(login: QrLogin) {
    this.byCode.delete(login.code);
    this.bySecret.delete(login.secret);
  }
}
