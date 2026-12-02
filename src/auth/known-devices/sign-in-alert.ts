import { CLIENT_ORIGIN } from '../../config';
import { mailer } from '../../mail/mailer';
import { newSignInAlertEmail } from '../../mail/templates/auth-emails';
import { deviceLabel } from '../device-label';
import type { SignInOrigin } from './unusual-sign-in';

export { isUnusualSignIn } from './unusual-sign-in';

/**
 * Ancre de la section « Appareils de confiance » du profil — à garder
 * synchronisée avec le front (`TRUSTED_DEVICES_ANCHOR`).
 */
const MANAGE_DEVICES_URL = `${CLIENT_ORIGIN}/profil#appareils-de-confiance`;

/**
 * Prévient le titulaire, par email, d'une connexion inhabituelle à son
 * compte — sous les plafonds d'envoi : une rafale de connexions ne devient
 * pas une rafale d'emails.
 */
export async function alertUnusualSignIn(
  user: { email: string; name: string },
  current: SignInOrigin,
  ip: string | null,
) {
  await mailer.sendWithinQuota(
    newSignInAlertEmail({
      email: user.email,
      name: user.name,
      device: deviceLabel(current.userAgent),
      location: current.location,
      at: new Date(),
      manageUrl: MANAGE_DEVICES_URL,
    }),
    { recipient: user.email, ip },
  );
}
