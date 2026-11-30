import { MAX_SCHEDULED_PER_USER } from './scheduled.constants';
import type { ScheduledMessage, ScheduledMessageView } from './scheduled.types';

export type ScheduleResult =
  | { ok: true; entry: ScheduledMessage; isNew: boolean }
  | { ok: false; error: string };

/**
 * Les messages programmés en attente, en mémoire uniquement. Classe pure
 * (sans minuterie) : le service décide quand un message part.
 */
export class ScheduledStore {
  private readonly entries = new Map<string, ScheduledMessage>();

  constructor(private readonly maxPerUser = MAX_SCHEDULED_PER_USER) {}

  /**
   * Met un message en attente. Même id, même auteur : c'est une demande
   * renvoyée (réponse perdue), confirmée telle quelle.
   */
  add(entry: ScheduledMessage): ScheduleResult {
    const existing = this.entries.get(entry.id);
    if (existing) {
      return existing.author.id === entry.author.id
        ? { ok: true, entry: existing, isNew: false }
        : { ok: false, error: 'Message invalide' };
    }
    if (this.countOf(entry.author.id) >= this.maxPerUser) {
      return {
        ok: false,
        error: `${this.maxPerUser} messages programmés au plus : envoyez-en ou annulez-en un`,
      };
    }
    this.entries.set(entry.id, entry);
    return { ok: true, entry, isNew: true };
  }

  find(id: string): ScheduledMessage | undefined {
    return this.entries.get(id);
  }

  /** Retire un message de l'attente ; avec `authorId`, seulement s'il est de lui. */
  take(id: string, authorId?: string): ScheduledMessage | undefined {
    const entry = this.entries.get(id);
    if (!entry || (authorId && entry.author.id !== authorId)) return undefined;
    this.entries.delete(id);
    return entry;
  }

  /** Retire tous les messages qui répondent au critère (accès retiré…). */
  takeWhere(predicate: (entry: ScheduledMessage) => boolean) {
    const taken = [...this.entries.values()].filter(predicate);
    for (const entry of taken) this.entries.delete(entry.id);
    return taken;
  }

  /** Les messages d'un auteur dans une conversation, du plus proche au plus lointain. */
  listFor(conversationKey: string, authorId: string): ScheduledMessage[] {
    return [...this.entries.values()]
      .filter(
        (entry) =>
          entry.conversationKey === conversationKey &&
          entry.author.id === authorId,
      )
      .sort((a, b) => a.scheduledAt - b.scheduledAt);
  }

  private countOf(authorId: string) {
    let count = 0;
    for (const entry of this.entries.values()) {
      if (entry.author.id === authorId) count++;
    }
    return count;
  }
}

/** Ce que l'auteur en voit (sans les données de routage internes). */
export function toScheduledView(entry: ScheduledMessage): ScheduledMessageView {
  return {
    id: entry.id,
    content: entry.content,
    attachments: entry.attachments,
    viewOnce: entry.viewOnce,
    important: entry.important,
    ...(entry.replyTo && { replyTo: entry.replyTo }),
    scheduledAt: new Date(entry.scheduledAt).toISOString(),
    createdAt: new Date(entry.createdAt).toISOString(),
  };
}
