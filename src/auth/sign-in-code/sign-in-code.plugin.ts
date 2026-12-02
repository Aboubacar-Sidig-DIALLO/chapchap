import type {
  BetterAuthPlugin,
  GenericEndpointContext,
  User,
} from 'better-auth';
import {
  createAuthEndpoint,
  createAuthMiddleware,
  formCsrfMiddleware,
  isAPIError,
} from 'better-auth/api';
import { deleteSessionCookie, setSessionCookie } from 'better-auth/cookies';
import { z } from 'zod';
import { CLIENT_ORIGIN } from '../../config';
import type { MailMessage } from '../../mail/mail.types';
import { existingAccountSignUpEmail } from '../../mail/templates/auth-emails';
import { AUTH_ERROR, EMAIL_VERIFICATION } from '../auth.constants';
import {
  asksToTrust,
  isTrustedHere,
  trustThisDevice,
} from '../known-devices/known-devices.plugin';
import { isAdmin } from '../roles';
import { isImpersonated } from '../session-guards';
import {
  authError,
  CHALLENGE_EXPIRED,
  checkCode,
  clearChallengeCookie,
  codeEmail,
  currentChallenge,
  dispatch,
  resendIn,
  startChallenge,
  writeChallengeId,
} from './challenge';
import {
  type SignInChallenge,
  type SignInCodePurpose,
  signInChallengeStore,
} from './sign-in-challenge-store';
import { hashSignInCode, newSignInCode } from './sign-in-code';

const PASSWORD_SIGN_IN_PATH = '/sign-in/email';
/**
 * Connexions sans mot de passe : elles prouvent l'appareil (de confiance, clé
 * d'accès), pas l'adresse. Une adresse non vérifiée passe d'abord par le code.
 */
const PASSWORDLESS_SIGN_IN_PATHS = new Set([
  '/sign-in/email-only',
  '/passkey/verify-authentication',
]);
const SIGN_UP_PATH = '/sign-up/email';
const STATUS_PATH = '/sign-in-code/status';
const VERIFY_PATH = '/sign-in-code/verify';
const RESEND_PATH = '/sign-in-code/resend';

/**
 * Routes de Better Auth inutilisées : la vérification par lien est remplacée
 * par le code (`disabledPaths` dans `auth.ts`).
 */
export const DISABLED_EMAIL_LINK_PATHS = [
  '/send-verification-email',
  '/verify-email',
];

const CODE_REQUIRED = authError(
  AUTH_ERROR.SIGN_IN_CODE_REQUIRED,
  'Nouvel appareil : saisissez le code envoyé par email',
  'FORBIDDEN',
);
const EMAIL_NOT_VERIFIED = authError(
  AUTH_ERROR.EMAIL_NOT_VERIFIED,
  'Confirmez votre adresse avec le code envoyé par email',
  'FORBIDDEN',
);

/** Les demandes qui ouvrent une session (pas le mot de passe oublié). */
const opensSession = (purpose: SignInCodePurpose) =>
  purpose !== 'reset-password';

/** Quelqu'un s'inscrit avec cette adresse, qui a déjà un compte : seul son titulaire l'apprend. */
function existingAccountEmail(user: User): MailMessage {
  return existingAccountSignUpEmail({
    email: user.email,
    name: user.name,
    signInUrl: `${CLIENT_ORIGIN}/connexion?email=${encodeURIComponent(user.email)}`,
  });
}

/**
 * La session tout juste ouverte par la connexion n'est pas encore méritée :
 * elle est supprimée (cookie compris), comme le fait le plugin 2FA de
 * Better Auth, et les hooks suivants n'en voient plus.
 */
async function withdrawNewSession(ctx: GenericEndpointContext) {
  const opened = ctx.context.newSession;
  if (!opened) return;
  deleteSessionCookie(ctx, true);
  await ctx.context.internalAdapter.deleteSession(opened.session.token);
  ctx.context.setNewSession(null);
}

const credentialsSchema = z.object({ email: z.string() });
const signUpResponseSchema = z.object({ user: z.object({ id: z.string() }) });

/** L'adresse saisie dans le formulaire, normalisée comme Better Auth la range. */
function emailFromBody(ctx: GenericEndpointContext): string | null {
  const parsed = credentialsSchema.safeParse(ctx.body);
  return parsed.success ? parsed.data.email.trim().toLowerCase() : null;
}

