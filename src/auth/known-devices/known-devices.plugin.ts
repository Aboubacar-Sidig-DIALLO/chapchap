import type { BetterAuthPlugin, GenericEndpointContext } from 'better-auth';
import {
  APIError,
  createAuthEndpoint,
  createAuthMiddleware,
  formCsrfMiddleware,
  getSessionFromCtx,
  sessionMiddleware,
} from 'better-auth/api';
import { deleteSessionCookie } from 'better-auth/cookies';
import { z } from 'zod';
import { AUTH_ERROR } from '../auth.constants';
import { requestOrigin } from '../devices/session-hooks';
import { isImpersonated } from '../session-guards';
import { hashDeviceToken } from './device-token';
import {
  clearDeviceToken,
  clearDeviceTokenIfUnused,
  readDeviceToken,
  writeDeviceToken,
} from './known-device-cookie';
import { knownDeviceStore } from './known-device-store';
import { toKnownDeviceView } from './known-device-view';
import { TRUST_DEVICE_HEADER } from './known-devices.constants';

const STATUS_PATH = '/known-device/status';
const LIST_PATH = '/known-device/list';
const FORGET_ONE_PATH = '/known-device/forget-one';
const SIGN_OUT_AND_FORGET_PATH = '/known-device/forget';
const CLEAR_PATH = '/known-device/clear';
const PASSWORD_SIGN_IN_PATH = '/sign-in/email';
const GET_SESSION_PATH = '/get-session';
const CHANGE_PASSWORD_PATH = '/change-password';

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

/** Le front a-t-il demandé « Se souvenir de cet appareil » ? */
export function asksToTrust(ctx: GenericEndpointContext) {
  return ctx.headers?.get(TRUST_DEVICE_HEADER) === '1';
}

/** Ce navigateur est-il un appareil de confiance de ce compte ? */
export async function isTrustedHere(
  ctx: GenericEndpointContext,
  userId: string,
): Promise<boolean> {
  const token = await readDeviceToken(ctx);
  return (
    token !== null &&
    (await knownDeviceStore.findActive(userId, token)) !== null
  );
}

/**
 * Le navigateur devient (ou redevient, pour une nouvelle échéance) un
 * appareil de confiance du compte. Jamais pour une session « en tant que » :
 * l'administrateur ne doit pas pouvoir revenir plus tard sur le compte depuis
 * son propre navigateur.
 */
export async function trustThisDevice(
  ctx: GenericEndpointContext,
  session: { id: string; userId: string },
) {
  if (isImpersonated(session)) return;
  const token = await writeDeviceToken(ctx);
  await knownDeviceStore.remember(session.userId, token, requestOrigin(ctx));
  // La session vient d'être créée, avant le cookie : on la relie à l'appareil.
  await knownDeviceStore.linkSession(session.id, token);
}

/** Une visite d'un appareil de confiance repousse son échéance glissante (une fois par jour). */
async function touch(ctx: GenericEndpointContext, returned: unknown) {
  const userId = await userIdFromResponse(returned);
  const token = userId && (await readDeviceToken(ctx));
  if (!userId || !token) return;
  if (await knownDeviceStore.touch(userId, token)) await writeDeviceToken(ctx);
}

/** Seul le titulaire, depuis sa propre session, retire la confiance à ses appareils. */
function assertOwnSession(ctx: GenericEndpointContext) {
  const session = ctx.context.session;
  if (!session || isImpersonated(session.session)) {
    throw new APIError('FORBIDDEN', {
      code: AUTH_ERROR.KNOWN_DEVICES_NOT_ALLOWED,
      message: 'Seul le titulaire du compte gère ses appareils de confiance',
    });
  }
  return session;
}

/**
 * Plugin Better Auth : les appareils de confiance.
 *
 * Aucun appareil n'est de confiance par défaut. Un navigateur le devient
 * quand on s'y connecte avec email et mot de passe (puis le code reçu par
 * email, si `EMAIL_VERIFICATION` est activée : `sign-in-code/`) en cochant « Se souvenir de cet appareil » (en-tête
 * `x-trust-device`, retenu avec la demande de code) : un jeton aléatoire lui est
 * remis dans un cookie httpOnly signé, et seule son empreinte est gardée en
 * base. Il peut ensuite se reconnecter par simple adresse email
 * (`email-only.plugin.ts`) :
 * - pendant 30 jours sans usage au plus (échéance glissante) ;
 * - et 90 jours au total (échéance absolue) : il faut alors de nouveau le
 *   mot de passe.
 *
 * Le titulaire voit ses appareils de confiance et peut les oublier un à un ;
 * depuis la page de connexion, n'importe qui peut faire oublier le navigateur
 * qu'il a sous les yeux (« Ce n'est pas mon appareil »). Changer de mot de
 * passe (peut-être compromis) retire la confiance à tous les autres appareils.
 */
