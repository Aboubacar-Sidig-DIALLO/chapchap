import type {
  BetterAuthPlugin,
  GenericEndpointContext,
  User,
} from 'better-auth';
import {
  APIError,
  createAuthEndpoint,
  formCsrfMiddleware,
  sessionMiddleware,
} from 'better-auth/api';
import { deleteSessionCookie, setSessionCookie } from 'better-auth/cookies';
import { z } from 'zod';
import { accountEvents } from './account-events';
import { AUTH_ERROR, AUTH_RATE_LIMIT_PER_MINUTE } from './auth.constants';
import { requestIp, requestOrigin } from './devices/session-hooks';
import { readDeviceToken } from './known-devices/known-device-cookie';
import { knownDeviceStore } from './known-devices/known-device-store';
import {
  alertUnusualSignIn,
  isUnusualSignIn,
} from './known-devices/sign-in-alert';
import { findPasswordHash } from './passwords.plugin';
import { isAdmin } from './roles';

const SIGN_IN_PATH = '/sign-in/email-only';
const CHANGE_EMAIL_PATH = '/change-email/email-only';
const DELETE_ACCOUNT_PATH = '/delete-account/email-only';

/** Routes freinées : chacune peut servir à tester des adresses ou des mots de passe en série. */
const RATE_LIMITED_PATHS = new Set([
  SIGN_IN_PATH,
  CHANGE_EMAIL_PATH,
  DELETE_ACCOUNT_PATH,
]);

const DEVICE_NOT_RECOGNIZED = new APIError('FORBIDDEN', {
  code: AUTH_ERROR.DEVICE_NOT_RECOGNIZED,
  message: "Cet appareil n'est pas de confiance pour cette adresse",
});

/** Adresse sans espaces superflus, en minuscules, et de forme valide. */
function parseEmail(value: string): string {
  const email = value.trim().toLowerCase();
  if (!z.email().safeParse(email).success) {
    throw new APIError('BAD_REQUEST', {
      code: AUTH_ERROR.INVALID_EMAIL,
      message: 'Adresse email invalide',
    });
  }
  return email;
}

/**
 * Le titulaire confirme une action sensible avec son mot de passe : une
 * session laissée ouverte ne suffit pas. Un compte créé avant les mots de
 * passe doit d'abord en créer un : son adresse, visible dans le profil, ne
 * prouverait rien.
 */
async function assertConfirmed(
  ctx: GenericEndpointContext,
  user: User,
  password: string | undefined,
) {
  const hash = await findPasswordHash(ctx, user.id);
  if (!hash) {
    throw new APIError('FORBIDDEN', {
      code: AUTH_ERROR.PASSWORD_SETUP_REQUIRED,
      message: "Créez d'abord un mot de passe pour votre compte",
    });
  }
  const isValid =
    password !== undefined &&
    (await ctx.context.password.verify({ hash, password }));
  if (!isValid) {
    throw new APIError('BAD_REQUEST', {
      code: AUTH_ERROR.INVALID_PASSWORD,
      message: 'Mot de passe incorrect',
    });
  }
}

/**
 * Ferme toutes les sessions de l'utilisateur, sur tous ses appareils, et
 * efface le cookie de celle-ci. Ses connexions temps réel se ferment aussi.
 */
async function signOutEverywhere(ctx: GenericEndpointContext, userId: string) {
  await ctx.context.internalAdapter.deleteUserSessions(userId);
  deleteSessionCookie(ctx);
  accountEvents.signedOutEverywhere$.next({ userId });
}

/**
 * Plugin Better Auth : connexion par simple adresse email, depuis un appareil
 * de confiance du compte seulement, c'est-à-dire un appareil où l'on a saisi
 * son mot de passe en demandant « Se souvenir de cet appareil »
 * (`known-devices/`). Ailleurs, le mot de passe est demandé
 * (`/sign-in/email`). Les administrateurs le saisissent toujours.
 *
 * Aussi : changement d'adresse et suppression du compte, confirmés par le
 * mot de passe.
 *
 * Inscription : route `/sign-up/email` de Better Auth (nom, email, mot de
 * passe) ; on se connecte une fois l'adresse vérifiée par code
 * (`sign-in-code/`), qui intercepte aussi ici une adresse pas encore
 * vérifiée (changée depuis la mise en confiance).
 */
