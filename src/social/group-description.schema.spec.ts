import { groupDescriptionUpdateSchema } from './social.schemas';

describe('Présentation d’un groupe (validation)', () => {
  const parse = (body: unknown) => groupDescriptionUpdateSchema.safeParse(body);

  it('accepte quelques mots, ou un vocal', () => {
    expect(parse({ description: '  Le foot du dimanche  ' }).data).toEqual({
      description: 'Le foot du dimanche',
      voiceAttachmentId: null,
    });
    expect(parse({ voiceAttachmentId: 'a1' }).data).toEqual({
      description: null,
      voiceAttachmentId: 'a1',
    });
  });

  it('supprime la présentation quand rien n’est donné (ou un texte vide)', () => {
    const none = { description: null, voiceAttachmentId: null };
    expect(parse({}).data).toEqual(none);
    expect(parse({ description: '   ' }).data).toEqual(none);
  });

  it('refuse les deux à la fois, et un texte trop long', () => {
    expect(
      parse({ description: 'Salut', voiceAttachmentId: 'a1' }).success,
    ).toBe(false);
    expect(parse({ description: 'x'.repeat(301) }).success).toBe(false);
  });
});
