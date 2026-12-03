import { ChatService } from '../chat/chat.service';
import type { Conversation } from '../social/conversation-access.service';
import { OngoingCallsService } from '../social/ongoing-calls.service';
import type { CallTransport } from './call-transport';
import { CallCoordinator } from './call.coordinator';
import { CallService, RING_AGAIN_AFTER_MS } from './call.service';

const group: Conversation = {
  key: 'group:g1',
  type: 'group',
  title: 'Projet',
  photoUrl: null,
  memberIds: ['alice', 'bob'],
  members: [],
  rightsByUser: {},
  rolesByUser: { alice: 'owner', bob: 'member' },
  groupId: 'g1',
};
const alice = { id: 'alice', name: 'Alice' };
const bob = { id: 'bob', name: 'Bob' };
const paul = { id: 'guest:1', name: 'Paul', isGuest: true };
const media = { audio: true, video: false };

function setup() {
  const callService = new CallService();
  const chatService = new ChatService();
  const transport = {
    participants: jest.fn(),
    floor: jest.fn(),
    flash: jest.fn(),
    floorRevoked: jest.fn(),
    signal: jest.fn(),
    reaction: jest.fn(),
    ended: jest.fn(),
    newMessage: jest.fn(),
    muted: jest.fn(),
    unmuted: jest.fn(),
    readmitted: jest.fn(),
    removed: jest.fn(),
  };
  const ongoingCalls = new OngoingCallsService();
  const coordinator = new CallCoordinator(
    callService,
    chatService,
    ongoingCalls,
    transport as unknown as CallTransport,
  );
  const ended: string[] = [];
  coordinator.ended$.subscribe((key) => ended.push(key));
  const join = (peerId: string, user: typeof alice) =>
    coordinator.join(callService.room(group), { peerId, user }, media);
  return {
    coordinator,
    callService,
    chatService,
    ongoingCalls,
    transport,
    ended,
    join,
  };
}

describe('CallCoordinator (invités d’un appel de groupe)', () => {
  it('l’appel continue tant qu’il reste un membre avec l’invité', () => {
    const { coordinator, callService, join, ended } = setup();
    join('p-alice', alice);
    join('p-bob', bob);
    join('p-paul', paul);

    coordinator.leave(group.key, 'p-alice');
    expect(
      callService
        .find(group.key)
        ?.list()
        .map((p) => p.peerId),
    ).toEqual(['p-bob', 'p-paul']);
    expect(ended).toEqual([]);
  });

  it('un invité ne reste jamais seul : sans membre, l’appel prend fin pour lui', () => {
    const { coordinator, callService, transport, chatService, join, ended } =
      setup();
    join('p-alice', alice);
    join('p-paul', paul);

    coordinator.leave(group.key, 'p-alice');
    expect(transport.ended).toHaveBeenCalledWith(['p-paul']);
    expect(callService.find(group.key)).toBeNull();
    // Fin annoncée (accès des invités effacés), trace déposée au nom d'un membre.
    expect(ended).toEqual([group.key]);
    const [trace] = chatService.conversation(group.key).getHistory();
    expect(trace.author).toEqual(alice);
    expect(trace.call?.participants).toEqual([alice, paul]);
  });

  it('le départ d’un invité ne termine pas l’appel', () => {
    const { coordinator, callService, join, ended } = setup();
    join('p-alice', alice);
    join('p-paul', paul);
    coordinator.leave(group.key, 'p-paul');
    expect(callService.find(group.key)?.hasMembers()).toBe(true);
    expect(ended).toEqual([]);
  });

  it('ne relaie un signal qu’entre participants du même appel', () => {
    const { coordinator, transport, join } = setup();
    join('p-alice', alice);
    join('p-paul', paul);

    coordinator.signal(group.key, 'p-paul', { peerId: 'p-alice', data: {} });
    expect(transport.signal).toHaveBeenCalledWith('p-alice', {
      peerId: 'p-paul',
      data: {},
    });

    transport.signal.mockClear();
    coordinator.signal(group.key, 'p-paul', { peerId: 'ailleurs', data: {} });
    coordinator.signal(group.key, 'intrus', { peerId: 'p-alice', data: {} });
    expect(transport.signal).not.toHaveBeenCalled();
  });
});

