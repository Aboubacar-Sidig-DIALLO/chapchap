/** Cookie (httpOnly, signé) qui relie le navigateur à sa demande de code en cours. */
export const SIGN_IN_CODE_COOKIE = 'sign_in_code';

/** Un code de 6 chiffres : à saisir, pas à deviner (5 essais, 10 minutes). */
export const SIGN_IN_CODE_LENGTH = 6;
export const SIGN_IN_CODE_TTL_SECONDS = 10 * 60;
export const SIGN_IN_CODE_MAX_ATTEMPTS = 5;
// Le délai avant de redemander un code n'est pas fixe : il suit les plafonds
// d'envoi (`src/mail/mail-quota.policy.ts`), de plus en plus long.

/** Préfixe des demandes de code dans la table `verification` de Better Auth. */
export const SIGN_IN_CODE_IDENTIFIER_PREFIX = 'sign-in-code:';
