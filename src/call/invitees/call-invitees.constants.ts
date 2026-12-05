/**
 * Une invitation à rejoindre un appel entre amis cesse de sonner / d'être
 * réclamable au bout de ce délai (et, de toute façon, à la fin de l'appel).
 */
export const CALL_INVITE_TTL_MS = 60_000;

/** Aléa des jetons d'invitation : 192 bits, 32 caractères en base64url. */
export const CALL_INVITE_TOKEN_BYTES = 24;
export const CALL_INVITE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32}$/;

/** Espace Socket.io des invités d'un appel entre amis (comptes connectés). */
export const CALL_INVITEES_NAMESPACE = '/call-invitees';

/** Au plus autant d'invités simultanés (hors les deux amis d'origine). */
export const MAX_CALL_INVITEES = 6;

/** Préfixe des salles d’appel éphémères à plusieurs, sans conversation. */
export const ADHOC_CALL_KEY_PREFIX = 'adhoc:';

/** Clé d’un appel lancé à plusieurs amis d’un coup, sans groupe ni fil. */
export function isAdhocCallKey(key: string): boolean {
  return key.startsWith(ADHOC_CALL_KEY_PREFIX);
}
