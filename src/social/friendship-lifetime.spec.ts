import {
  endingNoticeAtStart,
  FRIENDSHIP_LIFETIME_MS,
  friendshipKeepField,
  friendshipLifetimeError,
} from './friendship-lifetime';

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

describe('friendshipKeepField', () => {
  it('donne à chacun sa colonne, quel que soit l’ordre des arguments', () => {
    expect(friendshipKeepField('alice', 'bob')).toBe('userAKeepsAt');
    expect(friendshipKeepField('bob', 'alice')).toBe('userBKeepsAt');
  });
});

describe('friendshipLifetimeError', () => {
  const now = Date.parse('2026-12-04T20:00:00Z');

  it('accepte une fin entre 15 minutes et 30 jours', () => {
    expect(friendshipLifetimeError(new Date(now + 15 * MINUTE_MS), now)).toBe(
      null,
    );
    expect(friendshipLifetimeError(new Date(now + 30 * DAY_MS), now)).toBe(
      null,
    );
  });

  it('accepte explicitement les repères semaine et mois côté backend', () => {
    expect(
      friendshipLifetimeError(new Date(now + FRIENDSHIP_LIFETIME_MS.week), now),
    ).toBe(null);
    expect(
      friendshipLifetimeError(
        new Date(now + FRIENDSHIP_LIFETIME_MS.month),
        now,
      ),
    ).toBe(null);
  });

  it('refuse une fin trop proche ou trop lointaine, avec son propre message', () => {
    expect(
      friendshipLifetimeError(new Date(now + 5 * MINUTE_MS), now),
    ).not.toBeNull();
    expect(
      friendshipLifetimeError(
        new Date(now + FRIENDSHIP_LIFETIME_MS.month + MINUTE_MS),
        now,
      ),
    ).toBe('Une amitié tempo dure au plus 30 jours');
  });
});

describe('endingNoticeAtStart', () => {
  const now = new Date('2026-12-04T20:00:00Z');

  it('tient un lien court pour déjà annoncé', () => {
    const end = new Date(now.getTime() + 90 * MINUTE_MS);
    expect(endingNoticeAtStart(end, now)).toEqual(now);
  });

  it('laisse un lien plus long être annoncé une heure avant la fin', () => {
    const end = new Date(now.getTime() + FRIENDSHIP_LIFETIME_MS.day);
    expect(endingNoticeAtStart(end, now)).toBeNull();
  });
});
