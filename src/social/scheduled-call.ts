import {
  MIN_SCHEDULE_DELAY_MS,
  SCHEDULE_CLOCK_TOLERANCE_MS,
} from '../scheduled/scheduled.constants';

/**
 * Un appel se prévoit librement, jusqu'à un an à l'avance — à garder
 * synchronisé avec le client (`features/social/lib/scheduled-call.ts`).
 * La borne n'est là que pour écarter les dates absurdes.
 */
export const MAX_CALL_DELAY_MS = 366 * 24 * 60 * 60 * 1000;

/**
 * La raison pour laquelle un appel ne peut pas être prévu à `at`, ou `null` :
 * au plus tôt dans une minute (à l'horloge du téléphone près), comme l'envoi
 * programmé, et au plus tard dans un an.
 */
export function scheduledCallError(at: Date, now = Date.now()): string | null {
  const delay = at.getTime() - now;
  if (Number.isNaN(delay)) return 'Heure d’appel invalide';
  if (delay < MIN_SCHEDULE_DELAY_MS - SCHEDULE_CLOCK_TOLERANCE_MS) {
    return 'Prévoyez l’appel au moins une minute plus tard';
  }
  if (delay > MAX_CALL_DELAY_MS) {
    return 'Prévoyez l’appel dans l’année qui vient';
  }
  return null;
}
