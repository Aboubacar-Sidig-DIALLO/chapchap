import { createHash, randomBytes } from 'node:crypto';
import {
  KNOWN_DEVICE_IDLE_SECONDS,
  KNOWN_DEVICE_MAX_AGE_SECONDS,
  KNOWN_DEVICE_TOKEN_BYTES,
  KNOWN_DEVICE_TOUCH_INTERVAL_SECONDS,
} from './known-devices.constants';

/** Un nouveau jeton d'appareil, à remettre au navigateur (jamais gardé en clair). */
export function newDeviceToken(): string {
  return randomBytes(KNOWN_DEVICE_TOKEN_BYTES).toString('base64url');
}

/** Seule l'empreinte est en base : une fuite ne permettrait pas de se faire passer pour l'appareil. */
export function hashDeviceToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function secondsBefore(now: Date, seconds: number): Date {
  return new Date(now.getTime() - seconds * 1000);
}

/** En deçà, l'appareil est resté trop longtemps sans servir : il n'est plus reconnu. */
export function staleBefore(now = new Date()): Date {
  return secondsBefore(now, KNOWN_DEVICE_IDLE_SECONDS);
}

/** En deçà, l'échéance glissante de l'appareil peut être repoussée par une simple visite. */
export function touchedBefore(now = new Date()): Date {
  return secondsBefore(now, KNOWN_DEVICE_TOUCH_INTERVAL_SECONDS);
}

/** Échéance absolue d'une confiance accordée maintenant. */
export function trustExpiresAt(now = new Date()): Date {
  return new Date(now.getTime() + KNOWN_DEVICE_MAX_AGE_SECONDS * 1000);
}
