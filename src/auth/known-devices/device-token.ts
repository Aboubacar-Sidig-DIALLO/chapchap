import { createHash, randomBytes } from 'node:crypto';
import {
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

/** En deçà, l'appareil est resté trop longtemps sans servir : il n'est plus reconnu. */
export function staleBefore(now = new Date()): Date {
  return new Date(now.getTime() - KNOWN_DEVICE_MAX_AGE_SECONDS * 1000);
}

/** En deçà, l'échéance de l'appareil peut être repoussée par une simple visite. */
export function touchedBefore(now = new Date()): Date {
  return new Date(now.getTime() - KNOWN_DEVICE_TOUCH_INTERVAL_SECONDS * 1000);
}
