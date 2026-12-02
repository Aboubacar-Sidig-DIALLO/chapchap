import type {
  BetterAuthPlugin,
  GenericEndpointContext,
  User,
} from 'better-auth';
import { createAuthEndpoint, formCsrfMiddleware } from 'better-auth/api';
import { setSessionCookie } from 'better-auth/cookies';
import { z } from 'zod';
import { CLIENT_ORIGIN } from '../../config';
import { mailer } from '../../mail/mailer';
import { passwordChangedEmail } from '../../mail/templates/auth-emails';
import { accountEvents } from '../account-events';
import { AUTH_RATE_LIMIT_PER_MINUTE } from '../auth.constants';
import { deviceLabel } from '../device-label';
import { requestOrigin } from '../devices/session-hooks';
import {
  clearDeviceTokenIfUnused,
  readDeviceToken,
} from '../known-devices/known-device-cookie';
import { knownDeviceStore } from '../known-devices/known-device-store';
import { assertPasswordLength } from '../passwords.plugin';
import {
  CHALLENGE_EXPIRED,
  checkCode,
  clearChallengeCookie,
  currentChallenge,
  startChallenge,
} from '../sign-in-code/challenge';
import { signInChallengeStore } from '../sign-in-code/sign-in-challenge-store';

const REQUEST_PATH = '/password-reset/request';
const VERIFY_PATH = '/password-reset/verify';
const COMPLETE_PATH = '/password-reset/complete';

/** À ajouter à la vérification des mots de passe divulgués (`auth.ts`). */
export const PASSWORD_RESET_COMPLETE_PATH = COMPLETE_PATH;

/**
 * Réinitialisation par lien de Better Auth : remplacée par le code (même
 * parcours que la connexion, sans quitter la page). `disabledPaths` dans `auth.ts`.
 */
export const DISABLED_RESET_LINK_PATHS = [
  '/request-password-reset',
  '/reset-password',
];

const isReset = (purpose: string) => purpose === 'reset-password';

/** Le nouveau mot de passe, haché, remplace l'ancien (ou devient le premier). */
async function savePassword(
  ctx: GenericEndpointContext,
  userId: string,
  password: string,
) {
  const { internalAdapter } = ctx.context;
  const account = await internalAdapter.findCredentialAccount(userId);
  if (account) {
    await internalAdapter.updateAccount(account.id, { password });
  } else {
    await internalAdapter.linkAccount({
      userId,
      providerId: 'credential',
      accountId: userId,
      password,
    });
  }
}

/**
 * Peut-être quelqu'un d'autre que le titulaire : plus rien ne doit rester
 * ouvert. Toutes les sessions sont fermées (connexions temps réel comprises),
 * et tous les appareils de confiance — qui se reconnectent par email seul —
 * oubliés.
 */
async function closeEverything(ctx: GenericEndpointContext, userId: string) {
  await ctx.context.internalAdapter.deleteUserSessions(userId);
  accountEvents.signedOutEverywhere$.next({ userId });
  await knownDeviceStore.forgetAllExcept(userId, null);
  const token = await readDeviceToken(ctx);
  if (token) await clearDeviceTokenIfUnused(ctx, token);
}

/**
 * Prévient le titulaire. Hors plafonds d'envoi, exceptionnellement : un
 * avertissement de sécurité doit partir, et il ne peut pas servir à
 * inonder une boîte — chacun suit un code reçu (lui-même plafonné) et saisi.
 */
function notifyPasswordChanged(ctx: GenericEndpointContext, user: User) {
  const origin = requestOrigin(ctx);
  mailer.sendInBackground(
    passwordChangedEmail({
      email: user.email,
      name: user.name,
      device: deviceLabel(origin.userAgent),
      location: origin.location,
      at: new Date(),
      resetUrl: `${CLIENT_ORIGIN}/connexion?email=${encodeURIComponent(user.email)}`,
    }),
  );
}

