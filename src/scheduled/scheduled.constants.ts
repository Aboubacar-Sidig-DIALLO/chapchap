/**
 * Limites de l'envoi programmé — à garder synchronisées avec le client
 * (`features/scheduled/lib/schedule-time.ts`).
 */

/** Au plus tôt dans une minute : en deçà, autant envoyer tout de suite. */
export const MIN_SCHEDULE_DELAY_MS = 60 * 1000;

/** Au plus tard dans sept jours : un message ne patiente pas indéfiniment en mémoire. */
export const MAX_SCHEDULE_DELAY_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Tolérance sur l'horloge du client (et le temps de l'aller-retour) : un
 * créneau choisi « dans une minute » reste accepté s'il arrive un peu juste.
 */
export const SCHEDULE_CLOCK_TOLERANCE_MS = 15 * 1000;

/** Messages en attente par utilisateur, toutes conversations confondues. */
export const MAX_SCHEDULED_PER_USER = 20;
