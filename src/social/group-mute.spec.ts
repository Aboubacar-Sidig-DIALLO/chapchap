import { isMutedAt, muteFor, toGroupMute } from './group-mute';

const now = new Date('2026-01-15T12:00:00Z');

describe('Sourdine d’un groupe (règles)', () => {
  it('8 h et 1 semaine finissent à l’heure dite', () => {
    expect(muteFor('8h', now)).toEqual({
      muted: true,
      mutedUntil: new Date('2026-01-15T20:00:00Z'),
    });
    expect(muteFor('1w', now)).toEqual({
      muted: true,
      mutedUntil: new Date('2026-01-22T12:00:00Z'),
    });
  });

  it('« toujours » n’a pas de fin, et `null` lève la sourdine', () => {
    expect(muteFor('forever', now)).toEqual({ muted: true, mutedUntil: null });
    expect(muteFor(null, now)).toEqual({ muted: false, mutedUntil: null });
  });

  it('une sourdine échue ne compte plus', () => {
    const eightHours = muteFor('8h', now);
    expect(isMutedAt(eightHours, now)).toBe(true);
    expect(isMutedAt(eightHours, new Date('2026-01-15T19:59:59Z'))).toBe(true);
    expect(isMutedAt(eightHours, new Date('2026-01-15T20:00:00Z'))).toBe(false);
  });

  it('pour toujours, jusqu’à ce qu’on la lève', () => {
    expect(isMutedAt(muteFor('forever', now), new Date('2099-01-01'))).toBe(
      true,
    );
    expect(isMutedAt(muteFor(null, now), now)).toBe(false);
  });

  it('le membre ne voit que la sourdine en cours', () => {
    expect(toGroupMute(muteFor('8h', now), now)).toEqual({
      until: '2026-01-15T20:00:00.000Z',
    });
    expect(toGroupMute(muteFor('forever', now), now)).toEqual({ until: null });
    expect(
      toGroupMute(muteFor('8h', now), new Date('2026-01-16T00:00:00Z')),
    ).toBeNull();
    expect(toGroupMute(muteFor(null, now), now)).toBeNull();
  });
});
