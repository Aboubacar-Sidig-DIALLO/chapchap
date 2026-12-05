import { addFriendSchema } from './social.schemas';

describe('Demande d’ami (validation)', () => {
  const parse = (body: unknown) => addFriendSchema.safeParse(body);

  it('accepte une demande sans mot, pour de bon', () => {
    expect(parse({}).data).toEqual({
      expiresAt: null,
      message: null,
      voiceAttachmentId: null,
    });
    expect(parse(undefined).data).toMatchObject({ message: null });
  });

  it('accepte une ligne, ou un vocal, espaces superflus retirés', () => {
    expect(parse({ message: '  Salut,   c’est moi  ' }).data).toMatchObject({
      message: 'Salut, c’est moi',
      voiceAttachmentId: null,
    });
    expect(parse({ voiceAttachmentId: 'a1' }).data).toMatchObject({
      message: null,
      voiceAttachmentId: 'a1',
    });
    expect(parse({ message: '   ' }).data).toMatchObject({ message: null });
  });

  it('refuse les deux à la fois, un texte trop long, et un champ inconnu', () => {
    expect(
      parse({ message: 'Salut', voiceAttachmentId: 'a1' }).success,
    ).toBe(false);
    expect(parse({ message: 'x'.repeat(201) }).success).toBe(false);
    expect(parse({ message: 'Salut', extra: true }).success).toBe(false);
  });
});
