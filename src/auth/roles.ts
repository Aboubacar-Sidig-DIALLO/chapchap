/** Rôle du plugin Admin de Better Auth qui ouvre l'administration. */
export const ADMIN_ROLE = 'admin';

/**
 * Compte administrateur. Il se connecte toujours par email et mot de passe
 * (jamais par email seul, même sur un appareil connu) ; il n'ajoute ni clé
 * d'accès ni appareil par QR code.
 */
export function isAdmin(user: object | null | undefined): boolean {
  // Champ ajouté par le plugin Admin, absent des types de base de Better Auth.
  return (user as { role?: unknown } | null | undefined)?.role === ADMIN_ROLE;
}
