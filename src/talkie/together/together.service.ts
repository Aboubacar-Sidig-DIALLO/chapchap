import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { ChatUser } from '../../chat/chat.types';
import {
  LEAD_MS,
  MAX_REACTIONS_PER_WINDOW,
  MOMENT_SPACING_MS,
  MOMENT_STEP_MS,
  MAX_SEEKS_PER_WINDOW,
  REACTION_WINDOW_MS,
  SEEK_WINDOW_MS,
  TOGGLE_COOLDOWN_MS,
} from './together.constants';
import type { TogetherEvent } from './together.types';

/** Une écoute ensemble en cours, et ce qu'il faut pour en régler le débit. */
export interface Listening extends TogetherEvent {
  /** Personnes en heures calmes : rien ne leur est annoncé (elles écouteront plus tard). */
  quietUserIds: string[];
  /** Instants des dernières réactions de chacun, pour en limiter le débit. */
  recentReactions: Map<string, number[]>;
  /** Dernier moment enregistré par chacun (ms dans le vocal). */
  lastMoments: Map<string, number>;
  /** Dernière pause ou reprise (ms), pour ignorer les doubles appuis. */
  lastToggleAt: number;
  /** Instants des derniers déplacements dans le vocal, pour en limiter le débit. */
  recentSeeks: number[];
}

interface StartInput {
  messageId: string;
  by: ChatUser;
  durationMs: number;
  quietUserIds: string[];
}

/**
 * Les écoutes ensemble, en mémoire : une à la fois par conversation. Rien du
 * son n'y passe (chacun lit le fichier du vocal) : seulement l'instant du
 * départ, et de quoi borner les réactions.
 */
@Injectable()
export class TogetherService {
  private readonly listenings = new Map<string, Listening>();

  current(conversationKey: string): Listening | null {
    return this.listenings.get(conversationKey) ?? null;
  }

  /** Lance l'écoute ; `null` si une autre est déjà en cours dans la conversation. */
  start(
    conversationKey: string,
    input: StartInput,
    now = Date.now(),
  ): Listening | null {
    if (this.listenings.has(conversationKey)) return null;

    const listening: Listening = {
      id: randomUUID(),
      ...input,
      startsAt: now + LEAD_MS,
      pausedElapsedMs: null,
      recentReactions: new Map(),
      lastMoments: new Map(),
      lastToggleAt: Number.NEGATIVE_INFINITY,
      recentSeeks: [],
    };
    this.listenings.set(conversationKey, listening);
    return listening;
  }

  /** Clôt l'écoute `id` ; renvoie celle qui a pris fin (rien si ce n'était plus elle). */
  end(conversationKey: string, id: string): Listening | null {
    const listening = this.listenings.get(conversationKey);
    if (listening?.id !== id) return null;

    this.listenings.delete(conversationKey);
    return listening;
  }

  /**
   * Met en pause ou reprend pour tous. En pause, l'horloge est figée ; à la
   * reprise, le départ est décalé d'autant : chacun repart du même endroit.
   * Renvoie `false` si rien n'a changé (double appui, vocal déjà fini).
   */
  togglePause(listening: Listening, now = Date.now()): boolean {
    if (now - listening.lastToggleAt < TOGGLE_COOLDOWN_MS) return false;

    if (listening.pausedElapsedMs === null) {
      const elapsedMs = now - listening.startsAt;
      if (elapsedMs >= listening.durationMs) return false;
      listening.pausedElapsedMs = elapsedMs;
    } else {
      listening.startsAt = now - listening.pausedElapsedMs;
      listening.pausedElapsedMs = null;
    }
    listening.lastToggleAt = now;
    return true;
  }

  /**
   * Place le vocal à `atMs` pour tous (borné à sa durée), en gardant la
   * pause ou la lecture. Renvoie `false` si refusé (débit dépassé).
   */
  seek(listening: Listening, atMs: number, now = Date.now()): boolean {
    listening.recentSeeks = listening.recentSeeks.filter(
      (at) => now - at < SEEK_WINDOW_MS,
    );
    if (listening.recentSeeks.length >= MAX_SEEKS_PER_WINDOW) return false;
    listening.recentSeeks.push(now);

    const targetMs = Math.min(Math.max(atMs, 0), listening.durationMs);
    if (listening.pausedElapsedMs === null) {
      listening.startsAt = now - targetMs;
    } else {
      listening.pausedElapsedMs = targetMs;
    }
    return true;
  }

  /** Où en est le vocal à `now` (ms), borné à sa durée ; 0 pendant le décompte. */
  positionAt(listening: Listening, now = Date.now()): number {
    const elapsedMs = listening.pausedElapsedMs ?? now - listening.startsAt;
    return Math.min(Math.max(elapsedMs, 0), listening.durationMs);
  }

  /** La réaction de `userId` passe-t-elle (débit borné) ? Si oui, elle est comptée. */
  allowReaction(listening: Listening, userId: string, now = Date.now()) {
    const recent = (listening.recentReactions.get(userId) ?? []).filter(
      (at) => now - at < REACTION_WINDOW_MS,
    );
    const allowed = recent.length < MAX_REACTIONS_PER_WINDOW;
    if (allowed) recent.push(now);
    listening.recentReactions.set(userId, recent);
    return allowed;
  }

  /**
   * Le moment où garder la trace de cette réaction (arrondi), ou `null` :
   * pendant le décompte, ou trop près de la précédente de la même personne.
   */
  momentToKeep(
    listening: Listening,
    userId: string,
    atMs: number,
  ): number | null {
    if (atMs <= 0) return null;
    const last = listening.lastMoments.get(userId);
    if (last !== undefined && Math.abs(atMs - last) < MOMENT_SPACING_MS) {
      return null;
    }

    listening.lastMoments.set(userId, atMs);
    return Math.min(
      Math.round(atMs / MOMENT_STEP_MS) * MOMENT_STEP_MS,
      listening.durationMs,
    );
  }
}
