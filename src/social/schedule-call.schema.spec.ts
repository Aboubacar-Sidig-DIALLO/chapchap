import { scheduleCallSchema } from './social.schemas';

const at = '2026-12-05T19:00:00.000Z';

describe('Appel prévu : sujet et détails', () => {
  it('nettoie le sujet et les détails saisis', () => {
    const input = scheduleCallSchema.parse({
      at,
      title: '  Point   de la\tsemaine ',
      description: ' Ordre du jour :\r\n\r\n\r\n\r\n- budget  \n- vacances ',
    });

    expect(input.title).toBe('Point de la semaine');
    expect(input.description).toBe('Ordre du jour :\n\n- budget\n- vacances');
  });

  it('considère un texte vide, ou absent, comme aucun', () => {
    expect(
      scheduleCallSchema.parse({ at, title: '   ', description: '\n' }),
    ).toMatchObject({
      title: null,
      description: null,
    });
    expect(scheduleCallSchema.parse({ at })).toMatchObject({
      title: null,
      description: null,
    });
  });

  it('refuse un sujet ou des détails trop longs', () => {
    expect(
      scheduleCallSchema.safeParse({ at, title: 'a'.repeat(61) }).success,
    ).toBe(false);
    expect(
      scheduleCallSchema.safeParse({ at, description: 'a'.repeat(281) })
        .success,
    ).toBe(false);
  });
});

describe('Appel prévu : détails écrits ou de vive voix', () => {
  it('accepte des détails vocaux (un vocal déjà envoyé)', () => {
    expect(
      scheduleCallSchema.parse({ at, voiceAttachmentId: 'att-1' }),
    ).toMatchObject({
      description: null,
      voiceAttachmentId: 'att-1',
      keepVoice: false,
    });
  });

  it('garde les détails vocaux actuels sur demande', () => {
    expect(scheduleCallSchema.parse({ at, keepVoice: true })).toMatchObject({
      voiceAttachmentId: null,
      keepVoice: true,
    });
  });

  it('refuse l’écrit et la voix à la fois', () => {
    for (const both of [
      { description: 'Ordre du jour', voiceAttachmentId: 'att-1' },
      { description: 'Ordre du jour', keepVoice: true },
      { voiceAttachmentId: 'att-1', keepVoice: true },
    ]) {
      expect(scheduleCallSchema.safeParse({ at, ...both }).success).toBe(false);
    }
  });

  it('un texte vide ne compte pas : la voix reste permise', () => {
    expect(
      scheduleCallSchema.safeParse({
        at,
        description: '  ',
        voiceAttachmentId: 'att-1',
      }).success,
    ).toBe(true);
  });
});
