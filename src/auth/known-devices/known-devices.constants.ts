/** Cookie (httpOnly, signé) où le navigateur garde son jeton d'appareil de confiance. */
export const KNOWN_DEVICE_COOKIE = 'known_device';

/**
 * Un appareil inutilisé pendant 6 mois n'est plus reconnu : le mot de passe
 * y sera de nouveau demandé. Chaque connexion, et chaque visite (au plus une
 * fois par jour), repousse l'échéance.
 */
export const KNOWN_DEVICE_MAX_AGE_SECONDS = 180 * 24 * 60 * 60;

/** Une visite ne repousse l'échéance qu'une fois par jour : pas d'écriture à chaque requête. */
export const KNOWN_DEVICE_TOUCH_INTERVAL_SECONDS = 24 * 60 * 60;

/** Octets aléatoires du jeton : impossible à deviner. */
export const KNOWN_DEVICE_TOKEN_BYTES = 32;
