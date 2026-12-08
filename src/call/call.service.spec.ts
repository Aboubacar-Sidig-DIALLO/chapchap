import type { Conversation } from '../social/conversation-access.service';
import { CallRoom, MUTED_ARRIVAL_FROM } from './call.service';

const direct: Conversation = {
  key: 'direct:ana:bob',
  type: 'direct',
  title: 'Bob',
  photoUrl: null,
  members: [],
  rightsByUser: {},
  rolesByUser: {},
  memberIds: ['ana', 'bob'],
  friendId: 'bob',
};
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
const audio = { audio: true, video: false };

describe('CallRoom', () => {
  describe('entre amis', () => {
    it('sonne tant que l’appelé n’a pas répondu', () => {
      const room = new CallRoom(direct);
      room.join('p1', ana, audio);
      expect(room.isRinging()).toBe(true);

      room.join('p2', bob, audio);
      expect(room.isRinging()).toBe(false);
      expect(room.isFull()).toBe(true);
    });

    it('raccrocher termine l’appel pour les deux, avec sa trace', () => {
      const room = new CallRoom(direct);
      room.join('p1', ana, audio);
      room.join('p2', bob, audio);

      room.leave('p1');
      expect(room.clear().map((p) => p.peerId)).toEqual(['p2']);

      const summary = room.endIfEmpty();
      expect(summary?.participants).toEqual([ana, bob]);
      expect(summary?.declined).toBe(false);
      expect(room.endIfEmpty()).toBeNull();
    });

    it('note un refus, sans durée de conversation', () => {
      const room = new CallRoom(direct);
      room.join('p1', ana, audio);
      room.markDeclined();
      room.clear();

      const summary = room.endIfEmpty();
      expect(summary).toMatchObject({ declined: true, durationMs: 0 });
      expect(summary?.participants).toEqual([ana]);
    });

    it('ne sonne plus une fois décroché, même si l’un se reconnecte', () => {
      const room = new CallRoom(direct);
      room.join('p1', ana, audio);
      room.join('p2', bob, audio);
      room.leave('p2');
      expect(room.isRinging()).toBe(false);
    });

    it('s’élargit sans créer de groupe quand on invite un tiers', () => {
      const room = new CallRoom(direct);
      room.join('p1', ana, audio);
      room.join('p2', bob, audio);
      expect(room.isFull()).toBe(true);
      expect(room.isMultiparty).toBe(false);

      expect(room.addInvitees(['cleo'])).toEqual(['cleo']);
      expect(room.isMultiparty).toBe(true);
      expect(room.isInvitee('cleo')).toBe(true);
      expect(room.mayJoin('cleo')).toBe(true);
      expect(room.isFull()).toBe(false);

      const cleo = { id: 'cleo', name: 'Cléo' };
      room.join('p3', cleo, audio);
      expect(room.list()).toHaveLength(3);
      room.leave('p1');
      expect(room.list()).toHaveLength(2);
      expect(room.hasMembers()).toBe(true);
      // Sans les deux interlocuteurs d'origine, les invités ne restent pas.
      room.leave('p2');
      expect(room.hasMembers()).toBe(false);
    });
  });

  describe('en groupe', () => {
    it('ne sonne jamais et reste ouvert quand quelqu’un part', () => {
      const room = new CallRoom(group);
      room.join('p1', ana, audio);
      expect(room.isRinging()).toBe(false);

      room.join('p2', bob, audio);
      room.leave('p1');
      expect(room.endIfEmpty()).toBeNull();
      expect(room.hasUser('bob')).toBe(true);
    });

    it("fait de qui l'a lancé l'hôte, qui perd la main quand un administrateur est là", () => {
      const room = new CallRoom({
        ...group,
        rolesByUser: { ana: 'member', bob: 'admin' },
      });
      room.join('p1', ana, audio);
      expect(room.get('p1')?.role).toBe('host');
      expect(room.authorityOf(ana)).toBe('host');

      room.join('p2', bob, audio);
      expect(room.get('p1')?.role).toBe('host');
      expect(room.authorityOf(ana)).toBe('member');

      room.leave('p2');
      expect(room.authorityOf(ana)).toBe('host');
    });

    it("n'a pas d'hôte quand un administrateur l'a lancé, ni après la fin de l'appel", () => {
      const room = new CallRoom({
        ...group,
        rolesByUser: { ana: 'admin', bob: 'member' },
      });
      room.join('p1', ana, audio);
      room.join('p2', bob, audio);
      expect(room.get('p1')?.role).toBe('admin');
      expect(room.get('p2')?.role).toBe('member');

      room.leave('p1');
      room.leave('p2');
      room.endIfEmpty();
      room.join('p3', bob, audio);
      expect(room.get('p3')?.role).toBe('host');
    });

    describe('arrivée micro coupé', () => {
      const people = ['ana', 'bob', 'cleo', 'dan', 'eve', 'fay'].map((id) => ({
        id,
        name: id,
      }));
      /** Fait entrer les `count` premiers, micro ouvert. */
      const fill = (room: CallRoom, count: number) =>
        people
          .slice(0, count)
          .map((user, index) => room.join(`p${index}`, user, audio));

      it(`laisse le micro ouvert aux ${MUTED_ARRIVAL_FROM} premiers`, () => {
        const room = new CallRoom(group);
        const arrivals = fill(room, MUTED_ARRIVAL_FROM);
        expect(arrivals.every((item) => !item.mutedOnArrival)).toBe(true);
        expect(room.list().every((item) => item.audio)).toBe(true);
      });

      it('coupe le micro de qui arrive ensuite, sans le bloquer', () => {
        const room = new CallRoom(group);
        fill(room, MUTED_ARRIVAL_FROM);
        const eve = people[MUTED_ARRIVAL_FROM];

        const arrival = room.join('p-eve', eve, audio);
        expect(arrival.mutedOnArrival).toBe(true);
        expect(arrival.others).toHaveLength(MUTED_ARRIVAL_FROM);
        expect(room.get('p-eve')).toMatchObject({
          audio: false,
          micLockedBy: null,
        });

        // Il l'ouvre quand il veut parler.
        expect(room.setMedia('p-eve', audio)).toBe(true);
        expect(room.get('p-eve')?.audio).toBe(true);
      });

      it('ne le dit pas à qui arrive déjà micro coupé, ni à qui rejoue son entrée', () => {
        const room = new CallRoom(group);
        fill(room, MUTED_ARRIVAL_FROM);
        const eve = people[MUTED_ARRIVAL_FROM];

        const silent = room.join('p-eve', eve, { audio: false, video: false });
        expect(silent.mutedOnArrival).toBe(false);

        room.setMedia('p-eve', audio);
        expect(room.join('p-eve', eve, audio).mutedOnArrival).toBe(false);
        expect(room.get('p-eve')?.audio).toBe(true);
      });

      it('compte des personnes, pas des appareils, et jamais soi-même', () => {
        const room = new CallRoom(group);
        const [first, second, third] = people;
        // Deux personnes, dont l'une sur deux appareils : trois connexions.
        room.join('first-phone', first, audio);
        room.join('first-pc', first, audio);
        room.join('second', second, audio);
        expect(room.join('third', third, audio).mutedOnArrival).toBe(false);

        // La troisième arrive sur un second appareil : les autres restent deux.
        expect(room.join('third-pc', third, audio).mutedOnArrival).toBe(false);
      });

      it('ne s’applique pas entre amis', () => {
        const room = new CallRoom(direct);
        room.join('p1', ana, audio);
        expect(room.join('p2', bob, audio).mutedOnArrival).toBe(false);
      });
    });
  });
});
