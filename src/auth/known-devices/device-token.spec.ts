import {
  hashDeviceToken,
  newDeviceToken,
  staleBefore,
  touchedBefore,
  trustExpiresAt,
} from './device-token';
import {
  KNOWN_DEVICE_IDLE_SECONDS,
  KNOWN_DEVICE_MAX_AGE_SECONDS,
  KNOWN_DEVICE_TOUCH_INTERVAL_SECONDS,
} from './known-devices.constants';

describe('jetons d’appareil de confiance', () => {
  const now = new Date('2026-11-30T12:00:00Z');

  it('tire un jeton différent à chaque fois, assez long pour ne pas être deviné', () => {
    const tokens = new Set(Array.from({ length: 50 }, newDeviceToken));
    expect(tokens.size).toBe(50);
    for (const token of tokens) {
      expect(token).toMatch(/^[\w-]{43}$/);
    }
  });

  it('garde une empreinte stable, qui ne contient pas le jeton', () => {
    const token = newDeviceToken();
    const hash = hashDeviceToken(token);
    expect(hash).toBe(hashDeviceToken(token));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain(token);
    expect(hashDeviceToken(newDeviceToken())).not.toBe(hash);
  });

  it('oublie un appareil resté inutilisé trop longtemps', () => {
    expect(now.getTime() - staleBefore(now).getTime()).toBe(
      KNOWN_DEVICE_IDLE_SECONDS * 1000,
    );
  });

  it('ne repousse l’échéance glissante qu’une fois par jour', () => {
    expect(now.getTime() - touchedBefore(now).getTime()).toBe(
      KNOWN_DEVICE_TOUCH_INTERVAL_SECONDS * 1000,
    );
    expect(touchedBefore(now).getTime()).toBeGreaterThan(
      staleBefore(now).getTime(),
    );
  });

  it('borne la confiance dans le temps, au-delà de l’échéance glissante', () => {
    expect(trustExpiresAt(now).getTime() - now.getTime()).toBe(
      KNOWN_DEVICE_MAX_AGE_SECONDS * 1000,
    );
    expect(KNOWN_DEVICE_MAX_AGE_SECONDS).toBeGreaterThan(
      KNOWN_DEVICE_IDLE_SECONDS,
    );
  });
});
