import type { BetterAuthPlugin, GenericEndpointContext } from 'better-auth';
import {
  APIError,
  createAuthEndpoint,
  formCsrfMiddleware,
  sessionMiddleware,
} from 'better-auth/api';
import { z } from 'zod';
import { AUTH_ERROR } from '../auth.constants';
import { describeDevice, type DeviceKind } from '../device-label';
import { readDeviceToken } from '../known-devices/known-device-cookie';
import { knownDeviceStore } from '../known-devices/known-device-store';
import { sessionActivity } from '../session-activity';
import { isImpersonated } from '../session-guards';

const LIST_PATH = '/devices/list';
const REVOKE_PATH = '/devices/revoke';
const REVOKE_OTHERS_PATH = '/devices/revoke-others';

/** Une session telle que la base la garde (champs utiles ici). */
interface StoredSession {
  id: string;
  token: string;
  userAgent?: string | null;
  expiresAt: Date;
  createdAt: Date;
  lastActiveAt?: Date | null;
  location?: string | null;
  impersonatedBy?: string | null;
  /** Empreinte du jeton d'appareil de confiance du navigateur (`session-hooks.ts`). */
  deviceTokenHash?: string | null;
}

/** Ce que l'utilisateur voit d'un appareil : jamais son jeton, ni son adresse IP. */
export interface DeviceView {
  id: string;
  kind: DeviceKind;
  /** « iPhone », « Chrome · Windows » */
  label: string;
  /** Ville approximative à la connexion, si connue. */
  location: string | null;
  /** Date ISO 8601 de la dernière activité. */
  lastActiveAt: string;
  /** L'appareil d'où l'on regarde. */
  isCurrent: boolean;
  /** Une connexion temps réel est ouverte en ce moment. */
  isOnline: boolean;
  /** Appareil de confiance : l'adresse seule y suffit pour revenir. */
  isTrusted: boolean;
}

/**
 * Les sessions encore valables de l'utilisateur, celles ouvertes « en tant
 * que » par un administrateur exceptées (elles ne sont pas les siennes, et
 * s'éteignent seules en 30 minutes).
 */
async function liveSessionsOf(ctx: GenericEndpointContext, userId: string) {
  const sessions = (await ctx.context.internalAdapter.listSessions(
    userId,
  )) as StoredSession[];
  const now = Date.now();
  return sessions.filter(
    (session) => session.expiresAt.getTime() > now && !isImpersonated(session),
  );
}

/** Les empreintes des appareils encore de confiance du compte. */
async function trustedHashesOf(userId: string) {
  const devices = await knownDeviceStore.listFor(userId);
  return new Set(devices.map((device) => device.tokenHash));
}

function toView(
  session: StoredSession,
  currentId: string,
  trustedHashes: Set<string>,
): DeviceView {
  const { kind, label } = describeDevice(session.userAgent);
  return {
    id: session.id,
    kind,
    label,
    location: session.location ?? null,
    lastActiveAt: (session.lastActiveAt ?? session.createdAt).toISOString(),
    isCurrent: session.id === currentId,
    isOnline: sessionActivity.isOnline(session.id),
    isTrusted: Boolean(
      session.deviceTokenHash && trustedHashes.has(session.deviceTokenHash),
    ),
  };
}

/** Cet appareil d'abord, puis ceux en ligne, puis du plus récent au plus ancien. */
function byRelevance(a: DeviceView, b: DeviceView) {
  return (
    Number(b.isCurrent) - Number(a.isCurrent) ||
    Number(b.isOnline) - Number(a.isOnline) ||
    b.lastActiveAt.localeCompare(a.lastActiveAt)
  );
}

/** Seul l'utilisateur lui-même déconnecte ses appareils (pas une session « en tant que »). */
function assertOwnSession(ctx: GenericEndpointContext) {
  const session = ctx.context.session;
  if (!session || isImpersonated(session.session)) {
    throw new APIError('FORBIDDEN', {
      code: AUTH_ERROR.DEVICES_NOT_ALLOWED,
      message: 'Seul le titulaire du compte peut déconnecter ses appareils',
    });
  }
  return session;
}