export const knownDevices = () =>
  ({
    id: 'known-devices',
    hooks: {
      after: [
        {
          matcher: (ctx) => ctx.path === PASSWORD_SIGN_IN_PATH,
          handler: createAuthMiddleware(async (ctx) => {
            const opened = ctx.context.newSession?.session;
            if (opened && asksToTrust(ctx)) await trustThisDevice(ctx, opened);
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
      /**
       * Ce navigateur est-il de confiance ? `isKnown` : pour au moins un
       * compte (sans dire lequel) ; `isTrusted` : pour le compte connecté.
       */
      knownDeviceStatus: createAuthEndpoint(
        STATUS_PATH,
        { method: 'GET' },
        async (ctx) => {
          const token = await readDeviceToken(ctx);
          if (!token) return ctx.json({ isKnown: false, isTrusted: false });
          const session = await getSessionFromCtx(ctx);
          const [isKnown, device] = await Promise.all([
            knownDeviceStore.isKnownAnywhere(token),
            session
              ? knownDeviceStore.findActive(session.user.id, token)
              : null,
          ]);
          return ctx.json({ isKnown, isTrusted: device !== null });
        },
      ),

      /** Les appareils de confiance du compte, celui-ci repéré. */
      listKnownDevices: createAuthEndpoint(
        LIST_PATH,
        { method: 'GET', use: [sessionMiddleware] },
        async (ctx) => {
          const { user } = ctx.context.session;
          const token = await readDeviceToken(ctx);
          const currentHash = token ? hashDeviceToken(token) : null;
          const devices = await knownDeviceStore.listFor(user.id);
          return ctx.json(
            devices.map((device) => toKnownDeviceView(device, currentHash)),
          );
        },
      ),

      /** Oublie un appareil de confiance du compte (celui-ci compris) ; la session reste ouverte. */
      forgetKnownDevice: createAuthEndpoint(
        FORGET_ONE_PATH,
        {
          method: 'POST',
          use: [formCsrfMiddleware, sessionMiddleware],
          body: z.object({ id: z.string().min(1).max(128) }),
        },
        async (ctx) => {
          const { user } = assertOwnSession(ctx);
          const forgottenHash = await knownDeviceStore.forgetById(
            user.id,
            ctx.body.id,
          );
          const token = await readDeviceToken(ctx);
          if (token && forgottenHash === hashDeviceToken(token)) {
            await clearDeviceTokenIfUnused(ctx, token);
          }
          // Déjà oublié (expiré, ailleurs) : le résultat est le même.
          return ctx.json({ ok: true });
        },
      ),

      /**
       * Se déconnecter en oubliant ce navigateur (appareil partagé ou
       * public). Le jeton reste s'il sert encore à un autre compte.
       */
      signOutAndForgetDevice: createAuthEndpoint(
        SIGN_OUT_AND_FORGET_PATH,
        { method: 'POST', use: [formCsrfMiddleware, sessionMiddleware] },
        async (ctx) => {
          const { session, user } = ctx.context.session;
          const token = await readDeviceToken(ctx);
          if (token) {
            await knownDeviceStore.forget(user.id, token);
            await clearDeviceTokenIfUnused(ctx, token);
          }
          await ctx.context.internalAdapter.deleteSession(session.token);
          deleteSessionCookie(ctx);
          return ctx.json({ ok: true });
        },
      ),

      /**
       * « Ce n'est pas mon appareil » : depuis la page de connexion, sans
       * session. Ce navigateur cesse d'être de confiance pour tous les
       * comptes. Seul le détenteur du cookie peut le demander, et la réponse
       * ne dit rien des comptes concernés.
       */
      clearKnownDevice: createAuthEndpoint(
        CLEAR_PATH,
        { method: 'POST', use: [formCsrfMiddleware] },
        async (ctx) => {
          const token = await readDeviceToken(ctx);
          if (token) await knownDeviceStore.forgetEverywhere(token);
          clearDeviceToken(ctx);
          return ctx.json({ ok: true });
        },
      ),
    },

    rateLimit: [
      {
        pathMatcher: (path) =>
          path === STATUS_PATH ||
          path === LIST_PATH ||
          path === FORGET_ONE_PATH ||
          path === SIGN_OUT_AND_FORGET_PATH ||
          path === CLEAR_PATH,
        window: 60,
        max: 30,
      },
    ],
  }) satisfies BetterAuthPlugin;
