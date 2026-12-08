import type { BetterAuthPlugin } from 'better-auth';
import {
  APIError,
  createAuthMiddleware,
  getSessionFromCtx,
} from 'better-auth/api';
import { IMPERSONATION_READ_ONLY, isImpersonated } from './session-guards';

/**
 * Ce qu'une session « en tant que » peut encore faire sur les routes de
 * Better Auth : en sortir. Tout le reste en écriture lui est refusé.
 */
const ALLOWED_PATHS = new Set(['/admin/stop-impersonating', '/sign-out']);

/**
 * Lecture seule des sessions « en tant que », sur les routes de Better Auth
 * (`/api/auth/*`) : celles de Nest sont gardées par
 * `ImpersonationReadOnlyInterceptor`, le temps réel par `authenticateSocket`.
 * Sans lui, l'administrateur pourrait changer l'adresse du compte, son nom,
 * le supprimer, ou fermer les sessions de la personne.
 *
 * Seules les requêtes HTTP d'écriture sont examinées : les appels internes du
 * serveur (`auth.api.*`, sans requête) et les lectures passent sans détour.
 */
export const impersonationReadOnly = () =>
  ({
    id: 'impersonation-read-only',
    hooks: {
      before: [
        {
          matcher: (ctx) =>
            ctx.request !== undefined &&
            ctx.request.method !== 'GET' &&
            !ALLOWED_PATHS.has(ctx.path ?? ''),
          handler: createAuthMiddleware(async (ctx) => {
            const session = await getSessionFromCtx(ctx);
            if (session && isImpersonated(session.session)) {
              throw new APIError('FORBIDDEN', {
                message: IMPERSONATION_READ_ONLY,
              });
            }
          }),
        },
      ],
    },
  }) satisfies BetterAuthPlugin;
