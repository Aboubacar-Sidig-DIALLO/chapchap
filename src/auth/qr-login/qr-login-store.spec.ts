import { deviceLabel } from '../device-label';
import {
  QR_LOGIN_CONFIRM_MS,
  QR_LOGIN_SETTLE_MS,
  QR_LOGIN_TTL_MS,
} from './qr-login.constants';
import { QrLoginStore } from './qr-login-store';

const now = Date.parse('2026-01-01T12:00:00.000Z');

/** Jetons prévisibles : t1, t2, t3… */
function setup() {
  let count = 0;
  const store = new QrLoginStore(() => `t${++count}`);
  const login = store.start('Chrome · Windows', { now });
  if (!login) throw new Error('demande refusée');
  return { store, login };
}

describe('QrLoginStore (connexion par QR code)', () => {
  it('ouvre la session une seule fois, après confirmation du téléphone', () => {
    const { store, login } = setup();
    expect(store.poll(login.secret, now)).toEqual({ status: 'pending' });

    expect(store.scan(login.code, 'alice', now)).toMatchObject({ ok: true });
    expect(store.poll(login.secret, now)).toEqual({ status: 'scanned' });

    expect(store.confirm(login.code, 'alice', true, now)).toBe(true);
    expect(store.poll(login.secret, now)).toEqual({
      status: 'approved',
      userId: 'alice',
    });
    // À usage unique : la session n'est remise qu'une fois.
    expect(store.poll(login.secret, now)).toEqual({ status: 'expired' });
    expect(store.scan(login.code, 'alice', now)).toMatchObject({ ok: false });
  });

  it('ne se confirme pas avec le code seul : il faut le secret de l’ordinateur', () => {
    const { store, login } = setup();
    store.scan(login.code, 'alice', now);
    store.confirm(login.code, 'alice', true, now);

    expect(store.poll(login.code, now)).toEqual({ status: 'expired' });
  });

  it('réserve la demande au premier téléphone qui la scanne', () => {
    const { store, login } = setup();
    store.scan(login.code, 'alice', now);

    expect(store.scan(login.code, 'mallory', now)).toEqual({
      ok: false,
      reason: 'taken',
    });
    expect(store.confirm(login.code, 'mallory', true, now)).toBe(false);
    // Rouvrir la page sur le bon téléphone ne change rien.
    expect(store.scan(login.code, 'alice', now)).toMatchObject({ ok: true });
  });

  it('exige un scan avant toute confirmation', () => {
    const { store, login } = setup();
    expect(store.confirm(login.code, 'alice', true, now)).toBe(false);
  });

  it('dit le refus à l’ordinateur, une fois', () => {
    const { store, login } = setup();
    store.scan(login.code, 'alice', now);
    store.confirm(login.code, 'alice', false, now);

    expect(store.poll(login.secret, now)).toEqual({ status: 'denied' });
    expect(store.poll(login.secret, now)).toEqual({ status: 'expired' });
  });

  it('laisse quelques secondes à chaque étape, pas plus', () => {
    const { store, login } = setup();
    expect(store.scan(login.code, 'alice', now + QR_LOGIN_TTL_MS)).toEqual({
      ok: false,
      reason: 'expired',
    });

    const next = store.start('Chrome · Windows', { now });
    if (!next) throw new Error('demande refusée');
    const scannedAt = now + 1_000;
    store.scan(next.code, 'alice', scannedAt);
    expect(
      store.confirm(next.code, 'alice', true, scannedAt + QR_LOGIN_CONFIRM_MS),
    ).toBe(false);

    const last = store.start('Chrome · Windows', { now });
    if (!last) throw new Error('demande refusée');
    store.scan(last.code, 'alice', now);
    store.confirm(last.code, 'alice', true, now);
    expect(store.poll(last.secret, now + QR_LOGIN_SETTLE_MS)).toEqual({
      status: 'expired',
    });
  });

  it('un nouveau code remplace le précédent', () => {
    const { store, login } = setup();
    const next = store.start('Chrome · Windows', {
      replaces: login.secret,
      now,
    });

    expect(next?.code).not.toBe(login.code);
    expect(store.scan(login.code, 'alice', now)).toMatchObject({ ok: false });
  });
});

describe('deviceLabel', () => {
  it('présente le navigateur et le système, sans détail superflu', () => {
    expect(
      deviceLabel(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0',
      ),
    ).toBe('Edge · Windows');
    expect(
      deviceLabel(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
      ),
    ).toBe('Safari · macOS');
    expect(deviceLabel(undefined)).toBe('Navigateur inconnu');
  });
});