describe('CallCoordinator (gestion du direct par le propriétaire et les administrateurs)', () => {
  it('donne à chaque participant sa place dans le groupe', () => {
    const { callService, join } = setup();
    join('p-alice', alice);
    join('p-bob', bob);
    join('p-paul', paul);
    expect(
      callService
        .find(group.key)
        ?.list()
        .map((p) => p.role),
    ).toEqual(['owner', 'member', 'guest']);
  });

  it('coupe un micro : le participant est prévenu, tous le voient coupé', () => {
    const { coordinator, callService, transport, join } = setup();
    join('p-alice', alice);
    join('p-bob', bob);
    const room = callService.find(group.key)!;

    coordinator.mute(room, 'p-bob', alice);
    expect(transport.muted).toHaveBeenCalledWith('p-bob', { by: alice });
    expect(room.get('p-bob')?.audio).toBe(false);

    // Déjà coupé : rien à refaire, personne à prévenir.
    transport.muted.mockClear();
    coordinator.mute(room, 'p-bob', alice);
    expect(transport.muted).not.toHaveBeenCalled();
  });

  it('retire un membre, qui ne peut plus revenir tant que l’appel dure', () => {
    const { coordinator, callService, transport, join } = setup();
    join('p-alice', alice);
    join('p-bob', bob);
    const room = callService.find(group.key)!;

    coordinator.remove(room, 'p-bob', alice);
    expect(transport.removed).toHaveBeenCalledWith(
      group.key,
      expect.objectContaining({ peerId: 'p-bob' }),
      { by: alice },
    );
    expect(room.has('p-bob')).toBe(false);
    // Depuis un autre onglet non plus.
    expect(join('p-bob-2', bob)).toEqual({
      ok: false,
      error: expect.stringContaining('retiré') as string,
    });
  });

  it('le prochain appel repart de zéro : la personne retirée peut y entrer', () => {
    const { coordinator, callService, join } = setup();
    join('p-alice', alice);
    join('p-bob', bob);
    coordinator.remove(callService.find(group.key)!, 'p-bob', alice);
    coordinator.leave(group.key, 'p-alice');

    expect(join('p-bob', bob).ok).toBe(true);
  });

  it('les rôles suivent les changements du groupe', () => {
    const { coordinator, callService, transport, join } = setup();
    join('p-alice', alice);
    join('p-bob', bob);
    transport.participants.mockClear();

    coordinator.updateConversation({
      ...group,
      rolesByUser: { alice: 'owner', bob: 'admin' },
    });
    expect(callService.find(group.key)?.get('p-bob')?.role).toBe('admin');
    expect(transport.participants).toHaveBeenCalled();
  });

  describe('micro bloqué par le propriétaire ou un administrateur', () => {
    function inCall() {
      const ctx = setup();
      ctx.join('p-alice', alice);
      ctx.join('p-bob', bob);
      const room = ctx.callService.find(group.key)!;
      ctx.coordinator.mute(room, 'p-bob', alice);
      return { ...ctx, room };
    }

    it('reste coupé : le participant ne peut pas le rallumer lui-même', () => {
      const { coordinator, room } = inCall();
      expect(room.get('p-bob')?.micLockedBy).toEqual(alice);

      coordinator.setMedia(group.key, 'p-bob', { audio: true, video: true });
      // La caméra reste à lui ; le micro, non.
      expect(room.get('p-bob')).toMatchObject({ audio: false, video: true });
    });

    it('reste coupé en revenant, ou depuis un autre onglet', () => {
      const { coordinator, room, join } = inCall();
      coordinator.leave(group.key, 'p-bob');
      join('p-bob-2', bob);
      expect(room.get('p-bob-2')).toMatchObject({
        audio: false,
        micLockedBy: alice,
      });
    });

    it('seuls eux le réactivent : le participant est prévenu et retrouve la main', () => {
      const { coordinator, room, transport } = inCall();
      coordinator.unmute(room, 'p-bob', alice);
      expect(transport.unmuted).toHaveBeenCalledWith('p-bob', { by: alice });
      expect(room.get('p-bob')?.micLockedBy).toBeNull();

      coordinator.setMedia(group.key, 'p-bob', { audio: true, video: false });
      expect(room.get('p-bob')?.audio).toBe(true);

      // Rien à réactiver : personne à prévenir.
      transport.unmuted.mockClear();
      coordinator.unmute(room, 'p-bob', alice);
      expect(transport.unmuted).not.toHaveBeenCalled();
    });

    it('le prochain appel repart micro libre', () => {
      const { coordinator, callService, join } = inCall();
      coordinator.leave(group.key, 'p-bob');
      coordinator.leave(group.key, 'p-alice');

      join('p-bob', bob);
      expect(callService.find(group.key)?.get('p-bob')).toMatchObject({
        audio: true,
        micLockedBy: null,
      });
    });
  });

  describe('faire venir les autres membres', () => {
    function inCall() {
      const ctx = setup();
      ctx.join('p-alice', alice);
      const room = ctx.callService.find(group.key)!;
      return { ...ctx, room };
    }

    it('fait sonner les absents, pas ceux qui sont déjà là', () => {
      const { room } = inCall();
      expect(room.canRing('bob')).toBe(true);
      expect(room.canRing('alice')).toBe(false);
    });

    it('ne refait pas sonner aussitôt la même personne', () => {
      const { coordinator, room } = inCall();
      coordinator.ring(room, ['bob'], alice);
      const now = Date.now();
      expect(room.canRing('bob', now + 1_000)).toBe(false);
      expect(room.canRing('bob', now + RING_AGAIN_AFTER_MS)).toBe(true);
    });

    it('une personne retirée sort du direct : elle n’y est plus, et n’y revient pas d’elle-même', () => {
      const { coordinator, room, join } = inCall();
      join('p-bob', bob);
      coordinator.remove(room, 'p-bob', alice);

      expect(room.hasUser('bob')).toBe(false);
      expect(join('p-bob', bob).ok).toBe(false);
    });

    it('son accueil le sait : aucun « Rejoindre », jusqu’à son rajout', () => {
      const { coordinator, room, ongoingCalls, join } = inCall();
      join('p-bob', bob);
      coordinator.remove(room, 'p-bob', alice);
      expect(ongoingCalls.viewFor(group.key, 'bob')?.removedBy?.id).toBe(
        'alice',
      );

      coordinator.ring(room, ['bob'], alice);
      expect(ongoingCalls.viewFor(group.key, 'bob')?.removedBy).toBeNull();
    });

    it('le propriétaire ou un administrateur peut la rajouter à tout moment', () => {
      const { coordinator, room, transport, join } = inCall();
      join('p-bob', bob);
      coordinator.remove(room, 'p-bob', alice);

      // Retirée, elle peut sonner : c'est ainsi qu'on la rajoute.
      expect(room.canRing('bob')).toBe(true);
      coordinator.ring(room, ['bob'], alice);
      expect(transport.readmitted).toHaveBeenCalledWith(group.key, ['bob'], {
        by: alice,
      });
      expect(join('p-bob', bob).ok).toBe(true);
    });

    it('rajouter quelqu’un qui n’a pas été retiré ne prévient de rien de plus', () => {
      const { coordinator, room, transport } = inCall();
      coordinator.ring(room, ['bob'], alice);
      expect(transport.readmitted).not.toHaveBeenCalled();
    });
  });

  describe('tour de parole', () => {
    function withFloor() {
      const ctx = setup();
      ctx.join('p-alice', alice);
      ctx.join('p-bob', bob);
      ctx.join('p-paul', paul);
      const room = ctx.callService.find(group.key)!;
      ctx.coordinator.setFloorMode(room, true, alice);
      return { ...ctx, room };
    }

    it('coupe tous les micros à l’activation, et l’annonce à tous', () => {
      const { room, transport } = withFloor();
      expect(room.list().every((participant) => !participant.audio)).toBe(true);
      expect(transport.floor).toHaveBeenLastCalledWith(group.key, {
        enabledBy: alice,
        speakerId: null,
        queue: [],
      });
    });

    it('seul l’orateur peut ouvrir son micro', () => {
      const { coordinator, room } = withFloor();
      coordinator.floorForSelf(group.key, 'p-bob', 'request');
      coordinator.floorForSelf(group.key, 'p-paul', 'request');

      coordinator.setMedia(group.key, 'p-bob', media);
      coordinator.setMedia(group.key, 'p-paul', media);
      expect(room.get('p-bob')?.audio).toBe(true);
      expect(room.get('p-paul')?.audio).toBe(false);
    });

    it('à la fin d’un tour, la parole passe au suivant et l’ancien orateur se tait', () => {
      const { coordinator, room } = withFloor();
      coordinator.floorForSelf(group.key, 'p-bob', 'request');
      coordinator.floorForSelf(group.key, 'p-paul', 'request');
      coordinator.setMedia(group.key, 'p-bob', media);

      // Seul l’orateur rend la parole.
      expect(coordinator.floorForSelf(group.key, 'p-paul', 'release').ok).toBe(
        false,
      );
      expect(coordinator.floorForSelf(group.key, 'p-bob', 'release').ok).toBe(
        true,
      );
      expect(room.floorState()?.speakerId).toBe(paul.id);
      expect(room.get('p-bob')?.audio).toBe(false);
    });

    it('l’orateur qui part passe la parole au suivant', () => {
      const { coordinator, room } = withFloor();
      coordinator.floorForSelf(group.key, 'p-bob', 'request');
      coordinator.floorForSelf(group.key, 'p-paul', 'request');
      coordinator.leave(group.key, 'p-bob');
      expect(room.floorState()?.speakerId).toBe(paul.id);
    });

    it('un micro bloqué ne demande pas la parole ; la recevoir le réactive', () => {
      const { coordinator, room, transport } = withFloor();
      coordinator.mute(room, 'p-bob', alice);
      expect(coordinator.floorForSelf(group.key, 'p-bob', 'request').ok).toBe(
        false,
      );

      coordinator.unmute(room, 'p-bob', alice);
      coordinator.changeFloor(room, (floor) => floor.give(bob.id));
      expect(transport.unmuted).toHaveBeenCalled();
      expect(room.floorState()?.speakerId).toBe(bob.id);
    });

    it('le propriétaire retire la parole à qui la monopolise : elle passe au suivant', () => {
      const { coordinator, room, transport } = withFloor();
      coordinator.floorForSelf(group.key, 'p-bob', 'request');
      coordinator.floorForSelf(group.key, 'p-paul', 'request');
      coordinator.setMedia(group.key, 'p-bob', media);

      coordinator.revokeFloor(room, alice);
      expect(room.floorState()?.speakerId).toBe(paul.id);
      expect(room.get('p-bob')?.audio).toBe(false);
      expect(transport.floorRevoked).toHaveBeenCalledWith('p-bob', {
        by: alice,
      });
    });

    it('donner la parole à un autre la retire à l’orateur, qui le sait', () => {
      const { coordinator, room, transport } = withFloor();
      coordinator.floorForSelf(group.key, 'p-bob', 'request');

      coordinator.giveFloor(room, 'p-paul', alice);
      expect(room.floorState()?.speakerId).toBe(paul.id);
      expect(transport.floorRevoked).toHaveBeenCalledWith('p-bob', {
        by: alice,
      });
    });

    it('se retirer la parole à soi-même ne prévient personne', () => {
      const { coordinator, room, transport } = withFloor();
      coordinator.giveFloor(room, 'p-alice', alice);
      coordinator.revokeFloor(room, alice);
      expect(room.floorState()?.speakerId).toBeNull();
      expect(transport.floorRevoked).not.toHaveBeenCalled();
    });

    it('désactivé, chacun reprend la main sur son micro', () => {
      const { coordinator, room } = withFloor();
      coordinator.setFloorMode(room, false, alice);
      expect(room.floorState()).toBeNull();
      coordinator.setMedia(group.key, 'p-paul', media);
      expect(room.get('p-paul')?.audio).toBe(true);
    });
  });
});
