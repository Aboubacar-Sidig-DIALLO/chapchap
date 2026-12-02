import {
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';
import { SIGN_IN_CODE_LENGTH } from './sign-in-code.constants';

/** Un code à 6 chiffres, tiré uniformément (zéros de tête compris). */
export function newSignInCode(): string {
  return randomInt(0, 10 ** SIGN_IN_CODE_LENGTH)
    .toString()
    .padStart(SIGN_IN_CODE_LENGTH, '0');
}

/** L'identifiant d'une demande, gardé par le navigateur dans un cookie signé. */
export function newChallengeId(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * Empreinte du code, liée à sa demande et au secret du serveur : une fuite
 * de la base ne permet pas de retrouver les codes (10⁶ possibilités ne
 * résisteraient pas à un simple hachage).
 */
export function hashSignInCode(
  secret: string,
  challengeId: string,
  code: string,
): string {
  return createHmac('sha256', secret)
    .update(`${challengeId}:${code}`)
    .digest('hex');
}

/** Comparaison en temps constant : la durée de la réponse ne trahit rien. */
export function signInCodeMatches(
  expectedHash: string,
  secret: string,
  challengeId: string,
  code: string,
): boolean {
  const actual = Buffer.from(hashSignInCode(secret, challengeId, code), 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
