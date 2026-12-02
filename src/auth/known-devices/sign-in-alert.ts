import { CLIENT_ORIGIN } from '../../config';
import { mailer } from '../../mail/mailer';
import { newSignInAlertEmail } from '../../mail/templates/auth-emails';
import { deviceLabel } from '../device-label';
import type { DeviceOrigin } from './known-device-store';

/**
 * Ancre de la section « Appareils de confiance » du profil — à garder
 * synchronisée avec le front (`TRUSTED_DEVICES_ANCHOR`).
 */
const MANAGE_DEVICES_URL = `${CLIENT_ORIGIN}/profil#appareils-de-confiance`;

function sameCity(a: string, b: string) {
  return a.localeCompare(b, 'fr', { sensitivity: 'base' }) === 0;
}

/**
 * Connexion par email seul inhabituelle : un autre navigateur que celui mis
 * en confiance (même cookie, autre logiciel : il a sans doute été copié), ou
 * une autre ville. Une ville inconnue d'un côté ne prouve rien.
 */
export function isUnusualSignIn(
  trusted: DeviceOrigin,
  current: DeviceOrigin,
): boolean {
  if (deviceLabel(trusted.userAgent) !== deviceLabel(current.userAgent)) {
    return true;
  }
  return Boolean(
    trusted.location &&
    current.location &&
    !sameCity(trusted.location, current.location),
  );
}

/** Prévient le titulaire, par email, d'une connexion inhabituelle à son compte. */
export function alertUnusualSignIn(
  user: { email: string; name: string },
  current: DeviceOrigin,
) {
  mailer.sendInBackground(
    newSignInAlertEmail({
      email: user.email,
      name: user.name,
      device: deviceLabel(current.userAgent),
      location: current.location,
      at: new Date(),
      manageUrl: MANAGE_DEVICES_URL,
    }),
  );
}
