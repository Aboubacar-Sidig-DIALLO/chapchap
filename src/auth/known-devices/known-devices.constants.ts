/** Cookie (httpOnly, signé) où le navigateur garde son jeton d'appareil de confiance. */
export const KNOWN_DEVICE_COOKIE = 'known_device';

/**
 * En-tête par lequel le front demande « Se souvenir de cet appareil » lors
 * d'une connexion par mot de passe. Sans lui, aucun appareil ne devient de
 * confiance : c'est un choix, jamais un effet de bord.
 */
export const TRUST_DEVICE_HEADER = 'x-trust-device';

/**
 * Un appareil inutilisé pendant 30 jours n'est plus reconnu. Chaque visite
 * (au plus une fois par jour) repousse cette échéance glissante.
 */
export const KNOWN_DEVICE_IDLE_SECONDS = 30 * 24 * 60 * 60;

/**
 * Au bout de 90 jours, l'appareil cesse d'être de confiance, même utilisé
 * chaque jour : seul le mot de passe, saisi de nouveau, renouvelle la
 * confiance. Un cookie volé ne vaut donc jamais indéfiniment.
 */
export const KNOWN_DEVICE_MAX_AGE_SECONDS = 90 * 24 * 60 * 60;

/** Une visite ne repousse l'échéance glissante qu'une fois par jour : pas d'écriture à chaque requête. */
export const KNOWN_DEVICE_TOUCH_INTERVAL_SECONDS = 24 * 60 * 60;

/** Octets aléatoires du jeton : impossible à deviner. */
export const KNOWN_DEVICE_TOKEN_BYTES = 32;
