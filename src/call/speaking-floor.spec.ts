import { SpeakingFloor } from './speaking-floor';

const owner = { id: 'owner', name: 'Olga' };

describe('SpeakingFloor', () => {
  it('donne aussitôt la parole libre, puis met les suivants en file', () => {
    const floor = new SpeakingFloor(owner);
    expect(floor.request('ana')).toBe(true);
    expect(floor.request('bob')).toBe(true);
    expect(floor.request('cleo')).toBe(true);

    expect(floor.toState()).toEqual({
      enabledBy: owner,
      speakerId: 'ana',
      queue: ['bob', 'cleo'],
    });
    // Déjà orateur ou déjà en file : rien ne change.
    expect(floor.request('ana')).toBe(false);
    expect(floor.request('bob')).toBe(false);
  });

  it('passe la parole au suivant, dans l’ordre des demandes, à la fin d’un tour', () => {
    const floor = new SpeakingFloor(owner);
    floor.request('ana');
    floor.request('bob');
    floor.request('cleo');

    floor.endTurn();
    expect(floor.speakerId).toBe('bob');
    floor.endTurn();
    expect(floor.speakerId).toBe('cleo');
    floor.endTurn();
    expect(floor.speakerId).toBeNull();
    // Parole libre : pas de tour à terminer.
    expect(floor.endTurn()).toBe(false);
  });

  it('laisse retirer sa demande', () => {
    const floor = new SpeakingFloor(owner);
    floor.request('ana');
    floor.request('bob');
    expect(floor.cancel('bob')).toBe(true);
    expect(floor.cancel('bob')).toBe(false);
    floor.endTurn();
    expect(floor.speakerId).toBeNull();
  });

  it('donne la parole à quelqu’un de précis, hors de la file', () => {
    const floor = new SpeakingFloor(owner);
    floor.request('ana');
    floor.request('bob');
    floor.request('cleo');

    expect(floor.give('cleo')).toBe(true);
    // Ana perd la parole ; Cleo quitte la file ; Bob reste le suivant.
    expect(floor.toState()).toMatchObject({
      speakerId: 'cleo',
      queue: ['bob'],
    });
    expect(floor.give('cleo')).toBe(false);
  });

  it('un départ libère sa place, ou passe la parole s’il parlait', () => {
    const floor = new SpeakingFloor(owner);
    floor.request('ana');
    floor.request('bob');
    floor.request('cleo');

    expect(floor.forget('bob')).toBe(true);
    expect(floor.toState().queue).toEqual(['cleo']);
    expect(floor.forget('ana')).toBe(true);
    expect(floor.speakerId).toBe('cleo');
    expect(floor.forget('inconnu')).toBe(false);
  });
});
