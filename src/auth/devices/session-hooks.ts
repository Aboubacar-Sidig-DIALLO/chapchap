import type { BetterAuthOptions, GenericEndpointContext } from 'better-auth';
import { CLIENT_IP_HEADER } from '../client-ip';
import { hashDeviceToken } from '../known-devices/device-token';
import { readDeviceToken } from '../known-devices/known-device-cookie';
import { sessionActivity } from '../session-activity';

type SessionHooks = NonNullable<
  NonNullable<BetterAuthOptions['databaseHooks']>['session']
>;

/**
 * En-tête où un proxy de confiance dépose la ville du client (Cloudflare :
 * `cf-ipcity` ; Vercel : `x-vercel-ip-city`). Sans lui, aucune ville : le
 * serveur ne géolocalise rien lui-même, et l'adresse IP n'est jamais montrée.
 */
const GEO_CITY_HEADER = process.env.GEO_CITY_HEADER?.trim().toLowerCase();

const MAX_LOCATION_LENGTH = 64;

/** La ville telle que le proxy la donne (parfois encodée pour l'URL), nettoyée. */
export function cityFrom(value: string | null | undefined): string | null {
  if (!value) return null;
  let city = value;
  try {
    city = decodeURIComponent(value);
  } catch {
    // Déjà en clair.
  }
  city = city.trim().slice(0, MAX_LOCATION_LENGTH);
  return city || null;
}

/** En-têtes de la requête en cours, appel HTTP ou appel interne. */
function headersOf(ctx: GenericEndpointContext | null | undefined) {
  return ctx?.headers ?? ctx?.request?.headers;
}

/**
 * D'où vient la requête, tel qu'on peut le montrer à son titulaire : le
 * navigateur (`User-Agent`) et la ville donnée par le proxy de confiance.
 */
export function requestOrigin(ctx: GenericEndpointContext | null | undefined) {
  const headers = headersOf(ctx);
  return {
    userAgent: headers?.get('user-agent') ?? null,
    location: GEO_CITY_HEADER ? cityFrom(headers?.get(GEO_CITY_HEADER)) : null,
  };
}

/**
 * L'adresse IP du client, déposée par le serveur lui-même (`client-ip.ts`),
 * jamais par le navigateur. `null` pour un appel interne.
 */
export function requestIp(ctx: GenericEndpointContext | null | undefined) {
  return headersOf(ctx)?.get(CLIENT_IP_HEADER) ?? null;
}

/** L'empreinte du jeton d'appareil de confiance du navigateur, s'il en porte un. */
async function deviceTokenHashOf(ctx: GenericEndpointContext | null) {
  if (!ctx) return null;
  const token = await readDeviceToken(ctx);
  return token ? hashDeviceToken(token) : null;
}

/**
 * Une session est un appareil connecté (« iPhone · Paris · il y a 2 min ») :
 * on note où et quand elle commence, et de quel appareil de confiance elle
 * vient — la déconnecter à distance l'oubliera aussi. Sa suppression
 * (déconnexion, « Déconnecter » depuis un autre appareil, compte suspendu)
 * ferme aussitôt ses connexions temps réel.
 */
export const sessionHooks: SessionHooks = {
  create: {
    before: async (session, context) => ({
      data: {
        ...session,
        lastActiveAt: new Date(),
        location: requestOrigin(context).location,
        deviceTokenHash: await deviceTokenHashOf(context),
      },
    }),
  },
  delete: {
    after: (session) => {
      sessionActivity.end(session.id);
      return Promise.resolve();
    },
  },
};