export const emailOnly = () =>
  ({
    id: 'email-only',
    endpoints: {
      /**
       * Ouvre une session sur le compte associé à cette adresse, depuis un
       * de ses appareils de confiance seulement. Ailleurs, la réponse est la
       * même que l'adresse existe ou non : essayer des adresses en série
       * n'apprend rien et n'ouvre rien.
       *
       * Un autre navigateur ou une autre ville que lors de la mise en
       * confiance (cookie copié ?) déclenche une alerte par email.
       */
      signInEmailOnly: createAuthEndpoint(
        SIGN_IN_PATH,
        {
          method: 'POST',
          use: [formCsrfMiddleware],
          body: z.object({ email: z.string() }),
        },
        async (ctx) => {
          const email = parseEmail(ctx.body.email);
          const { internalAdapter } = ctx.context;

          const token = await readDeviceToken(ctx);
          if (!token) throw DEVICE_NOT_RECOGNIZED;
          const found = await internalAdapter.findUserByEmail(email);
          const device =
            found && (await knownDeviceStore.findActive(found.user.id, token));
          if (!found || !device) throw DEVICE_NOT_RECOGNIZED;

          const { user } = found;
          if (isAdmin(user)) {
            throw new APIError('BAD_REQUEST', {
              code: AUTH_ERROR.PASSWORD_REQUIRED,
              message: 'Ce compte se connecte avec son mot de passe',
            });
          }
          const session = await internalAdapter.createSession(user.id);
          await setSessionCookie(ctx, { session, user });
          await knownDeviceStore.touch(user.id, token);

          const origin = requestOrigin(ctx);
          if (isUnusualSignIn(device, origin)) {
            await alertUnusualSignIn(user, origin, requestIp(ctx));
          }

          return ctx.json({ user: { id: user.id, name: user.name, email } });
        },
      ),

      /**
       * Remplace l'adresse du compte, puis ferme toutes ses sessions : on se
       * reconnecte avec la nouvelle adresse, sur chaque appareil, après
       * l'avoir vérifiée par code.
       *
       * La route `/change-email` de Better Auth n'est pas utilisée : pour ne pas
       * révéler les adresses existantes, elle répond « succès » sans rien faire
       * quand l'adresse est prise. Ici, l'erreur doit être dite.
       */
      changeEmailEmailOnly: createAuthEndpoint(
        CHANGE_EMAIL_PATH,
        {
          method: 'POST',
          use: [formCsrfMiddleware, sessionMiddleware],
          body: z.object({
            newEmail: z.string(),
            password: z.string().optional(),
          }),
        },
        async (ctx) => {
          const { user } = ctx.context.session;
          const newEmail = parseEmail(ctx.body.newEmail);
          const { internalAdapter } = ctx.context;

          if (newEmail === user.email) {
            throw new APIError('BAD_REQUEST', {
              code: AUTH_ERROR.EMAIL_UNCHANGED,
              message: "C'est déjà l'adresse de votre compte",
            });
          }
          await assertConfirmed(ctx, user, ctx.body.password);
          if (await internalAdapter.findUserByEmail(newEmail)) {
            throw new APIError('BAD_REQUEST', {
              code: AUTH_ERROR.ACCOUNT_EXISTS,
              message: 'Un compte existe déjà avec cette adresse',
            });
          }

          // Elle sera vérifiée par code à la prochaine connexion.
          await internalAdapter.updateUser(user.id, {
            email: newEmail,
            emailVerified: false,
          });
          await signOutEverywhere(ctx, user.id);

          return ctx.json({ email: newEmail });
        },
      ),

      /**
       * Supprime le compte et tout ce qui s'y rattache (sessions, amis,
       * groupes), confirmé par le mot de passe.
       *
       * Remplace `/delete-user` de Better Auth, qui exige en plus une session
       * ouverte depuis moins d'un jour : le mot de passe protège déjà.
       */
      deleteAccountEmailOnly: createAuthEndpoint(
        DELETE_ACCOUNT_PATH,
        {
          method: 'POST',
          use: [formCsrfMiddleware, sessionMiddleware],
          body: z.object({ password: z.string().optional() }),
        },
        async (ctx) => {
          const { user } = ctx.context.session;
          await assertConfirmed(ctx, user, ctx.body.password);

          // Sessions supprimées en cascade ; connexions fermées et proches
          // prévenus par `databaseHooks.user.delete` (`user-delete-hooks.ts`).
          await ctx.context.internalAdapter.deleteUser(user.id);
          deleteSessionCookie(ctx);

          return ctx.json({ success: true });
        },
      ),
    },

    rateLimit: [
      {
        pathMatcher: (path) => RATE_LIMITED_PATHS.has(path),
        window: 60,
        max: AUTH_RATE_LIMIT_PER_MINUTE,
      },
    ],
  }) satisfies BetterAuthPlugin;
