import {
  actionsOfMessage,
  ALL_ALLOWED,
  canInvite,
  confirmsGroupName,
  restrictionError,
  rightsOf,
  roleOf,
} from './group-rights';

describe('group rights', () => {
  describe('roleOf', () => {
    it("désigne le propriétaire d'après le groupe, quel que soit son rôle enregistré", () => {
      expect(roleOf('ana', { userId: 'ana', role: 'MEMBER' })).toBe('owner');
      expect(roleOf('ana', { userId: 'bob', role: 'ADMIN' })).toBe('admin');
      expect(roleOf('ana', { userId: 'eve', role: 'MEMBER' })).toBe('member');
    });
  });

  describe('canInvite', () => {
    const members = [
      { userId: 'ana', role: 'MEMBER' as const },
      { userId: 'bob', role: 'ADMIN' as const },
      { userId: 'eve', role: 'MEMBER' as const },
    ];

    it('réserve les invitations au propriétaire et aux administrateurs', () => {
      expect(canInvite('ana', members, 'ana')).toBe(true);
      expect(canInvite('ana', members, 'bob')).toBe(true);
      expect(canInvite('ana', members, 'eve')).toBe(false);
    });

    it("rend caduques les invitations d'un auteur parti du groupe", () => {
      expect(canInvite('ana', members, 'zoe')).toBe(false);
    });
  });

  describe('rightsOf', () => {
    const closed = { write: false, voice: false, call: false };

    it('ne restreint jamais le propriétaire ni un administrateur, qui modèrent', () => {
      for (const role of ['owner', 'admin'] as const) {
        expect(rightsOf(role, closed, closed)).toEqual({
          moderate: true,
          restrictions: { write: null, voice: null, call: null },
        });
      }
    });

    it("restreint un membre par le groupe d'abord, puis à titre personnel", () => {
      const rights = rightsOf(
        'member',
        { write: false, voice: true, call: true },
        { write: false, voice: false, call: true },
      );
      expect(rights).toEqual({
        moderate: false,
        restrictions: { write: 'group', voice: 'personal', call: null },
      });
    });

    it('laisse tout faire à un membre sans restriction, sauf modérer', () => {
      expect(rightsOf('member', ALL_ALLOWED, ALL_ALLOWED).moderate).toBe(false);
    });
  });

  describe('actionsOfMessage', () => {
    it('distingue un vocal de ce qui s’écrit (texte, fichiers)', () => {
      expect(actionsOfMessage('', [{ voice: {} }])).toEqual(['voice']);
      expect(actionsOfMessage('salut', [])).toEqual(['write']);
      expect(actionsOfMessage('', [{}])).toEqual(['write']);
      expect(actionsOfMessage('regarde', [{ voice: {} }, {}])).toEqual([
        'write',
        'voice',
      ]);
    });
  });

  describe('restrictionError', () => {
    it('explique la première action interdite', () => {
      const rights = rightsOf(
        'member',
        { write: true, voice: false, call: true },
        { write: true, voice: true, call: false },
      );
      expect(restrictionError(rights, ['write'])).toBeNull();
      expect(restrictionError(rights, ['voice'])).toMatch(/administrateurs/);
      expect(restrictionError(rights, ['call'])).toMatch(/ne pouvez plus/);
    });
  });

  describe('confirmsGroupName', () => {
    it('accepte le nom recopié, sans tenir compte de la casse ni des espaces', () => {
      expect(confirmsGroupName('Les Copains', 'Les Copains')).toBe(true);
      expect(confirmsGroupName('  les   copains ', 'Les Copains')).toBe(true);
      // Accent composé (clavier mobile) ou précomposé : même lettre.
      expect(confirmsGroupName('été', 'été')).toBe(true);
    });

    it('refuse un autre nom, un nom partiel ou vide', () => {
      expect(confirmsGroupName('Les Copain', 'Les Copains')).toBe(false);
      expect(confirmsGroupName('Les Copines', 'Les Copains')).toBe(false);
      expect(confirmsGroupName('ete', 'été')).toBe(false);
      expect(confirmsGroupName('', 'Les Copains')).toBe(false);
      expect(confirmsGroupName('', '   ')).toBe(false);
    });
  });
});
