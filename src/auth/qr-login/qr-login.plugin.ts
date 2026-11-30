import type { BetterAuthPlugin, GenericEndpointContext } from 'better-auth';
import {
  APIError,
  createAuthEndpoint,
  formCsrfMiddleware,
  sessionMiddleware,
} from 'better-auth/api';
import { setSessionCookie } from 'better-auth/cookies';
import { z } from 'zod';
import { AUTH_ERROR } from '../auth.constants';
import { isAdmin } from '../roles';
import { deviceLabel } from './device-label';
import { QR_LOGIN_TOKEN_PATTERN } from './qr-login.constants';
import { QrLoginStore } from './qr-login-store';

const START_PATH = '/qr-login/start';
const POLL_PATH = '/qr-login/poll';
const SCAN_PATH = '/qr-login/scan';
const CONFIRM_PATH = '/qr-login/confirm';

const tokenSchema = z.string().regex(QR_LOGIN_TOKEN_PATTERN);

const EXPIRED = new APIError('BAD_REQUEST', {
  code: AUTH_ERROR.QR_LOGIN_EXPIRED,
  message: 'Ce code a expiré : affichez-en un nouveau sur l’ordinateur',
});

/**
 * Seul un compte ordinaire, depuis sa propre session, peut ouvrir une
 * session ailleurs : jamais un administrateur (il se connecte avec son mot
 * de passe), ni une session « en tant que » ouverte par un administrateur.
 */
function assertCanApprove(ctx: GenericEndpointContext) {
  const session = ctx.context.session;
  // Champ du plugin Admin, absent des types de base de Better Auth.
  const impersonatedBy = (session?.session as { impersonatedBy?: unknown })
    ?.impersonatedBy;
  if (!session || isAdmin(session.user) || impersonatedBy) {
    throw new APIError('FORBIDDEN', {
      code: AUTH_ERROR.QR_LOGIN_NOT_ALLOWED,
      message: 'Ce compte ne peut pas connecter un autre appareil ainsi',
    });
  }
  return session.user;
}

/**
 * Plugin Better Auth : se connecter sur un ordinateur avec son téléphone.
 *
 * 1. L'ordinateur (non connecté) demande un code (`start`) : il reçoit un
 *    `code` public, affiché en QR code, et un `secret` qu'il garde pour lui.
 * 2. Le téléphone, connecté, ouvre le code (`scan`) : la demande lui est
 *    réservée, et il voit quel appareil la fait (« Chrome · Windows »).
 * 3. Il confirme explicitement (`confirm`, « Oui, c'est moi ») ou refuse.
 * 4. L'ordinateur, qui interroge avec son secret (`poll`), reçoit alors sa
 *    propre session, une seule fois.
 *
 * Voir le QR code ne suffit donc pas : sans le secret, resté sur
 * l'ordinateur, personne ne peut ouvrir la session confirmée. Chaque étape a
 * son délai, de quelques secondes ; tout est en mémoire et à usage unique.
 * Les sessions et cookies restent ceux de Better Auth (hooks, suspension des
 * comptes, cookie httpOnly, protection CSRF, limitation de débit).
 */
export const qrLogin = () => {
  const store = new QrLoginStore();

  return {
    id: 'qr-login',
    endpoints: {
      /** L'ordinateur demande un code ; `replaces` abandonne le précédent. */
      startQrLogin: createAuthEndpoint(
        START_PATH,
        {
          method: 'POST',
          use: [formCsrfMiddleware],
          body: z.object({ replaces: tokenSchema.optional() }),
        },
        async (ctx) => {
          const login = store.start(
            deviceLabel(ctx.request?.headers.get('user-agent')),
            { replaces: ctx.body.replaces },
          );
          if (!login) {
            throw new APIError('SERVICE_UNAVAILABLE', {
              code: AUTH_ERROR.QR_LOGIN_BUSY,
              message: 'Trop de demandes en cours, réessayez dans un instant',
            });
          }
          return ctx.json({
            code: login.code,
            secret: login.secret,
            expiresAt: new Date(login.expiresAt).toISOString(),
          });
        },
      ),

      /** L'ordinateur demande où en est sa demande ; confirmée, il reçoit sa session. */
      pollQrLogin: createAuthEndpoint(
        POLL_PATH,
        {
          method: 'POST',
          use: [formCsrfMiddleware],
          body: z.object({ secret: tokenSchema }),
        },
        async (ctx) => {
          const result = store.poll(ctx.body.secret);
          if (result.status !== 'approved') return ctx.json(result);

          // Le compte a pu changer entre-temps (supprimé, devenu administrateur).
          const { internalAdapter } = ctx.context;
          const user = await internalAdapter.findUserById(result.userId);
          if (!user || isAdmin(user)) return ctx.json({ status: 'denied' });

          // Un compte suspendu est refusé ici par le plugin Admin.
          const session = await internalAdapter.createSession(user.id);
          await setSessionCookie(ctx, { session, user });
          return ctx.json({ status: 'signed-in' });
        },
      ),

      /** Le téléphone ouvre le code : il voit quel appareil demande à se connecter. */
      scanQrLogin: createAuthEndpoint(
        SCAN_PATH,
        {
          method: 'POST',
          use: [formCsrfMiddleware, sessionMiddleware],
          body: z.object({ code: tokenSchema }),
        },
        async (ctx) => {
          const user = assertCanApprove(ctx);
          const result = store.scan(ctx.body.code, user.id);
          if (!result.ok && result.reason === 'taken') {
            throw new APIError('CONFLICT', {
              code: AUTH_ERROR.QR_LOGIN_TAKEN,
              message:
                'Ce code est déjà en cours de confirmation sur un autre téléphone',
            });
          }
          if (!result.ok) throw EXPIRED;

          return ctx.json({
            device: result.login.device,
            expiresAt: new Date(result.login.expiresAt).toISOString(),
          });
        },
      ),

      /** Le téléphone confirme (« Oui, c'est moi ») ou refuse la connexion. */
      confirmQrLogin: createAuthEndpoint(
        CONFIRM_PATH,
        {
          method: 'POST',
          use: [formCsrfMiddleware, sessionMiddleware],
          body: z.object({ code: tokenSchema, approve: z.boolean() }),
        },
        async (ctx) => {
          const user = assertCanApprove(ctx);
          if (!store.confirm(ctx.body.code, user.id, ctx.body.approve)) {
            throw EXPIRED;
          }
          return ctx.json({ ok: true });
        },
      ),
    },

    // Assez pour une page ouverte (un code toutes les 30 s, une question toutes
    // les 1,5 s), pas pour essayer des codes en série.
    rateLimit: [
      { pathMatcher: (path) => path === START_PATH, window: 60, max: 10 },
      { pathMatcher: (path) => path === POLL_PATH, window: 60, max: 60 },
      {
        pathMatcher: (path) => path === SCAN_PATH || path === CONFIRM_PATH,
        window: 60,
        max: 20,
      },
    ],
  } satisfies BetterAuthPlugin;
};
