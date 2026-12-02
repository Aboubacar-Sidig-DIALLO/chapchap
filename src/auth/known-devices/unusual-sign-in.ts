import { deviceLabel } from '../device-label';

/** D'où vient une connexion : le navigateur, et la ville si elle est connue. */
export interface SignInOrigin {
  userAgent: string | null;
  location: string | null;
}

function sameCity(a: string, b: string) {
  return a.localeCompare(b, 'fr', { sensitivity: 'base' }) === 0;
}

/**
 * Connexion par email seul inhabituelle : un autre navigateur que celui mis
 * en confiance (même cookie, autre logiciel : il a sans doute été copié), ou
 * une autre ville. Une ville inconnue d'un côté ne prouve rien.
 */
export function isUnusualSignIn(
  trusted: SignInOrigin,
  current: SignInOrigin,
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
