import type { GenericEndpointContext, User } from 'better-auth';
import { APIError } from 'better-auth/api';
import { mailer } from '../../mail/mailer';
import type { MailMessage } from '../../mail/mail.types';
import {
  passwordResetCodeEmail,
  signInCodeEmail,
  verificationCodeEmail,
} from '../../mail/templates/auth-emails';
import { AUTH_ERROR } from '../auth.constants';
import { deviceLabel } from '../device-label';
import { requestIp, requestOrigin } from '../devices/session-hooks';
import {
  type SignInChallenge,
  type SignInCodePurpose,
  type StoredChallenge,
  signInChallengeStore,
} from './sign-in-challenge-store';
import {
  hashSignInCode,
  newChallengeId,
  newSignInCode,
  signInCodeMatches,
} from './sign-in-code';
import {
  SIGN_IN_CODE_COOKIE,
  SIGN_IN_CODE_MAX_ATTEMPTS,
  SIGN_IN_CODE_TTL_SECONDS,
} from './sign-in-code.constants';

/**
 * Les demandes de code envoyé par email, communes à la connexion
 * (`sign-in-code.plugin.ts`) et au mot de passe oublié
 * (`../password-reset/`) : un cookie signé relie le navigateur à sa demande,
 * l'empreinte du code est gardée en base, et chaque email passe par les
 * plafonds d'envoi.
 */

const TTL_MINUTES = SIGN_IN_CODE_TTL_SECONDS / 60;

export function authError(
  code: string,
  message: string,
  status: 'FORBIDDEN' | 'BAD_REQUEST' = 'BAD_REQUEST',
) {
  return new APIError(status, { code, message });
}

export const CHALLENGE_EXPIRED = authError(
  AUTH_ERROR.SIGN_IN_CODE_EXPIRED,
  'Cette demande a expiré : recommencez',
);

/** Cookie de la demande en cours : mêmes réglages que la session (httpOnly, `secure`…). */
function challengeCookie(ctx: GenericEndpointContext) {
  return ctx.context.createAuthCookie(SIGN_IN_CODE_COOKIE, {
    maxAge: SIGN_IN_CODE_TTL_SECONDS,
  });
}

async function readChallengeId(ctx: GenericEndpointContext) {
  const { name } = challengeCookie(ctx);
  return (await ctx.getSignedCookie(name, ctx.context.secret)) || null;
}

export async function writeChallengeId(
  ctx: GenericEndpointContext,
  id: string,
) {
  const { name, attributes } = challengeCookie(ctx);
  await ctx.setSignedCookie(name, id, ctx.context.secret, attributes);
}

export function clearChallengeCookie(ctx: GenericEndpointContext) {
  const { name, attributes } = challengeCookie(ctx);
  ctx.setCookie(name, '', { ...attributes, maxAge: 0 });
}

/** L'email du code, selon la raison de la demande. */
export function codeEmail(
  ctx: GenericEndpointContext,
  user: User,
  code: string,
  purpose: SignInCodePurpose,
): MailMessage {
  const origin = requestOrigin(ctx);
  switch (purpose) {
    case 'new-device':
      return signInCodeEmail({
        email: user.email,
        name: user.name,
        code,
        device: deviceLabel(origin.userAgent),
        location: origin.location,
        expiresInMinutes: TTL_MINUTES,
      });
    case 'reset-password':
      return passwordResetCodeEmail({
        email: user.email,
        name: user.name,
        code,
        device: deviceLabel(origin.userAgent),
        location: origin.location,
        expiresInMinutes: TTL_MINUTES,
      });
    default:
      return verificationCodeEmail({
        email: user.email,
        code,
        expiresInMinutes: TTL_MINUTES,
      });
  }
}

/**
 * Envoie l'email de la demande, sous les plafonds d'envoi : destinataire
 * (attente de plus en plus longue), adresse IP, total de l'application.
 * Dit s'il est parti, et quand un nouveau pourra être demandé.
 */
export async function dispatch(
  ctx: GenericEndpointContext,
  email: string,
  message: MailMessage | null,
) {
  const decision = await mailer.sendWithinQuota(message, {
    recipient: email,
    ip: requestIp(ctx),
  });
  const waitSeconds = decision.allowed ? decision.nextIn : decision.retryIn;
  return {
    isSent: decision.allowed,
    resendAt: new Date(Date.now() + waitSeconds * 1000).toISOString(),
  };
}

