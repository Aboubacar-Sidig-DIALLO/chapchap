import type { GenericEndpointContext } from 'better-auth';
import { APIError } from 'better-auth/api';
import { isAdmin } from './roles';

/** Session « en tant que », ouverte par un administrateur à la place de l'utilisateur. */
export function isImpersonated(session: object | undefined) {
  // Champ du plugin Admin, absent des types de base de Better Auth.
  return Boolean(
    (session as { impersonatedBy?: unknown } | undefined)?.impersonatedBy,
  );
}

/**
 * Une session « en tant que » sert à l'assistance : voir ce que voit
 * l'utilisateur, jamais agir à sa place (ouvrir ses conversations lancerait
 * ses suppressions après lecture, consommerait ses vues uniques, enverrait
 * des accusés de lecture en son nom…).
 */
export const IMPERSONATION_READ_ONLY =
  'Session « en tant que » en lecture seule : aucune modification possible';

/**
 * Seul un compte ordinaire, depuis sa propre session, peut ajouter un moyen
 * d'entrer dans son compte (clé d'accès, autre appareil par QR code) : jamais
 * un administrateur (il se connecte avec son mot de passe), ni une session
 * « en tant que » — un administrateur ne doit pas pouvoir se ménager un accès
 * durable au compte de quelqu'un.
 */
export function assertOwnOrdinarySession(
  ctx: GenericEndpointContext,
  error: { code: string; message: string },
) {
  const session = ctx.context.session;
  if (!session || isAdmin(session.user) || isImpersonated(session.session)) {
    throw new APIError('FORBIDDEN', error);
  }
  return session.user;
}
