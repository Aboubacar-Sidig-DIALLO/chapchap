import { fromNodeHeaders } from 'better-auth/node';
import type { Socket } from 'socket.io';
import type { ChatUser } from '../chat/chat.types';
import { prisma } from '../database/prisma';
import { auth } from './auth';
import { sessionActivity } from './session-activity';
import { IMPERSONATION_READ_ONLY, isImpersonated } from './session-guards';

/** Ce que `authenticateSocket` garantit sur toute connexion acceptée. */
export interface AuthSocketData {
  user: ChatUser;
  /** La session (l'appareil) qui a ouvert la connexion : la supprimer la ferme. */
  sessionId: string;
  /**
   * Session « en tant que » d'un administrateur : il voit ce que voit
   * l'utilisateur sans rien changer pour lui (voir `enforceReadOnly`).
   */
  readOnly: boolean;
}

type AuthenticatedSocket = Socket<any, any, any, AuthSocketData>;

/** Ce que les autres voient de l'utilisateur en temps réel : nom et photo, jamais son email. */
function toChatUser(user: {
  id: string;
  name: string;
  image?: string | null;
}): ChatUser {
  return { id: user.id, name: user.name, avatarUrl: user.image ?? undefined };
}

/**
 * L'utilisateur tel qu'il est maintenant (après un changement de nom ou de
 * photo) ; `null` si le compte n'existe plus.
 */
export async function findChatUser(userId: string): Promise<ChatUser | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, image: true },
  });
  return user && toChatUser(user);
}

/** Utilisateur et session portés par le cookie de la poignée de main, s'il y en a. */
async function getSocketSession(socket: AuthenticatedSocket) {
  const session = await auth.api.getSession({
    headers: fromNodeHeaders(socket.handshake.headers),
  });
  if (!session) return null;
  return {
    user: toChatUser(session.user),
    sessionId: session.session.id,
    readOnly: isImpersonated(session.session),
  };
}

/** Événements qu'une session en lecture seule peut encore émettre : ils ne changent rien. */
const READ_ONLY_EVENTS = new Set(['time:sync']);

/** L'accusé d'un événement refusé : la forme commune aux réponses d'action. */
type RefusalAck = (response: { ok: false; error: string }) => void;

/**
 * Lecture seule pour une session « en tant que » : la connexion reçoit tout,
 * mais aucun de ses événements n'est traité (lu, écouté, vue unique, réaction,
 * envoi, appel…). Filtré ici, avant tout gestionnaire, pour qu'aucun événement
 * ajouté plus tard ne puisse être oublié. L'accusé, s'il est attendu, porte
 * l'erreur.
 */
function enforceReadOnly(socket: AuthenticatedSocket) {
  socket.use(([event, ...args], next) => {
    if (READ_ONLY_EVENTS.has(event)) return next();
    const ack: unknown = args.at(-1);
    if (typeof ack === 'function') {
      (ack as RefusalAck)({ ok: false, error: IMPERSONATION_READ_ONLY });
    }
  });
}

/**
 * Middleware Socket.io : n'accepte que les connexions portant un cookie de
 * session valide, et en déduit l'identité de l'utilisateur. Le client ne peut
 * donc pas se faire passer pour quelqu'un d'autre. La connexion est suivie
 * avec sa session : si celle-ci est supprimée (« Déconnecter » depuis un
 * autre appareil), elle se ferme aussitôt.
 *
 * Exécuté avant la connexion : `socket.data.user` est garanti dans tous les
 * gestionnaires d'événements.
 */
export function authenticateSocket(
  socket: AuthenticatedSocket,
  next: (error?: Error) => void,
) {
  getSocketSession(socket)
    .then((found) => {
      if (!found) return next(new Error('UNAUTHORIZED'));
      socket.data.user = found.user;
      socket.data.sessionId = found.sessionId;
      socket.data.readOnly = found.readOnly;
      if (found.readOnly) enforceReadOnly(socket);
      sessionActivity.track(found.sessionId, socket);
      next();
    })
    .catch(() => next(new Error('UNAUTHORIZED')));
}
