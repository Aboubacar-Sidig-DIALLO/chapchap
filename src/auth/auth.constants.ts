/** Longueur maximale d'un nom ou pseudo — à garder synchronisée avec le front (`chat-nextjs/src/features/auth/lib/validation.ts`). */
export const MAX_NAME_LENGTH = 32;

/** Une session reste ouverte 30 jours, prolongée au plus une fois par jour. */
export const SESSION_EXPIRES_IN_SECONDS = 30 * 24 * 60 * 60;
export const SESSION_UPDATE_AGE_SECONDS = 24 * 60 * 60;

/** Tentatives d'inscription / connexion autorisées par adresse IP et par minute. */
export const AUTH_RATE_LIMIT_PER_MINUTE = 5;

/**
 * Mots de passe de tous les comptes — à garder synchronisés avec le front
 * (`chap-client/src/features/auth/lib/password.ts`).
 */
export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;

/** Une session « en tant que » ouverte par un administrateur dure 30 minutes. */
export const IMPERSONATION_SESSION_SECONDS = 30 * 60;

/** Codes d'erreur métier renvoyés au front, qui les traduit. */
export const AUTH_ERROR = {
  NAME_REQUIRED: 'NAME_REQUIRED',
  NAME_TOO_LONG: 'NAME_TOO_LONG',
  INVALID_EMAIL: 'INVALID_EMAIL',
  ACCOUNT_EXISTS: 'ACCOUNT_EXISTS',
  /**
   * Connexion par email seul : cet appareil n'a jamais servi à se connecter à
   * ce compte avec son mot de passe. Même réponse que l'adresse existe ou non.
   */
  DEVICE_NOT_RECOGNIZED: 'DEVICE_NOT_RECOGNIZED',
  EMAIL_UNCHANGED: 'EMAIL_UNCHANGED',
  /** Compte sans mot de passe : l'adresse tapée pour confirmer n'est pas la sienne. */
  EMAIL_MISMATCH: 'EMAIL_MISMATCH',
  /** Administration : un administrateur ne change pas son propre rôle. */
  CANNOT_CHANGE_OWN_ROLE: 'CANNOT_CHANGE_OWN_ROLE',
  /** Connexion par email seul d'un administrateur : son mot de passe est requis. */
  PASSWORD_REQUIRED: 'PASSWORD_REQUIRED',
  /** Administration : un administrateur doit avoir un mot de passe. */
  ADMIN_PASSWORD_REQUIRED: 'ADMIN_PASSWORD_REQUIRED',
  /** Administration : un compte se crée avec son mot de passe. */
  ACCOUNT_PASSWORD_REQUIRED: 'ACCOUNT_PASSWORD_REQUIRED',
  /** Mêmes codes que Better Auth : adresse inconnue ou mot de passe faux, sans distinction. */
  INVALID_EMAIL_OR_PASSWORD: 'INVALID_EMAIL_OR_PASSWORD',
  /** Mot de passe du compte faux (confirmation d'une action sensible). */
  INVALID_PASSWORD: 'INVALID_PASSWORD',
  PASSWORD_TOO_SHORT: 'PASSWORD_TOO_SHORT',
  PASSWORD_TOO_LONG: 'PASSWORD_TOO_LONG',
  /** Le compte a déjà un mot de passe : il se change, avec l'actuel. */
  PASSWORD_ALREADY_SET: 'PASSWORD_ALREADY_SET',
  /** Une session « en tant que » ne touche pas au mot de passe du compte. */
  PASSWORD_NOT_ALLOWED: 'PASSWORD_NOT_ALLOWED',
  /** Connexion par QR code : code expiré, déjà utilisé ou inconnu. */
  QR_LOGIN_EXPIRED: 'QR_LOGIN_EXPIRED',
  /** Connexion par QR code : un autre téléphone est déjà en train de le confirmer. */
  QR_LOGIN_TAKEN: 'QR_LOGIN_TAKEN',
  /** Connexion par QR code : interdite à ce compte ou à cette session (administrateur, « en tant que »). */
  QR_LOGIN_NOT_ALLOWED: 'QR_LOGIN_NOT_ALLOWED',
  /** Connexion par QR code : trop de demandes en cours sur le serveur. */
  QR_LOGIN_BUSY: 'QR_LOGIN_BUSY',
  /** Clés d'accès : réservées aux comptes ordinaires, depuis leur propre session. */
  PASSKEY_NOT_ALLOWED: 'PASSKEY_NOT_ALLOWED',
  /** Appareils connectés : une session « en tant que » ne déconnecte pas les appareils du compte. */
  DEVICES_NOT_ALLOWED: 'DEVICES_NOT_ALLOWED',
  /** Appareils connectés : celui d'où l'on agit se déconnecte par « Se déconnecter ». */
  DEVICE_IS_CURRENT: 'DEVICE_IS_CURRENT',
} as const;
