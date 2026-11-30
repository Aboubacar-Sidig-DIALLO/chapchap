import { fromNodeHeaders } from 'better-auth/node';
import type { Socket } from 'socket.io';
import type { ChatUser } from '../chat/chat.types';
import { auth } from './auth';
import { sessionActivity } from './session-activity';

/** Ce que `authenticateSocket` garantit sur toute connexion acceptée. */
export interface AuthSocketData {
  user: ChatUser;
  /** La session (l'appareil) qui a ouvert la connexion : la supprimer la ferme. */
  sessionId: string;
}

type AuthenticatedSocket = Socket<any, any, any, AuthSocketData>;

/** Utilisateur et session portés par le cookie de la poignée de main, s'il y en a. */
async function getSocketSession(socket: AuthenticatedSocket) {
  const session = await auth.api.getSession({
    headers: fromNodeHeaders(socket.handshake.headers),
  });
  if (!session) return null;
  const user: ChatUser = { id: session.user.id, name: session.user.name };
  return { user, sessionId: session.session.id };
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
      sessionActivity.track(found.sessionId, socket);
      next();
    })
    .catch(() => next(new Error('UNAUTHORIZED')));
}
