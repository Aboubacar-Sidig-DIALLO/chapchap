import {
  actionsOfMessage,
  ALL_ALLOWED,
  canInvite,
  callAuthority,
  canModerateCall,
  canModerateMessage,
  canOverrule,
  DIRECT_RIGHTS,
  directRights,
  isCutOff,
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

  describe('canModerateCall', () => {
    it("laisse le propriétaire gérer tout le monde dans l'appel", () => {
      expect(canModerateCall('owner', 'admin')).toBe(true);
      expect(canModerateCall('owner', 'member')).toBe(true);
      expect(canModerateCall('owner', 'guest')).toBe(true);
    });

    it('laisse un administrateur gérer les membres et les invités, pas ses pairs', () => {
      expect(canModerateCall('admin', 'member')).toBe(true);
      expect(canModerateCall('admin', 'guest')).toBe(true);
      expect(canModerateCall('admin', 'admin')).toBe(false);
      expect(canModerateCall('admin', 'owner')).toBe(false);
    });

    it("ne donne rien aux membres, aux invités, ni à qui n'est plus là", () => {
      expect(canModerateCall('member', 'guest')).toBe(false);
      expect(canModerateCall('guest', 'guest')).toBe(false);
      expect(canModerateCall(undefined, 'member')).toBe(false);
      expect(canModerateCall('owner', 'owner')).toBe(false);
    });

    it("laisse l'hôte gérer membres et invités, sous le propriétaire et les administrateurs", () => {
      expect(canModerateCall('host', 'member')).toBe(true);
      expect(canModerateCall('host', 'guest')).toBe(true);
      expect(canModerateCall('host', 'admin')).toBe(false);
      expect(canModerateCall('admin', 'host')).toBe(true);
      expect(canModerateCall('owner', 'host')).toBe(true);
    });
  });

  describe('callAuthority', () => {
    it("ne donne la main à l'hôte qu'en l'absence du propriétaire et des administrateurs", () => {
      expect(callAuthority('host', ['host', 'member', 'guest'])).toBe('host');
      expect(callAuthority('host', ['host', 'admin'])).toBe('member');
      expect(callAuthority('host', ['host', 'owner'])).toBe('member');
      expect(callAuthority('admin', ['admin', 'owner'])).toBe('admin');
    });
  });

  describe('canOverrule', () => {
    it('ne laisse pas défaire une décision venue de plus haut', () => {
      expect(canOverrule('host', 'host')).toBe(true);
      expect(canOverrule('host', 'admin')).toBe(false);
      expect(canOverrule('admin', 'host')).toBe(true);
      expect(canOverrule('owner', 'admin')).toBe(true);
      expect(canOverrule('member', 'member')).toBe(false);
    });
  });

  describe('blocage entre amis', () => {
    it("laisse tout passer quand personne n'a bloqué l'autre", () => {
      expect(directRights(null)).toBe(DIRECT_RIGHTS);
      expect(isCutOff(DIRECT_RIGHTS)).toBe(false);
    });

    it('coupe tout, dans les deux sens, avec la raison propre à chacun', () => {
      const mine = directRights('by-me');
      const theirs = directRights('by-them');
      expect(isCutOff(mine)).toBe(true);
      expect(isCutOff(theirs)).toBe(true);
      expect(restrictionError(mine, ['write'])).toMatch(/débloquez-la/);
      expect(restrictionError(theirs, ['call'])).toBe(
        'Vous ne pouvez pas appeler cette personne pour le moment',
      );
      expect(restrictionError(theirs, ['voice'])).not.toBeNull();
    });
  });

  describe('groupe verrouillé', () => {
    it('ne laisse plus rien passer, pour personne, propriétaire compris', () => {
      for (const role of ['owner', 'admin', 'member'] as const) {
        const rights = rightsOf(role, ALL_ALLOWED, ALL_ALLOWED, true);
        expect(isCutOff(rights)).toBe(true);
        expect(restrictionError(rights, ['write'])).toMatch(/verrouillé/);
        expect(restrictionError(rights, ['call'])).toMatch(/verrouillé/);
      }
    });

    it('laisse la modération au propriétaire et aux administrateurs', () => {
      expect(rightsOf('admin', ALL_ALLOWED, ALL_ALLOWED, true).moderate).toBe(
        true,
      );
      expect(rightsOf('member', ALL_ALLOWED, ALL_ALLOWED, true).moderate).toBe(
        false,
      );
    });
  });

  describe('canModerateMessage (supprimer le message d’un autre)', () => {
    it('le propriétaire supprime ceux des administrateurs et des membres', () => {
      expect(canModerateMessage('owner', 'admin')).toBe(true);
      expect(canModerateMessage('owner', 'member')).toBe(true);
    });

    it('un administrateur ne touche ni au propriétaire, ni à un pair', () => {
      expect(canModerateMessage('admin', 'member')).toBe(true);
      expect(canModerateMessage('admin', 'owner')).toBe(false);
      expect(canModerateMessage('admin', 'admin')).toBe(false);
    });

    it('un simple membre ne modère pas', () => {
      expect(canModerateMessage('member', 'member')).toBe(false);
      expect(canModerateMessage(undefined, 'member')).toBe(false);
    });
  });
});