/**
 * Plugin Better Auth : « Mes appareils connectés ». Chaque session est un
 * appareil ; l'utilisateur les voit (« iPhone · Paris · il y a 2 min ») et
 * peut en déconnecter un, ou tous les autres d'un coup — par exemple après
 * un téléphone perdu. Un appareil déconnecté ainsi cesse d'être de confiance
 * (`known-devices/`, par l'empreinte de son jeton, quelle que soit la façon
 * dont la session a été ouverte) : l'adresse email ne suffit plus pour y revenir.
 *
 * La suppression passe par Better Auth (`deleteSession`) : la session cesse
 * aussitôt de valoir (pas de cache de session), ses connexions temps réel se
 * ferment (`session-hooks.ts`) et ses notifications push s'arrêtent (leur
 * abonnement disparaît avec elle). Les jetons de session ne quittent jamais
 * le serveur : le client ne manipule que des identifiants.
 */
export const devices = () =>
  ({
    id: 'devices',
    endpoints: {
      listDevices: createAuthEndpoint(
        LIST_PATH,
        { method: 'GET', use: [sessionMiddleware] },
        async (ctx) => {
          const { session, user } = ctx.context.session;
          const [sessions, trustedHashes] = await Promise.all([
            liveSessionsOf(ctx, user.id),
            trustedHashesOf(user.id),
          ]);
          return ctx.json(
            sessions
              .map((item) => toView(item, session.id, trustedHashes))
              .sort(byRelevance),
          );
        },
      ),

      /** Déconnecte un autre appareil (pour celui-ci : « Se déconnecter »). */
      revokeDevice: createAuthEndpoint(
        REVOKE_PATH,
        {
          method: 'POST',
          use: [formCsrfMiddleware, sessionMiddleware],
          body: z.object({ id: z.string().min(1).max(128) }),
        },
        async (ctx) => {
          const { session, user } = assertOwnSession(ctx);
          if (ctx.body.id === session.id) {
            throw new APIError('BAD_REQUEST', {
              code: AUTH_ERROR.DEVICE_IS_CURRENT,
              message: 'C’est cet appareil : utilisez « Se déconnecter »',
            });
          }
          // Cherchée parmi les siennes : on ne déconnecte jamais l'appareil d'un autre.
          const target = (await liveSessionsOf(ctx, user.id)).find(
            (item) => item.id === ctx.body.id,
          );
          if (target) {
            await ctx.context.internalAdapter.deleteSession(target.token);
            // Le navigateur de cette session cesse aussi d'être de confiance.
            await knownDeviceStore.forgetByHash(
              user.id,
              target.deviceTokenHash,
            );
          }
          // Déjà partie (expirée, déconnectée ailleurs) : le résultat est le même.
          return ctx.json({ ok: true });
        },
      ),

      /** Déconnecte tous les autres appareils ; celui-ci reste connecté. */
      revokeOtherDevices: createAuthEndpoint(
        REVOKE_OTHERS_PATH,
        { method: 'POST', use: [formCsrfMiddleware, sessionMiddleware] },
        async (ctx) => {
          const { session, user } = assertOwnSession(ctx);
          const others = (await liveSessionsOf(ctx, user.id)).filter(
            (item) => item.id !== session.id,
          );
          // Une à une : chaque suppression ferme les connexions de son appareil.
          for (const other of others) {
            await ctx.context.internalAdapter.deleteSession(other.token);
          }
          // Y compris ceux déjà déconnectés : seul celui-ci reste de confiance.
          await knownDeviceStore.forgetAllExcept(
            user.id,
            await readDeviceToken(ctx),
          );
          return ctx.json({ count: others.length });
        },
      ),
    },

    rateLimit: [
      {
        pathMatcher: (path) =>
          path === REVOKE_PATH || path === REVOKE_OTHERS_PATH,
        window: 60,
        max: 20,
      },
    ],
  }) satisfies BetterAuthPlugin;
