/**
 * Connexion d'un ordinateur par QR code, validée sur le téléphone. Des délais
 * courts à chaque étape : un code qui traîne ne sert à rien à personne.
 * À garder synchronisé avec le front (`features/auth/lib/qr-login.ts`).
 */

/** Un QR code vaut 30 secondes ; l'ordinateur en affiche un nouveau avant. */
export const QR_LOGIN_TTL_MS = 30_000;

/** Scanné : le temps de lire, puis de confirmer sur le téléphone. */
export const QR_LOGIN_CONFIRM_MS = 60_000;

/**
 * Confirmé (ou refusé) : l'ordinateur, qui interroge toutes les secondes et
 * demie, a quelques secondes pour l'apprendre (et ouvrir sa session).
 */
export const QR_LOGIN_SETTLE_MS = 15_000;

/** Aléa du code et du secret (256 bits) : 43 caractères en base64url. */
export const QR_LOGIN_TOKEN_BYTES = 32;

/** Forme d'un code ou d'un secret. */
export const QR_LOGIN_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/**
 * Demandes en cours, au plus : la page de connexion est publique, ce plafond
 * borne la mémoire (en plus de la limitation de débit par adresse IP).
 */
export const QR_LOGIN_MAX_PENDING = 10_000;
