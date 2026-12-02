import {
  MAX_SCHEDULE_DELAY_MS,
  MIN_SCHEDULE_DELAY_MS,
} from './scheduled.constants';
import { scheduleMessageSchema, scheduleTimeError } from './scheduled.schemas';

const now = Date.parse('2026-01-01T12:00:00.000Z');

describe('scheduleTimeError (fenêtre d’envoi programmé)', () => {
  it('accepte entre une minute et sept jours', () => {
    expect(scheduleTimeError(now + MIN_SCHEDULE_DELAY_MS, now)).toBeNull();
    expect(scheduleTimeError(now + MAX_SCHEDULE_DELAY_MS, now)).toBeNull();
  });

  it('refuse le passé, l’immédiat et le trop lointain', () => {
    expect(scheduleTimeError(now - 1000, now)).toMatch(/une minute/);
    expect(scheduleTimeError(now + 10_000, now)).toMatch(/une minute/);
    expect(
      scheduleTimeError(now + MAX_SCHEDULE_DELAY_MS + 3_600_000, now),
    ).toMatch(/7 prochains jours/);
  });
});

describe('scheduleMessageSchema', () => {
  it('complète les champs facultatifs et convertit la date', () => {
    const parsed = scheduleMessageSchema.parse({
      id: 'abc-123',
      content: 'Salut',
      scheduledAt: '2026-01-01T13:00:00.000+01:00',
    });
    expect(parsed).toEqual({
      id: 'abc-123',
      content: 'Salut',
      attachmentIds: [],
      viewOnce: false,
      important: false,
      mentions: [],
      scheduledAt: now,
    });
  });

  it('refuse les champs inconnus et les ids douteux', () => {
    const base = { id: 'abc', scheduledAt: '2026-01-01T13:00:00Z' };
    expect(
      scheduleMessageSchema.safeParse({ ...base, authorId: 'x' }).success,
    ).toBe(false);
    expect(
      scheduleMessageSchema.safeParse({ ...base, id: '../etc' }).success,
    ).toBe(false);
    expect(
      scheduleMessageSchema.safeParse({ ...base, scheduledAt: 'demain' })
        .success,
    ).toBe(false);
  });
});
