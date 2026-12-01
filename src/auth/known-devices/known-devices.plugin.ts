import type { BetterAuthPlugin, GenericEndpointContext } from 'better-auth';
import {
  createAuthEndpoint,
  createAuthMiddleware,
  formCsrfMiddleware,
  sessionMiddleware,
} from 'better-auth/api';
import { deleteSessionCookie } from 'better-auth/cookies';
import { z } from 'zod';
import { isImpersonated } from '../session-guards';
import {
  clearDeviceToken,
  readDeviceToken,
  writeDeviceToken,
} from './known-device-cookie';
import { knownDeviceStore } from './known-device-store';

const STATUS_PATH = '/known-device/status';
const FORGET_PATH = '/known-device/forget';
const GET_SESSION_PATH = '/get-session';
const CHANGE_PASSWORD_PATH = '/change-password';

/**
 * Connexions qui rendent (ou gardent) l'appareil de confiance : celles qui
 * ont prouvé le mot de passe du compte, et la connexion par email seul, qui
 * n'aboutit que depuis un appareil déjà de confiance.
 */
const TRUSTING_PATHS = new Set([
  '/sign-up/email',
  '/sign-in/email',
  '/sign-in/email-only',
]);

/** Ce que `/get-session` renvoie d'utile ici (validé : la réponse peut être vide). */
const sessionResponseSchema = z.object({
  session: z.object({ userId: z.string() }),
});

/** Le compte de la session renvoyée par `/get-session`, s'il y en a une. */
async function userIdFromResponse(returned: unknown): Promise<string | null> {
  if (returned instanceof Response) {
    if (returned.status !== 200) return null;
    return userIdFromResponse(await returned.clone().json());
  }
  const parsed = sessionResponseSchema.safeParse(returned);
  return parsed.success ? parsed.data.session.userId : null;
}

/**
 * Le navigateur devient (ou reste) un appareil de confiance du compte. Pas
 * pour une session « en tant que » : l'administrateur ne doit pas pouvoir
 * revenir plus tard sur le compte depuis son propre navigateur.
 */
async function remember(
  ctx: GenericEndpointContext,
  session: { id: string; userId: string },
) {
  if (isImpersonated(session)) return;
  const token = await writeDeviceToken(ctx);
  await knownDeviceStore.remember(session.userId, token, session.id);
}

/** Une visite d'un appareil de confiance repousse son échéance (une fois par jour). */
async function touch(ctx: GenericEndpointContext, returned: unknown) {
  const userId = await userIdFromResponse(returned);
  const token = userId && (await readDeviceToken(ctx));
  if (!userId || !token) return;
  if (await knownDeviceStore.touch(userId, token)) await writeDeviceToken(ctx);
}

/**
 * Plugin Better Auth : les appareils de confiance.
 *
 * Un navigateur devient « connu » d'un compte en s'y connectant avec email et
 * mot de passe (inscription comprise) : un jeton aléatoire lui est remis dans
 * un cookie httpOnly signé, et seule son empreinte est gardée en base. Il
 * peut ensuite se reconnecter par simple adresse email (`email-only.plugin.ts`).
 * Clé d'accès et QR code ouvrent une session, sans rendre l'appareil connu.
 *
 * Changer de mot de passe (peut-être compromis) retire la confiance à tous les
 * autres appareils : ils devront le saisir de nouveau.
 */
export const knownDevices = () =>
  ({
    id: 'known-devices',
    hooks: {
      after: [
        {
          matcher: (ctx) => TRUSTING_PATHS.has(ctx.path ?? ''),
          handler: createAuthMiddleware(async (ctx) => {
            const opened = ctx.context.newSession?.session;
            if (opened) await remember(ctx, opened);
          }),
        },
        {
          matcher: (ctx) => ctx.path === GET_SESSION_PATH,
          handler: createAuthMiddleware((ctx) =>
            touch(ctx, ctx.context.returned),
          ),
        },
        {
          // Avec `revokeOtherSessions`, seule option proposée : une nouvelle session est ouverte.
          matcher: (ctx) => ctx.path === CHANGE_PASSWORD_PATH,
          handler: createAuthMiddleware(async (ctx) => {
            const opened = ctx.context.newSession?.session;
            if (!opened) return;
            await knownDeviceStore.forgetAllExcept(
              opened.userId,
              await readDeviceToken(ctx),
            );
          }),
        },
      ],
    },
    endpoints: {
      /** Ce navigateur est-il de confiance (pour au moins un compte) ? Ne dit pas lequel. */
      knownDeviceStatus: createAuthEndpoint(
        STATUS_PATH,
        { method: 'GET' },
        async (ctx) => {
          const token = await readDeviceToken(ctx);
          const isKnown =
            token !== null && (await knownDeviceStore.isKnownAnywhere(token));
          return ctx.json({ isKnown });
        },
      ),

      /**
       * Se déconnecter en oubliant ce navigateur (appareil partagé ou
       * public). Le jeton reste s'il sert encore à un autre compte.
       */
      forgetKnownDevice: createAuthEndpoint(
        FORGET_PATH,
        { method: 'POST', use: [formCsrfMiddleware, sessionMiddleware] },
        async (ctx) => {
          const { session, user } = ctx.context.session;
          const token = await readDeviceToken(ctx);
          if (token && !(await knownDeviceStore.forget(user.id, token))) {
            clearDeviceToken(ctx);
          }
          await ctx.context.internalAdapter.deleteSession(session.token);
          deleteSessionCookie(ctx);
          return ctx.json({ ok: true });
        },
      ),
    },

    rateLimit: [
      {
        pathMatcher: (path) => path === STATUS_PATH || path === FORGET_PATH,
        window: 60,
        max: 30,
      },
    ],
  }) satisfies BetterAuthPlugin;
