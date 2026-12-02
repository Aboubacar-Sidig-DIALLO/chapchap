import { scheduledCallError } from './scheduled-call';

const now = Date.parse('2026-12-05T18:00:00.000Z');
const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

describe('Heure d’un appel de groupe prévu', () => {
  it('accepte une heure entre une minute et un an plus tard', () => {
    expect(scheduledCallError(new Date(now + MINUTE_MS), now)).toBeNull();
    expect(
      scheduledCallError(new Date(now + 2 * 60 * MINUTE_MS), now),
    ).toBeNull();
    expect(scheduledCallError(new Date(now + 45 * DAY_MS), now)).toBeNull();
    expect(scheduledCallError(new Date(now + 365 * DAY_MS), now)).toBeNull();
  });

  it('tolère une horloge de téléphone un peu en retard', () => {
    expect(scheduledCallError(new Date(now + 50 * 1000), now)).toBeNull();
  });

  it('refuse une heure passée, trop proche ou trop lointaine', () => {
    expect(scheduledCallError(new Date(now - MINUTE_MS), now)).not.toBeNull();
    expect(scheduledCallError(new Date(now + 10 * 1000), now)).not.toBeNull();
    expect(
      scheduledCallError(new Date(now + 400 * DAY_MS), now),
    ).not.toBeNull();
    expect(scheduledCallError(new Date(Number.NaN), now)).not.toBeNull();
  });
});
