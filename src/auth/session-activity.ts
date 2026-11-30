import { prisma } from '../database/prisma';

/** La dernière activité n'est écrite en base qu'une fois par minute et par session, au plus. */
const WRITE_EVERY_MS = 60_000;

/** Ce que le suivi utilise d'une connexion Socket.io. */
export interface TrackedSocket {
  once(event: 'disconnect', listener: () => void): unknown;
  emit(event: 'session:ended'): unknown;
  disconnect(close: boolean): unknown;
}

/** Connexions temps réel ouvertes, par session (un appareil peut en ouvrir plusieurs). */
const socketsBySession = new Map<string, Set<TrackedSocket>>();
/** Dernière écriture de `lastActiveAt`, par session. */
const writtenAt = new Map<string, number>();

/** Note en base que la session vient de servir (« il y a 2 min »). */
function touch(sessionId: string, { force = false } = {}) {
  const now = Date.now();
  if (!force && now - (writtenAt.get(sessionId) ?? 0) < WRITE_EVERY_MS) return;
  writtenAt.set(sessionId, now);
  // `updateMany` : sans erreur si la session vient d'être supprimée.
  prisma.session
    .updateMany({
      where: { id: sessionId },
      data: { lastActiveAt: new Date(now) },
    })
    .catch(() => {
      // Base momentanément indisponible : l'heure affichée sera un peu ancienne.
    });
}

/**
 * Activité des sessions, vue du temps réel : quelles sessions ont une
 * connexion ouverte (« en ligne »), quand chacune a servi pour la dernière
 * fois, et la fermeture immédiate des connexions d'une session supprimée —
 * un appareil déconnecté (téléphone perdu…) cesse aussitôt de recevoir quoi
 * que ce soit. En mémoire, hors de l'injection de dépendances de Nest : le
 * middleware d'authentification et Better Auth s'en servent directement.
 */
export const sessionActivity = {
  /** Une connexion authentifiée s'ouvre pour cette session. */
  track(sessionId: string, socket: TrackedSocket) {
    let sockets = socketsBySession.get(sessionId);
    if (!sockets) {
      sockets = new Set();
      socketsBySession.set(sessionId, sockets);
    }
    // Plusieurs passerelles partagent le serveur : le middleware peut passer deux fois.
    if (sockets.has(socket)) return;
    sockets.add(socket);
    touch(sessionId);

    socket.once('disconnect', () => {
      sockets.delete(socket);
      if (sockets.size > 0) return;
      socketsBySession.delete(sessionId);
      // Dernière connexion fermée : l'heure exacte de départ.
      touch(sessionId, { force: true });
      writtenAt.delete(sessionId);
    });
  },

  /** Une connexion temps réel est ouverte pour cette session en ce moment. */
  isOnline(sessionId: string) {
    return socketsBySession.has(sessionId);
  },

  /** Session supprimée : ses connexions sont prévenues, puis fermées. */
  end(sessionId: string) {
    const sockets = socketsBySession.get(sessionId);
    socketsBySession.delete(sessionId);
    writtenAt.delete(sessionId);
    for (const socket of sockets ?? []) {
      socket.emit('session:ended');
      socket.disconnect(true);
    }
  },
};
