import type { ChatUser } from '../chat/chat.types';

/**
 * Le tour de parole d'un direct de groupe, tel que tous le voient : qui
 * parle, et qui attend, dans l'ordre de leurs demandes (identifiants
 * d'utilisateurs).
 */
export interface CallFloor {
  /** Le propriétaire ou l'administrateur qui l'a activé. */
  enabledBy: ChatUser;
  /** Celui qui a la parole ; `null` : elle est libre. */
  speakerId: string | null;
  /** Ceux qui l'ont demandée, du premier au dernier. */
  queue: string[];
}

/**
 * Tour de parole : une seule personne parle à la fois.
 *
 * - Demander la parole : libre, on l'a aussitôt ; sinon, on prend la file.
 * - Fin d'un tour (l'orateur la rend, part, ou un modérateur y met fin) : la
 *   parole passe au premier de la file, sans que personne n'ait à agir.
 * - Le propriétaire ou un administrateur peut aussi la donner à quelqu'un de
 *   précis, hors de la file.
 *
 * Chaque méthode dit si quelque chose a changé (rien à diffuser sinon).
 */
export class SpeakingFloor {
  private speaker: string | null = null;
  private readonly queue: string[] = [];

  constructor(readonly enabledBy: ChatUser) {}

  get speakerId(): string | null {
    return this.speaker;
  }

  /** Demande la parole : aussitôt si elle est libre, sinon en fin de file. */
  request(userId: string): boolean {
    if (this.speaker === userId || this.queue.includes(userId)) return false;
    if (this.speaker === null) this.speaker = userId;
    else this.queue.push(userId);
    return true;
  }

  /** Retire sa demande. */
  cancel(userId: string): boolean {
    const index = this.queue.indexOf(userId);
    if (index === -1) return false;
    this.queue.splice(index, 1);
    return true;
  }

  /** Fin du tour en cours : la parole passe au premier de la file, ou devient libre. */
  endTurn(): boolean {
    if (this.speaker === null) return false;
    this.speaker = this.queue.shift() ?? null;
    return true;
  }

  /** Donne la parole à `userId`, hors de la file ; l'orateur en cours la perd. */
  give(userId: string): boolean {
    if (this.speaker === userId) return false;
    this.cancel(userId);
    this.speaker = userId;
    return true;
  }

  /** Il quitte l'appel : il sort de la file, et s'il parlait, la parole passe au suivant. */
  forget(userId: string): boolean {
    return this.speaker === userId ? this.endTurn() : this.cancel(userId);
  }

  toState(): CallFloor {
    return {
      enabledBy: this.enabledBy,
      speakerId: this.speaker,
      queue: [...this.queue],
    };
  }
}
