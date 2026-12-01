import { lifetimeError } from './group-lifetime';

const now = Date.parse('2026-12-05T20:00:00.000Z');
const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

describe('Durée de vie d’un groupe éphémère', () => {
  it('accepte une fin entre 15 minutes et 30 jours plus tard', () => {
    expect(lifetimeError(new Date(now + 15 * MINUTE_MS), now)).toBeNull();
    expect(lifetimeError(new Date(now + 2 * DAY_MS), now)).toBeNull();
    expect(lifetimeError(new Date(now + 30 * DAY_MS), now)).toBeNull();
  });

  it('refuse une fin passée, trop proche ou trop lointaine', () => {
    expect(lifetimeError(new Date(now - MINUTE_MS), now)).not.toBeNull();
    expect(lifetimeError(new Date(now + 14 * MINUTE_MS), now)).not.toBeNull();
    expect(lifetimeError(new Date(now + 31 * DAY_MS), now)).not.toBeNull();
    expect(lifetimeError(new Date(Number.NaN), now)).not.toBeNull();
  });
});
