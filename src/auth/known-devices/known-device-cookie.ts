import type { GenericEndpointContext } from 'better-auth';
import {
  KNOWN_DEVICE_COOKIE,
  KNOWN_DEVICE_MAX_AGE_SECONDS,
} from './known-devices.constants';
import { newDeviceToken } from './device-token';
import { knownDeviceStore } from './known-device-store';

/** Mêmes réglages que le cookie de session (httpOnly, `secure` en production, préfixe). */
function deviceCookie(ctx: GenericEndpointContext) {
  return ctx.context.createAuthCookie(KNOWN_DEVICE_COOKIE, {
    maxAge: KNOWN_DEVICE_MAX_AGE_SECONDS,
  });
}

/**
 * Le jeton d'appareil du navigateur, ou `null`. Signé avec le secret de
 * Better Auth : un cookie fabriqué ou modifié est ignoré.
 */
export async function readDeviceToken(
  ctx: GenericEndpointContext,
): Promise<string | null> {
  const { name } = deviceCookie(ctx);
  const token = await ctx.getSignedCookie(name, ctx.context.secret);
  return token || null;
}

/**
 * Remet au navigateur son jeton (le même s'il en a un, partagé entre les
 * comptes qui lui font confiance), pour la durée maximale d'une confiance.
 * La base reste seule juge : le cookie ne prouve rien sans sa ligne.
 */
export async function writeDeviceToken(
  ctx: GenericEndpointContext,
): Promise<string> {
  const token = (await readDeviceToken(ctx)) ?? newDeviceToken();
  const { name, attributes } = deviceCookie(ctx);
  await ctx.setSignedCookie(name, token, ctx.context.secret, attributes);
  return token;
}

/** Efface le jeton du navigateur : il n'est plus de confiance pour aucun compte. */
export function clearDeviceToken(ctx: GenericEndpointContext) {
  const { name, attributes } = deviceCookie(ctx);
  ctx.setCookie(name, '', { ...attributes, maxAge: 0 });
}

/** Efface le jeton s'il ne sert plus à aucun compte (sinon, l'autre compte le garde). */
export async function clearDeviceTokenIfUnused(
  ctx: GenericEndpointContext,
  token: string,
) {
  if (!(await knownDeviceStore.isTokenInUse(token))) clearDeviceToken(ctx);
}
