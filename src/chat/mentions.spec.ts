import {
  isMentioned,
  MAX_MENTIONS_PER_MESSAGE,
  mentionedNames,
  parseMentions,
} from './mentions';

const abou = { id: 'abou', name: 'Abou', image: null };
const aboubacar = { id: 'aboubacar', name: 'Aboubacar Diallo', image: null };
const awa = { id: 'awa', name: 'Awa', image: null };
const members = [abou, aboubacar, awa];

describe('Mentions', () => {
  describe('mentionedNames', () => {
    const names = (content: string, candidates = ['Awa']) => [
      ...mentionedNames(content, candidates),
    ];

    it('reconnaît « @Nom » au début, au milieu ou en fin de texte', () => {
      expect(names('@Awa salut')).toEqual(['Awa']);
      expect(names('Salut @Awa, ça va ?')).toEqual(['Awa']);
      expect(names('Merci @Awa')).toEqual(['Awa']);
      expect(names('(@Awa)')).toEqual(['Awa']);
    });

    it('accepte un nom en plusieurs mots', () => {
      expect(names('@Aboubacar Diallo tu viens ?', [aboubacar.name])).toEqual([
        aboubacar.name,
      ]);
    });

    it('ne confond pas un nom avec le début d’un autre', () => {
      expect(names('@Aboubacar Diallo', ['Abou'])).toEqual([]);
      expect(names('@Abou Bakr', ['Abou', 'Abou Bakr'])).toEqual(['Abou Bakr']);
      expect(names('@Abou et @Abou Bakr', ['Abou', 'Abou Bakr'])).toEqual([
        'Abou',
        'Abou Bakr',
      ]);
    });

    it('ignore une adresse e-mail et un nom sans « @ »', () => {
      expect(names('ecris à awa@Awa.fr')).toEqual([]);
      expect(names('Awa est là')).toEqual([]);
      expect(names('@', [''])).toEqual([]);
    });
  });

  describe('parseMentions', () => {
    it('sans mention : aucune', () => {
      expect(parseMentions(undefined, 'Salut', members, 'awa')).toEqual({
        ok: true,
        mentions: [],
      });
    });

    it('garde les membres dont le « @Nom » est dans le texte, avec le nom du serveur', () => {
      expect(
        parseMentions(
          ['abou', 'aboubacar'],
          '@Abou et @Aboubacar Diallo',
          members,
          'awa',
        ),
      ).toEqual({
        ok: true,
        mentions: [
          { id: 'abou', name: 'Abou' },
          { id: 'aboubacar', name: 'Aboubacar Diallo' },
        ],
      });
    });

    it('écarte l’auteur, les non-membres et les noms effacés du texte', () => {
      expect(
        parseMentions(
          ['awa', 'intrus', 'abou'],
          '@Awa @Intrus',
          members,
          'awa',
        ),
      ).toEqual({ ok: true, mentions: [] });
    });

    it('refuse ce qui n’est pas une liste d’ids, ou une liste trop longue', () => {
      expect(parseMentions('abou', '@Abou', members, 'awa').ok).toBe(false);
      expect(parseMentions([42], '@Abou', members, 'awa').ok).toBe(false);
      const tooMany = Array.from(
        { length: MAX_MENTIONS_PER_MESSAGE + 1 },
        (_, index) => `id-${index}`,
      );
      expect(parseMentions(tooMany, '@Abou', members, 'awa').ok).toBe(false);
    });

    it('ne mentionne personne entre amis (aucun membre mentionnable)', () => {
      expect(parseMentions(['abou'], '@Abou', [], 'awa')).toEqual({
        ok: true,
        mentions: [],
      });
    });
  });

  it('isMentioned : dit si un utilisateur est mentionné dans un message', () => {
    const message = { mentions: [{ id: 'abou', name: 'Abou' }] };
    expect(isMentioned(message, 'abou')).toBe(true);
    expect(isMentioned(message, 'awa')).toBe(false);
    expect(isMentioned({}, 'abou')).toBe(false);
  });
});