/**
 * Plugin Better Auth : le code envoyé par email avant d'ouvrir une session.
 *
 * Un code est exigé, une fois l'identité d'abord prouvée :
 * - à la connexion par mot de passe depuis un appareil qui n'est pas de
 *   confiance pour ce compte (`known_device`) — le mot de passe juste ne
 *   suffit donc pas à un inconnu ;
 * - à la connexion d'un compte à l'adresse pas encore vérifiée, quelle que
 *   soit la méthode (mot de passe, appareil de confiance, clé d'accès) ;
 * - à l'inscription, pour vérifier l'adresse.
 *
 * Mot de passe faux : erreur habituelle, aucun code ne part.
 *
 * Chaque email passe par les plafonds d'envoi (`src/mail/mail-quota.ts`) :
 * attente de plus en plus longue pour une même adresse, plafond par adresse
 * IP, et plafond global qui borne la facture quoi qu'il arrive. Au-delà, la
 * demande existe sans email, et le front affiche quand redemander le code.
 *
 * La session ne s'ouvre qu'à `POST /sign-in-code/verify`, depuis le même
 * navigateur (cookie signé de la demande) et avec le bon code : l'un sans
 * l'autre ne sert à rien. Le code vérifie aussi l'adresse. « Se souvenir de
 * cet appareil », demandé avec le mot de passe, est appliqué à ce moment-là.
 *
 * Ainsi, aucune session n'existe jamais pour une adresse non vérifiée. Une
 * clé d'accès, liée à l'appareil, n'a pas besoin du code pour un nouvel
 * appareil ; le QR code est confirmé depuis un appareil déjà connecté (donc
 * vérifié), et refusé sinon (`qr-login.plugin.ts`).
 *
 * Tout cela seulement si `EMAIL_VERIFICATION` est activée : sinon, aucun
 * code n'est demandé, et les sessions s'ouvrent comme Better Auth les ouvre
 * (« Se souvenir de cet appareil » est alors appliqué par `known-devices`).
 */