/**
 * Plugin Better Auth : « Mot de passe oublié ? », par code reçu par email.
 *
 * 1. `request` : l'adresse saisie. La réponse est toujours la même, que
 *    l'adresse ait un compte ou non (aucune adresse n'est révélée) : un vrai
 *    compte reçoit un code, une adresse inconnue n'ouvre qu'une demande
 *    leurre, comptée dans les plafonds d'envoi comme une vraie. L'état de
 *    l'envoi et le renvoi passent par `/sign-in-code/status` et `/resend`.
 * 2. `verify` : le code (5 essais), depuis le même navigateur (cookie signé).
 *    Juste, la demande est marquée vérifiée — elle n'ouvre aucune session.
 * 3. `complete` : le nouveau mot de passe (longueur, fuites connues). La
 *    demande est consommée une seule fois ; toutes les sessions sont fermées
 *    et les appareils de confiance oubliés ; l'adresse est vérifiée (le code
 *    y est arrivé) ; le titulaire est prévenu par email. Puis la session de
 *    ce navigateur s'ouvre : code et nouveau mot de passe valent la
 *    connexion d'un nouvel appareil. Il n'est pas mis en confiance.
 *
 * Un compte sans mot de passe en obtient un de cette façon.
 */
export const passwordReset = () =>
  ({
    id: 'password-reset',
    endpoints: {
      requestPasswordResetCode: createAuthEndpoint(
        REQUEST_PATH,
        {
          method: 'POST',
          use: [formCsrfMiddleware],
          body: z.object({ email: z.email().max(254) }),
        },
        async (ctx) => {
          const email = ctx.body.email.trim().toLowerCase();
          const found =
            await ctx.context.internalAdapter.findUserByEmail(email);
          await startChallenge(ctx, {
            email,
            user: found?.user ?? null,
            purpose: 'reset-password',
            trust: false,
            ...(!found && { message: null }),
          });
          return ctx.json({ ok: true });
        },
      ),

      verifyPasswordResetCode: createAuthEndpoint(
        VERIFY_PATH,
        {
          method: 'POST',
          use: [formCsrfMiddleware],
          body: z.object({ code: z.string().trim().max(16) }),
        },
        async (ctx) => {
          const challenge = await currentChallenge(ctx, isReset);
          const stored = await checkCode(ctx, challenge, ctx.body.code);
          if (!stored.data.isVerified) {
            const isSaved = await signInChallengeStore.replace(stored, {
              ...stored.data,
              isVerified: true,
            });
            if (!isSaved) throw CHALLENGE_EXPIRED;
          }
          return ctx.json({ ok: true });
        },
      ),

      completePasswordReset: createAuthEndpoint(
        COMPLETE_PATH,
        {
          method: 'POST',
          use: [formCsrfMiddleware],
          body: z.object({ newPassword: z.string() }),
        },
        async (ctx) => {
          const { stored } = await currentChallenge(ctx, isReset);
          const { userId, isVerified } = stored.data;
          if (!userId || !isVerified) throw CHALLENGE_EXPIRED;
          const { newPassword } = ctx.body;
          assertPasswordLength(ctx, newPassword);

          const { internalAdapter } = ctx.context;
          const found = await internalAdapter.findUserById(userId);
          if (!found) throw CHALLENGE_EXPIRED;
          // Haché avant de consommer la demande : un mot de passe refusé ici
          // (fuite connue, plugin haveIBeenPwned) laisse en choisir un autre.
          const passwordHash = await ctx.context.password.hash(newPassword);
          // Deux envois simultanés : un seul aboutit.
          if (!(await signInChallengeStore.consume(stored))) {
            throw CHALLENGE_EXPIRED;
          }
          clearChallengeCookie(ctx);
          await savePassword(ctx, userId, passwordHash);

          await closeEverything(ctx, userId);
          const user = found.emailVerified
            ? found
            : await internalAdapter.updateUser(userId, { emailVerified: true });
          notifyPasswordChanged(ctx, user);

          // Compte suspendu : refusé ici par le plugin Admin (BANNED_USER).
          const session = await internalAdapter.createSession(user.id);
          await setSessionCookie(ctx, { session, user });
          return ctx.json({
            user: { id: user.id, name: user.name, email: user.email },
          });
        },
      ),
    },

    rateLimit: [
      { pathMatcher: (path) => path === REQUEST_PATH, window: 60, max: 3 },
      { pathMatcher: (path) => path === VERIFY_PATH, window: 60, max: 10 },
      {
        pathMatcher: (path) => path === COMPLETE_PATH,
        window: 60,
        max: AUTH_RATE_LIMIT_PER_MINUTE,
      },
    ],
  }) satisfies BetterAuthPlugin;
