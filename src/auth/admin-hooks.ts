import type { GenericEndpointContext } from 'better-auth';
import {
  APIError,
  createAuthMiddleware,
  getSessionFromCtx,
  isAPIError,
} from 'better-auth/api';
import { accountEvents } from './account-events';
import { AUTH_ERROR } from './auth.constants';
import { knownDeviceStore } from './known-devices/known-device-store';
import { ADMIN_ROLE } from './roles';

/**
 * Règles d'accès ajoutées au plugin Admin de Better Auth.
 *
 * Mots de passe : chaque compte en a un. Un administrateur le saisit à
 * chaque connexion, sans jamais passer par l'email seul.
 */

interface AdminBody {
  userId?: unknown;
  email?: unknown;
  role?: unknown;
  password?: unknown;
}

function bodyOf(ctx: { body?: unknown }): AdminBody {
  return ctx.body ?? {};
}

/** Rôle demandé (`role` peut être une liste) : `true` s'il fait un administrateur. */
function grantsAdmin(role: unknown): boolean {
  const roles: unknown[] = Array.isArray(role) ? role : [role];
  return roles.includes(ADMIN_ROLE);
}

async function hasPassword(ctx: GenericEndpointContext, userId: string) {
  return (
    (await ctx.context.internalAdapter.findCredentialAccount(userId)) !== null
  );
}

/** Ferme toutes les sessions d'un compte, connexions temps réel comprises. */
async function endSessions(ctx: GenericEndpointContext, userId: string) {
  await ctx.context.internalAdapter.deleteUserSessions(userId);
  accountEvents.signedOutEverywhere$.next({ userId });
}

function reject(code: string, message: string): never {
  throw new APIError('BAD_REQUEST', { code, message });
}

export const adminBeforeHook = createAuthMiddleware(async (ctx) => {
  const body = bodyOf(ctx);

  switch (ctx.path) {
    // Sans mot de passe, le compte ne pourrait se connecter nulle part.
    case '/admin/create-user': {
      const hasPasswordInput =
        typeof body.password === 'string' && body.password !== '';
      if (!hasPasswordInput) {
        reject(
          AUTH_ERROR.ACCOUNT_PASSWORD_REQUIRED,
          'Un compte se crée avec son mot de passe',
        );
      }
      return;
    }

    case '/admin/set-role': {
      const userId = typeof body.userId === 'string' ? body.userId : null;
      if (!userId) return;
      // Il se retirerait l'accès à l'administration.
      const session = await getSessionFromCtx(ctx);
      if (session?.user.id === userId) {
        reject(
          AUTH_ERROR.CANNOT_CHANGE_OWN_ROLE,
          'Vous ne pouvez pas changer votre propre rôle',
        );
      }
      if (grantsAdmin(body.role) && !(await hasPassword(ctx, userId))) {
        reject(
          AUTH_ERROR.ADMIN_PASSWORD_REQUIRED,
          "Définissez d'abord le mot de passe de ce compte",
        );
      }
      return;
    }
  }
});

export const adminAfterHook = createAuthMiddleware(async (ctx) => {
  if (isAPIError(ctx.context.returned)) return;
  const body = bodyOf(ctx);
  const userId = typeof body.userId === 'string' ? body.userId : null;
  if (!userId) return;

  switch (ctx.path) {
    // Le plugin ne supprime que les sessions en base : on coupe aussi le temps réel.
    case '/admin/ban-user':
    case '/admin/revoke-user-sessions':
      accountEvents.signedOutEverywhere$.next({ userId });
      return;

    // Nouvel administrateur : il se reconnecte, avec son mot de passe.
    case '/admin/set-role':
      if (grantsAdmin(body.role)) await endSessions(ctx, userId);
      return;

    // Nouveau mot de passe (oubli, compromission) : plus aucune session ni
    // aucun appareil de confiance ne tient avec l'ancien.
    case '/admin/set-user-password':
      await knownDeviceStore.forgetAllExcept(userId, null);
      await endSessions(ctx, userId);
      return;
  }
});
