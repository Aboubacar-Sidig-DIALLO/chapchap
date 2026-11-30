/**
 * Durée de vie d'une invitation : une minute, puis elle disparaît, comme
 * les messages. À garder synchronisée avec le front
 * (`chat-nextjs/src/features/invites/lib/config.ts`).
 */
export const INVITE_TTL_MS = 60 * 1000;

/**
 * Aléa du jeton (192 bits) : impossible à deviner, même en essayant en
 * masse ; 32 caractères une fois encodé en base64url.
 */
export const INVITE_TOKEN_BYTES = 24;

/** Forme d'un jeton (base64url, 32 caractères). */
export const INVITE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32}$/;

/**
 * Mot vocal d'une invitation : quelques secondes, pas un message. À garder
 * synchronisé avec le front (`chat-nextjs/src/features/invites/lib/config.ts`).
 */
export const INVITE_VOICE_MAX_MS = 15 * 1000;
export const INVITE_VOICE_MIN_MS = 500;

/**
 * Le mot vocal reste attaché aux invitations de son auteur (lien renouvelé
 * compris) pendant ce délai, puis disparaît avec son fichier.
 */
export const INVITE_VOICE_TTL_MS = 30 * 60 * 1000;
