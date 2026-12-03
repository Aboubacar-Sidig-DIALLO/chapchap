/**
 * Taille maximale d'une photo de profil reçue — à garder synchronisée avec le
 * front (`chat-nextjs/src/features/profile/lib/profile-photo.ts`), qui la
 * recadre et la réduit avant l'envoi : elle pèse en pratique bien moins.
 */
export const PROFILE_PHOTO_MAX_SIZE = 2 * 1024 * 1024; // 2 Mo

/** Préfixe de l'adresse publique d'une photo de profil (champ `User.image`). */
export const PROFILE_PHOTO_PATH = '/profile-photos/';
