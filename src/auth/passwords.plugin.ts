import type { BetterAuthPlugin, GenericEndpointContext } from 'better-auth';
import {
  APIError,
  createAuthEndpoint,
  createAuthMiddleware,
  formCsrfMiddleware,
  getSessionFromCtx,
  sensitiveSessionMiddleware,
  sessionMiddleware,
} from 'better-auth/api';
import { z } from 'zod';
import { AUTH_ERROR, AUTH_RATE_LIMIT_PER_MINUTE } from './auth.constants';
import { isImpersonated } from './session-guards';

const STATUS_PATH = '/password/status';
const SET_PATH = '/password/set';
const CHANGE_PATH = '/change-password';

/** Chemin à ajouter à la vérification des mots de passe divulgués (`auth.ts`). */
export const SET_PASSWORD_PATH = SET_PATH;

/** Le mot de passe du compte, haché, s'il en a un. */
export async function findPasswordHash(
  ctx: GenericEndpointContext,
  userId: string,
): Promise<string | null> {
  const account =
    await ctx.context.internalAdapter.findCredentialAccount(userId);
  return account?.password ?? null;
}

/** Longueur exigée par la configuration (`emailAndPassword` dans `auth.ts`). */
export function assertPasswordLength(
  ctx: GenericEndpointContext,
  password: string,
) {
  const { minPasswordLength, maxPasswordLength } = ctx.context.password.config;
  if (password.length < minPasswordLength) {
    throw new APIError('BAD_REQUEST', {
      code: AUTH_ERROR.PASSWORD_TOO_SHORT,
      message: `Au moins ${minPasswordLength} caractères`,
    });
  }
  if (password.length > maxPasswordLength) {
    throw new APIError('BAD_REQUEST', {
      code: AUTH_ERROR.PASSWORD_TOO_LONG,
      message: 'Mot de passe trop long',
    });
  }
}

const NOT_ALLOWED = new APIError('FORBIDDEN', {
  code: AUTH_ERROR.PASSWORD_NOT_ALLOWED,
  message: 'Seul le titulaire du compte peut gérer son mot de passe',
});

/**
 * Plugin Better Auth : le mot de passe du compte.
 *
 * Chaque compte se crée avec un mot de passe (`/sign-up/email`). Ceux créés
 * avant cette règle, sans mot de passe, en définissent un ici, depuis une
 * session ouverte ; ensuite, il se change avec l'actuel (`/change-password`).
 * Jamais depuis une session « en tant que » : un administrateur ne doit pas
 * pouvoir se ménager un accès durable au compte de quelqu'un.
 */
export const passwords = () =>
  ({
    id: 'passwords',
    hooks: {
      before: [
        {
          matcher: (ctx) => ctx.path === CHANGE_PATH,
          handler: createAuthMiddleware(async (ctx) => {
            const session = await getSessionFromCtx(ctx);
            if (session && isImpersonated(session.session)) throw NOT_ALLOWED;
          }),
        },
      ],
    },
    endpoints: {
      /** Le compte a-t-il un mot de passe ? */
      passwordStatus: createAuthEndpoint(
        STATUS_PATH,
        { method: 'GET', use: [sessionMiddleware] },
        async (ctx) => {
          const { user } = ctx.context.session;
          const hasPassword = (await findPasswordHash(ctx, user.id)) !== null;
          return ctx.json({ hasPassword });
        },
      ),

      /** Premier mot de passe d'un compte qui n'en a pas. */
      setPassword: createAuthEndpoint(
        SET_PATH,
        {
          method: 'POST',
          use: [formCsrfMiddleware, sensitiveSessionMiddleware],
          body: z.object({ newPassword: z.string() }),
        },
        async (ctx) => {
          const { session, user } = ctx.context.session;
          if (isImpersonated(session)) throw NOT_ALLOWED;
          const { newPassword } = ctx.body;
          assertPasswordLength(ctx, newPassword);

          const { internalAdapter } = ctx.context;
          const account = await internalAdapter.findCredentialAccount(user.id);
          if (account?.password) {
            throw new APIError('BAD_REQUEST', {
              code: AUTH_ERROR.PASSWORD_ALREADY_SET,
              message: 'Ce compte a déjà un mot de passe',
            });
          }

          // Refusé ici s'il figure dans une fuite connue (plugin haveIBeenPwned).
          const password = await ctx.context.password.hash(newPassword);
          if (account) {
            await internalAdapter.updateAccount(account.id, { password });
          } else {
            await internalAdapter.linkAccount({
              userId: user.id,
              providerId: 'credential',
              accountId: user.id,
              password,
            });
          }
          return ctx.json({ ok: true });
        },
      ),
    },

    rateLimit: [
      {
        pathMatcher: (path) => path === SET_PATH || path === CHANGE_PATH,
        window: 60,
        max: AUTH_RATE_LIMIT_PER_MINUTE,
      },
    ],
  }) satisfies BetterAuthPlugin;
