/** Réactions proposées sur un message — à garder synchronisé avec le client (`lib/config.ts`). */
export const REACTION_EMOJIS = ['❤️', '😂', '🔥', '👏', '😮', '🙏'] as const;

export type ReactionEmoji = (typeof REACTION_EMOJIS)[number];

export function isReactionEmoji(value: unknown): value is ReactionEmoji {
  return REACTION_EMOJIS.includes(value as ReactionEmoji);
}

/**
 * Réactions qu'un participant peut poser sur les moments d'un même vocal :
 * assez pour annoter un long vocal, pas de quoi le noyer (ni la diffusion).
 * À garder synchronisé avec le client (`lib/config.ts`).
 */
export const MAX_MOMENT_REACTIONS = 12;

/**
 * Ce qu'il reste à vivre à un message une fois vu : son compte à rebours ne
 * part, pour chaque destinataire, qu'au moment où il le voit à l'écran.
 * Application de l'instant : rien n'est conservé au-delà (ni en mémoire, ni
 * sur disque, ni en base). À garder synchronisé avec le client
 * (`features/chat/lib/config.ts`).
 */
export const MESSAGE_TTL_MS = 60 * 60 * 1000;

/**
 * Limite de garde d'un message qu'un destinataire n'a pas encore vu (absent
 * depuis longtemps) : il l'attend, mais pas indéfiniment. À garder
 * synchronisé avec le client (`features/chat/lib/config.ts`).
 */
export const UNSEEN_MESSAGE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Fréquence du ménage des messages et fichiers expirés. */
export const CLEANUP_INTERVAL_MS = 60 * 1000;
