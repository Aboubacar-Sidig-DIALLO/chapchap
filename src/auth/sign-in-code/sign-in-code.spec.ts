import {
  hashSignInCode,
  newChallengeId,
  newSignInCode,
  signInCodeMatches,
} from './sign-in-code';

describe('codes de connexion', () => {
  const secret = 'secret-de-test';

  it('tire des codes de 6 chiffres, zéros de tête compris', () => {
    for (let i = 0; i < 200; i++) {
      expect(newSignInCode()).toMatch(/^\d{6}$/);
    }
  });

  it('tire des demandes impossibles à deviner', () => {
    const ids = new Set(Array.from({ length: 50 }, newChallengeId));
    expect(ids.size).toBe(50);
  });

  it('reconnaît le bon code, et lui seul', () => {
    const id = newChallengeId();
    const hash = hashSignInCode(secret, id, '012345');
    expect(signInCodeMatches(hash, secret, id, '012345')).toBe(true);
    expect(signInCodeMatches(hash, secret, id, '012346')).toBe(false);
    expect(signInCodeMatches(hash, secret, id, '')).toBe(false);
  });

  it('lie le code à sa demande et au secret du serveur', () => {
    const id = newChallengeId();
    const hash = hashSignInCode(secret, id, '123456');
    expect(hash).not.toContain('123456');
    expect(signInCodeMatches(hash, secret, newChallengeId(), '123456')).toBe(
      false,
    );
    expect(signInCodeMatches(hash, 'autre-secret', id, '123456')).toBe(false);
  });
});
