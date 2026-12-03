/**
 * Appel éclair : un appel dont la durée est choisie avant de le lancer, avec
 * un minuteur visible de tous, et qui se termine tout seul. Pour un point
 * rapide, sans qu'il s'éternise — à garder synchronisé avec le front
 * (`chat-nextjs/src/features/call/lib/flash-call.ts`).
 */

/** Durée la plus courte (minutes). */
export const FLASH_CALL_MIN_MINUTES = 1;
/** Durée la plus longue (minutes) : au-delà, ce n'est plus un point rapide. */
export const FLASH_CALL_MAX_MINUTES = 60;

/**
 * Durée demandée (en minutes, nombre entier) : en millisecondes ; `null` pour
 * un appel ordinaire (rien demandé) ; `'invalid'` hors des bornes.
 */
export function parseFlashMinutes(value: unknown): number | null | 'invalid' {
  if (value === undefined || value === null) return null;
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < FLASH_CALL_MIN_MINUTES ||
    value > FLASH_CALL_MAX_MINUTES
  ) {
    return 'invalid';
  }
  return value * 60_000;
}

/** Une demande d'entrée dans l'appel : `{ audio, video, flashMinutes? }`. */
export function flashMinutesOf(payload: unknown): unknown {
  return (payload as { flashMinutes?: unknown } | null)?.flashMinutes;
}
