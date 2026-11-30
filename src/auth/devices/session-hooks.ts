import type { BetterAuthOptions } from 'better-auth';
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

/**
 * Une session est un appareil connecté (« iPhone · Paris · il y a 2 min ») :
 * on note où et quand elle commence, et sa suppression — déconnexion,
 * « Déconnecter » depuis un autre appareil, compte suspendu — ferme aussitôt
 * ses connexions temps réel.
 */
export const sessionHooks: SessionHooks = {
  create: {
    before: (session, context) =>
      Promise.resolve({
        data: {
          ...session,
          lastActiveAt: new Date(),
          location: GEO_CITY_HEADER
            ? cityFrom(context?.request?.headers.get(GEO_CITY_HEADER))
            : null,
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
