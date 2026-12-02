import {
  DEFAULT_QUOTA_LIMITS,
  decideMailQuota,
  type MailQuotaLimits,
  type SendHistory,
} from './mail-quota.policy';

const limits: MailQuotaLimits = {
  ...DEFAULT_QUOTA_LIMITS,
  globalPerHour: 100,
  globalPerDay: 500,
};
const now = new Date('2026-12-02T12:00:00Z');
const ago = (seconds: number) => new Date(now.getTime() - seconds * 1000);
const empty = { count: 0, oldest: null };

function history(overrides: Partial<SendHistory> = {}): SendHistory {
  return {
    recipient: [],
    ipHour: empty,
    ipDay: empty,
    globalHour: empty,
    globalDay: empty,
    ...overrides,
  };
}

describe('plafonds d’envoi d’emails', () => {
  it('envoie le premier email aussitôt, puis impose 30 s', () => {
    expect(decideMailQuota(history(), limits, now)).toEqual({
      allowed: true,
      nextIn: 30,
    });
  });

  it('allonge l’attente à chaque nouvel email au même destinataire', () => {
    expect(
      decideMailQuota(history({ recipient: [ago(10)] }), limits, now),
    ).toEqual({ allowed: false, reason: 'recipient', retryIn: 20 });

    const afterThree = history({ recipient: [ago(900), ago(600), ago(100)] });
    expect(decideMailQuota(afterThree, limits, now)).toEqual({
      allowed: false,
      reason: 'recipient',
      retryIn: 20,
    });

    const twoSent = history({ recipient: [ago(600), ago(200)] });
    expect(decideMailQuota(twoSent, limits, now)).toEqual({
      allowed: true,
      nextIn: 120,
    });
  });

  it('plafonne un destinataire sur 24 h', () => {
    const full = history({
      recipient: Array.from({ length: 8 }, (_, i) => ago(80_000 - i * 3600)),
    });
    const decision = decideMailQuota(full, limits, now);
    expect(decision).toMatchObject({ allowed: false, reason: 'recipient' });
    expect(decision.allowed || decision.retryIn).toBe(86_400 - 80_000);
  });

  it('plafonne une même adresse IP, quel que soit le destinataire', () => {
    const decision = decideMailQuota(
      history({ ipHour: { count: 10, oldest: ago(3000) } }),
      limits,
      now,
    );
    expect(decision).toEqual({ allowed: false, reason: 'ip', retryIn: 600 });
  });

  it('coupe tout envoi au-delà du plafond global, garde-fou du budget', () => {
    const decision = decideMailQuota(
      history({ globalDay: { count: 500, oldest: ago(3600) } }),
      limits,
      now,
    );
    expect(decision).toMatchObject({ allowed: false, reason: 'global' });
  });

  it('ignore l’adresse IP quand elle est inconnue', () => {
    expect(
      decideMailQuota(history({ ipHour: null, ipDay: null }), limits, now),
    ).toMatchObject({ allowed: true });
  });
});
