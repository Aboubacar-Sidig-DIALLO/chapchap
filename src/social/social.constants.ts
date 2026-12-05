/** Limites — à garder synchronisées avec le front (`chat-nextjs/src/features/social/lib/config.ts`). */
export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_MAX_LENGTH = 50;
export const SEARCH_MAX_RESULTS = 20;

export const GROUP_NAME_MAX_LENGTH = 40;
/** Créateur compris. */
export const GROUP_MAX_MEMBERS = 50;
/** Taille maximale d'une photo de groupe (le client la réduit avant l'envoi). */
export const GROUP_PHOTO_MAX_SIZE = 2 * 1024 * 1024; // 2 Mo

/** Champs publics d'un utilisateur, à utiliser dans tous les `select` Prisma. */
export const PUBLIC_USER_SELECT = {
  id: true,
  name: true,
  image: true,
} as const;

/**
 * Groupe éphémère : il se dissout à la date choisie, entre 15 minutes et
 * 30 jours plus tard — de la soirée aux vacances.
 */
export const GROUP_LIFETIME_MIN_MS = 15 * 60 * 1000;
export const GROUP_LIFETIME_MAX_MS = 30 * 24 * 60 * 60 * 1000;
/** Fréquence du balayage qui dissout les groupes arrivés à échéance. */
export const GROUP_EXPIRY_SWEEP_MS = 30 * 1000;
/**
 * Amis de passage : leur lien finit à la date choisie, dans la même plage
 * que les groupes éphémères. Chacun en a au plus 20 à la fois, et tous deux
 * sont prévenus une heure avant la fin, pour choisir de le garder.
 */
export const MAX_TEMPORARY_FRIENDS = 20;
export const FRIENDSHIP_ENDING_NOTICE_MS = 60 * 60 * 1000;
/** Fréquence du balayage qui prévient puis dissout les liens de passage. */
export const FRIENDSHIP_EXPIRY_SWEEP_MS = 30 * 1000;
/** Fréquence du passage qui fait sonner les appels prévus : à quelques secondes près de l'heure dite. */
export const SCHEDULED_CALL_SWEEP_MS = 5 * 1000;
/** Le sujet d'un appel prévu, et ses détails — à garder synchronisés avec le front. */
export const CALL_TITLE_MAX_LENGTH = 60;
export const CALL_DESCRIPTION_MAX_LENGTH = 280;

/**
 * Présentation d'un groupe, choisie à sa création : quelques mots, et/ou un
 * court vocal — à garder synchronisés avec le front.
 */
export const GROUP_DESCRIPTION_MAX_LENGTH = 300;
export const GROUP_VOICE_DESCRIPTION_MIN_MS = 1000;
export const GROUP_VOICE_DESCRIPTION_MAX_MS = 60 * 1000;

/**
 * Mot joint à une demande d'ami : une ligne, ou un court vocal — à garder
 * synchronisés avec le front. Plus court qu'une présentation de groupe :
 * c'est un bonjour, pas une description.
 */
export const FRIEND_NOTE_MAX_LENGTH = 200;
export const FRIEND_NOTE_VOICE_MAX_MS = 30 * 1000;
