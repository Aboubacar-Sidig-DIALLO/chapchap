import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { Subject } from 'rxjs';
import { ScheduledStore, type ScheduleResult } from './scheduled-store';
import type { ScheduledMessage } from './scheduled.types';

/**
 * Tient l'heure des messages programmés : une minuterie par message, qui le
 * publie sur `due$` à son heure (ou tout de suite, sur demande de l'auteur).
 * Rien n'est écrit nulle part : un redémarrage les efface, comme le reste.
 */
@Injectable()
export class ScheduledMessagesService implements OnModuleDestroy {
  private readonly store = new ScheduledStore();
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly dueSubject = new Subject<ScheduledMessage>();
  /** Un message dont l'heure est venue : à envoyer, il n'est plus en attente. */
  readonly due$ = this.dueSubject.asObservable();

  onModuleDestroy() {
    this.timers.forEach((timer) => clearTimeout(timer));
    this.timers.clear();
    this.dueSubject.complete();
  }

  find(id: string) {
    return this.store.find(id);
  }

  schedule(entry: ScheduledMessage): ScheduleResult {
    const result = this.store.add(entry);
    if (result.ok && result.isNew) this.arm(result.entry);
    return result;
  }

  /** Annule un message de `authorId` ; renvoyé pour en libérer les fichiers. */
  cancel(id: string, authorId: string): ScheduledMessage | undefined {
    const entry = this.store.take(id, authorId);
    if (entry) this.disarm(id);
    return entry;
  }

  /** L'auteur n'attend plus : le message part tout de suite. */
  sendNow(id: string, authorId: string): boolean {
    const entry = this.cancel(id, authorId);
    if (!entry) return false;
    this.dueSubject.next(entry);
    return true;
  }

  /** Retire (sans les envoyer) les messages qui répondent au critère. */
  dropWhere(predicate: (entry: ScheduledMessage) => boolean) {
    const dropped = this.store.takeWhere(predicate);
    for (const { id } of dropped) this.disarm(id);
    return dropped;
  }

  listFor(conversationKey: string, authorId: string) {
    return this.store.listFor(conversationKey, authorId);
  }

  private arm(entry: ScheduledMessage) {
    const delay = Math.max(0, entry.scheduledAt - Date.now());
    const timer = setTimeout(() => this.fire(entry.id), delay);
    // Une attente ne retient pas l'arrêt du serveur.
    timer.unref();
    this.timers.set(entry.id, timer);
  }

  private disarm(id: string) {
    clearTimeout(this.timers.get(id));
    this.timers.delete(id);
  }

  private fire(id: string) {
    this.timers.delete(id);
    const entry = this.store.take(id);
    if (entry) this.dueSubject.next(entry);
  }
}