interface ChallengeOptions {
  /** Adresse où part l'email. */
  email: string;
  /** Le compte concerné ; `null` : demande leurre, qui n'aboutit jamais. */
  user: User | null;
  purpose: SignInCodePurpose;
  trust: boolean;
  /** L'email à envoyer (par défaut, le code du compte) ; `null` : rien, mais compté. */
  message?: MailMessage | null;
}

/**
 * Ouvre une demande de code pour ce navigateur : son empreinte est gardée en
 * base, l'identifiant de la demande dans un cookie signé, et l'email part —
 * sauf plafond atteint : la demande existe quand même, et le code pourra être
 * redemandé plus tard (`/sign-in-code/status` dit quand).
 */
export async function startChallenge(
  ctx: GenericEndpointContext,
  { email, user, purpose, trust, message }: ChallengeOptions,
) {
  const challengeId = newChallengeId();
  const code = newSignInCode();
  const outgoing =
    message !== undefined
      ? message
      : user && codeEmail(ctx, user, code, purpose);
  const delivery = await dispatch(ctx, email, outgoing);
  await signInChallengeStore.create(challengeId, {
    userId: user?.id ?? null,
    email,
    codeHash: hashSignInCode(ctx.context.secret, challengeId, code),
    attempts: 0,
    trust,
    purpose,
    isVerified: false,
    ...delivery,
  });
  await writeChallengeId(ctx, challengeId);
}

/**
 * La demande en cours de ce navigateur, si `accepts` en veut ; sinon une
 * erreur « expirée » (cookie effacé). Un code de réinitialisation n'ouvre
 * donc jamais de session, ni l'inverse.
 */
export async function currentChallenge(
  ctx: GenericEndpointContext,
  accepts: (purpose: SignInCodePurpose) => boolean = () => true,
) {
  const challengeId = await readChallengeId(ctx);
  const stored = challengeId && (await signInChallengeStore.find(challengeId));
  if (!challengeId || !stored || !accepts(stored.data.purpose)) {
    clearChallengeCookie(ctx);
    throw CHALLENGE_EXPIRED;
  }
  return { challengeId, stored };
}

/** Secondes avant qu'un nouveau code puisse être demandé (0 : tout de suite). */
export function resendIn(data: SignInChallenge) {
  return Math.max(
    0,
    Math.ceil((Date.parse(data.resendAt) - Date.now()) / 1000),
  );
}

/** Plus d'essai possible : la demande est annulée, il faut recommencer. */
async function abandon(
  ctx: GenericEndpointContext,
  challengeId: string,
): Promise<never> {
  await signInChallengeStore.remove(challengeId);
  clearChallengeCookie(ctx);
  throw authError(
    AUTH_ERROR.SIGN_IN_CODE_TOO_MANY_ATTEMPTS,
    "Trop d'essais : recommencez pour recevoir un nouveau code",
  );
}

/**
 * Vérifie le code saisi : chaque erreur compte (5 essais, puis la demande
 * est annulée). Une demande leurre n'accepte aucun code. Juste, renvoie la
 * demande telle que lue, à consommer ou à remplacer (verrou optimiste).
 */
export async function checkCode(
  ctx: GenericEndpointContext,
  { challengeId, stored }: { challengeId: string; stored: StoredChallenge },
  code: string,
): Promise<StoredChallenge> {
  const { data } = stored;
  if (data.attempts >= SIGN_IN_CODE_MAX_ATTEMPTS) {
    return abandon(ctx, challengeId);
  }
  const isRight =
    data.userId !== null &&
    signInCodeMatches(data.codeHash, ctx.context.secret, challengeId, code);
  if (isRight) return stored;

  const attempts = data.attempts + 1;
  await signInChallengeStore.replace(stored, { ...data, attempts });
  if (attempts >= SIGN_IN_CODE_MAX_ATTEMPTS) return abandon(ctx, challengeId);
  throw authError(AUTH_ERROR.SIGN_IN_CODE_INVALID, "Ce n'est pas le bon code");
}
