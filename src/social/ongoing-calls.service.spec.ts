import type { Conversation } from './conversation-access.service';
import {
  type OngoingCallUpdate,
  OngoingCallsService,
} from './ongoing-calls.service';

const group: Conversation = {
  key: 'group:g1',
  type: 'group',
  title: 'Café',
  photoUrl: null,
  members: [],
  rightsByUser: {},
  rolesByUser: {},
  memberIds: ['ana', 'bob', 'cleo'],
  groupId: 'g1',
};
const ana = { id: 'ana', name: 'Ana' };
const bob = { id: 'bob', name: 'Bob' };
const START = '2026-11-25T10:00:00.000Z';

describe('OngoingCallsService', () => {
  let service: OngoingCallsService;
  let updates: OngoingCallUpdate[];

  beforeEach(() => {
    service = new OngoingCallsService();
    updates = [];
    service.changes$.subscribe((update) => updates.push(update));
  });

  it('annonce le début d’un appel avec celui qui le lance', () => {
    service.update(group, [ana], START);

    expect(service.viewFor(group.key, 'bob')).toEqual({
      startedAt: START,
      participants: [{ id: 'ana', name: 'Ana', image: null }],
      removedBy: null,
      flash: null,
    });
    expect(updates).toHaveLength(1);
    expect(updates[0].startedBy?.id).toBe('ana');
  });

  it('signale une arrivée sans refaire sonner', () => {
    service.update(group, [ana], START);
    service.update(group, [ana, bob], START);

    expect(updates).toHaveLength(2);
    expect(updates[1].startedBy).toBeNull();
    expect(
      updates[1].call?.view('cleo').participants.map((user) => user.id),
    ).toEqual(['ana', 'bob']);
  });

  it('ignore ce qui ne change pas les personnes présentes (micro, second onglet)', () => {
    service.update(group, [ana], START);
    service.update(group, [ana], START);
    service.update(group, [ana, ana], START);

    expect(updates).toHaveLength(1);
  });

  it('annonce la fin de l’appel, une seule fois', () => {
    service.update(group, [ana], START);
    service.update(group, [], START);
    service.update(group, [], null);

    expect(service.viewFor(group.key, 'ana')).toBeNull();
    expect(updates).toHaveLength(2);
    expect(updates[1].call).toBeNull();
  });

  it("relaie une invitation au direct, seulement s'il est en cours", () => {
    const invitations: unknown[] = [];
    service.invitations$.subscribe((invitation) =>
      invitations.push(invitation),
    );
    const by = { id: 'ana', name: 'Ana', image: null };

    service.invite(group, ['bob'], by);
    expect(invitations).toEqual([]);

    service.update(group, [ana], START);
    service.invite(group, ['bob'], by);
    expect(invitations).toEqual([
      { conversation: group, userIds: ['bob'], by },
    ]);
  });

  it('dit à la seule personne retirée qui l’a retirée, et signale son rajout', () => {
    service.update(group, [ana, bob], START);
    service.update(group, [ana], START, new Map([['bob', ana]]));

    const removed = updates[1].call;
    expect(removed?.view('bob').removedBy).toEqual({
      id: 'ana',
      name: 'Ana',
      image: null,
    });
    expect(removed?.view('cleo').removedBy).toBeNull();

    // Rajoutée (plus de retrait), sans autre changement : c'est annoncé.
    service.update(group, [ana], START);
    expect(updates).toHaveLength(3);
    expect(service.viewFor(group.key, 'bob')?.removedBy).toBeNull();
  });
});