export const signInCode = () =>
  ({
    id: 'sign-in-code',
    hooks: {
      after: !EMAIL_VERIFICATION
        ? []
        : [
            {
              matcher: (ctx) => ctx.path === PASSWORD_SIGN_IN_PATH,
              handler: createAuthMiddleware(async (ctx) => {
                const returned = ctx.context.returned;

                // Better Auth ne refuse une adresse non vérifiée qu'une fois le mot de passe juste.
                if (isAPIError(returned)) {
                  if (returned.body?.code !== AUTH_ERROR.EMAIL_NOT_VERIFIED)
                    return;
                  const email = emailFromBody(ctx);
                  const found =
                    email &&
                    (await ctx.context.internalAdapter.findUserByEmail(email));
                  if (!found) return;
                  await startChallenge(ctx, {
                    email: found.user.email,
                    user: found.user,
                    purpose: 'verify-email',
                    trust: asksToTrust(ctx),
                  });
                  throw EMAIL_NOT_VERIFIED;
                }

                const opened = ctx.context.newSession;
                if (!opened || isImpersonated(opened.session)) return;
                if (await isTrustedHere(ctx, opened.user.id)) return;

                await withdrawNewSession(ctx);
                await startChallenge(ctx, {
                  email: opened.user.email,
                  user: opened.user,
                  purpose: 'new-device',
                  trust: asksToTrust(ctx),
                });
                throw CODE_REQUIRED;
              }),
            },
            {
              // Appareil de confiance ou clé d'accès, mais adresse pas (ou plus) vérifiée.
              matcher: (ctx) => PASSWORDLESS_SIGN_IN_PATHS.has(ctx.path ?? ''),
              handler: createAuthMiddleware(async (ctx) => {
                const opened = ctx.context.newSession;
                if (!opened || opened.user.emailVerified) return;
                await withdrawNewSession(ctx);
                await startChallenge(ctx, {
                  email: opened.user.email,
                  user: opened.user,
                  purpose: 'verify-email',
                  trust: false,
                });
                throw EMAIL_NOT_VERIFIED;
              }),
            },
            {
              // Réponse identique que l'adresse soit libre ou non : un vrai compte
              // reçoit son code ; une adresse déjà inscrite, un avertissement à son
              // titulaire, et la demande n'est qu'un leurre.
              matcher: (ctx) => ctx.path === SIGN_UP_PATH,
              handler: createAuthMiddleware(async (ctx) => {
                const parsed = signUpResponseSchema.safeParse(
                  ctx.context.returned,
                );
                const email = emailFromBody(ctx);
                if (!parsed.success || !email) return;
                const { internalAdapter } = ctx.context;

                const created = await internalAdapter.findUserById(
                  parsed.data.user.id,
                );
                if (created && !created.emailVerified) {
                  await startChallenge(ctx, {
                    email,
                    user: created,
                    purpose: 'sign-up',
                    trust: false,
                  });
                  return;
                }
                const existing = await internalAdapter.findUserByEmail(email);
                await startChallenge(ctx, {
                  email,
                  user: null,
                  purpose: 'sign-up',
                  trust: false,
                  message: existing
                    ? existingAccountEmail(existing.user)
                    : null,
                });
              }),
            },
          ],
    },

    endpoints: {
      /**
       * Où en est la demande : le code est-il parti, et dans combien de
       * secondes peut-on en redemander un ?
       */
      signInCodeStatus: createAuthEndpoint(
        STATUS_PATH,
        { method: 'GET' },
        async (ctx) => {
          const { stored } = await currentChallenge(ctx);
          return ctx.json({
            isSent: stored.data.isSent,
            resendIn: resendIn(stored.data),
          });
        },
      ),

      /** Le code reçu par email : juste, il ouvre la session de ce navigateur. */
      verifySignInCode: createAuthEndpoint(
        VERIFY_PATH,
        {
          method: 'POST',
          use: [formCsrfMiddleware],
          body: z.object({ code: z.string().trim().max(16) }),
        },
        async (ctx) => {
          const challenge = await currentChallenge(ctx, opensSession);
          const stored = await checkCode(ctx, challenge, ctx.body.code);
          const { data } = stored;
          // Deux envois simultanés du bon code : un seul ouvre une session.
          if (!(await signInChallengeStore.consume(stored)))
            throw CHALLENGE_EXPIRED;
          clearChallengeCookie(ctx);

          const { internalAdapter } = ctx.context;
          const found = await internalAdapter.findUserById(data.userId!);
          if (!found) throw CHALLENGE_EXPIRED;
          // Le code est arrivé dans la boîte : l'adresse est vérifiée.
          const user = found.emailVerified
            ? found
            : await internalAdapter.updateUser(found.id, {
                emailVerified: true,
              });

          // Compte suspendu : refusé ici par le plugin Admin (BANNED_USER).
          const session = await internalAdapter.createSession(user.id);
          await setSessionCookie(ctx, { session, user });
          if (data.trust && !isAdmin(user)) await trustThisDevice(ctx, session);

          return ctx.json({
            user: { id: user.id, name: user.name, email: user.email },
          });
        },
      ),

      /**
       * Un nouveau code pour la même demande (l'ancien ne vaut plus), si les
       * plafonds d'envoi le permettent ; sinon, l'ancien reste valable et la
       * réponse dit quand réessayer.
       */
      resendSignInCode: createAuthEndpoint(
        RESEND_PATH,
        { method: 'POST', use: [formCsrfMiddleware] },
        async (ctx) => {
          const { challengeId, stored } = await currentChallenge(ctx);
          const { data } = stored;
          if (resendIn(data) > 0) {
            throw authError(
              AUTH_ERROR.SIGN_IN_CODE_RESEND_TOO_SOON,
              'Un code vient de partir : patientez un instant',
            );
          }

          const code = newSignInCode();
          const user = data.userId
            ? await ctx.context.internalAdapter.findUserById(data.userId)
            : null;
          const delivery = await dispatch(
            ctx,
            data.email,
            user && codeEmail(ctx, user, code, data.purpose),
          );
          const next: SignInChallenge = delivery.isSent
            ? {
                ...data,
                ...delivery,
                codeHash: hashSignInCode(ctx.context.secret, challengeId, code),
                attempts: 0,
                // Nouveau code : il reste à le saisir.
                isVerified: false,
              }
            : { ...data, resendAt: delivery.resendAt };
          const isSaved = await signInChallengeStore.replace(stored, next, {
            renew: delivery.isSent,
          });
          if (!isSaved) throw CHALLENGE_EXPIRED;
          if (delivery.isSent) await writeChallengeId(ctx, challengeId);

          return ctx.json({
            isSent: delivery.isSent,
            resendIn: resendIn(next),
          });
        },
      ),
    },

    rateLimit: [
      { pathMatcher: (path) => path === STATUS_PATH, window: 60, max: 30 },
      { pathMatcher: (path) => path === VERIFY_PATH, window: 60, max: 10 },
      { pathMatcher: (path) => path === RESEND_PATH, window: 60, max: 3 },
    ],
  }) satisfies BetterAuthPlugin;
