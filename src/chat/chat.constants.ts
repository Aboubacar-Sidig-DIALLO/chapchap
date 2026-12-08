/** Une réaction : un emoji Unicode, suggéré ou choisi librement dans le sélecteur. */
export type ReactionEmoji = string;

/**
 * Après l'envoi d'un vocal (ou de son dernier complément), le délai pendant
 * lequel son auteur peut commencer à le compléter. Même valeur que le client
 * (`voice-dock.tsx`).
 */
export const EXTEND_VOICE_WINDOW_MS = 10_000;

/**
 * Marge, en plus de la fenêtre et du temps enregistré, pour assembler les
 * deux vocaux et envoyer le fichier (réseau lent compris).
 */
export const EXTEND_VOICE_GRACE_MS = 30_000;

/** Longueur maximale d'un emoji (séquences ZWJ comprises) : garde-fou anti-abus. */
const MAX_REACTION_EMOJI_LENGTH = 32;

/** Ce qui fait d'un graphème un emoji : pictogramme, drapeau ou touche (1️⃣). */
const EMOJI_MARK = /\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u;

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/**
 * Un seul emoji, et rien d'autre : ni texte autour (« a😂b »), ni plusieurs
 * emojis. Même règle que le client (`features/chat/lib/config.ts`), qui
 * propose tout le catalogue : ce qu'il accepte, le serveur l'accepte aussi.
 */
export function isReactionEmoji(value: unknown): value is ReactionEmoji {
  if (typeof value !== 'string') return false;
  if (value.length === 0 || value.length > MAX_REACTION_EMOJI_LENGTH) {
    return false;
  }
  const [first, second] = graphemes.segment(value);
  return second === undefined && EMOJI_MARK.test(first.segment);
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
