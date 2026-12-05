import {
  GROUP_LIFETIME_MAX_MS,
  GROUP_LIFETIME_MIN_MS,
} from './social.constants';

/**
 * La raison pour laquelle un groupe éphémère (ou un lien de passage, avec
 * son propre `tooLong`) ne peut pas finir à `expiresAt`, ou `null` si la
 * date convient (entre 15 minutes et 30 jours plus tard).
 */
export function lifetimeError(
  expiresAt: Date,
  now = Date.now(),
  tooLong = 'Un groupe éphémère dure au plus 30 jours',
): string | null {
  const lifetime = expiresAt.getTime() - now;
  if (Number.isNaN(lifetime)) return 'Date de fin invalide';
  if (lifetime < GROUP_LIFETIME_MIN_MS) {
    return 'Choisissez une fin au moins 15 minutes plus tard';
  }
  if (lifetime > GROUP_LIFETIME_MAX_MS) return tooLong;
  return null;
}
