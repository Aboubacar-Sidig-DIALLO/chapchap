import { ScheduledStore, toScheduledView } from './scheduled-store';
import type { ScheduledMessage } from './scheduled.types';

const now = Date.parse('2026-01-01T12:00:00.000Z');

function entry(
  id: string,
  overrides: Partial<ScheduledMessage> = {},
): ScheduledMessage {
  return {
    id,
    author: { id: 'alice', name: 'Alice' },
    conversationKey: 'direct:alice:bob',
    ref: { type: 'direct', userId: 'bob' },
    content: 'Bon anniversaire !',
    attachments: [],
    viewOnce: false,
    important: false,
    mentionIds: [],
    scheduledAt: now + 60_000,
    createdAt: now,
    ...overrides,
  };
}

describe('ScheduledStore (messages programmés, en mémoire)', () => {
  it('met un message en attente puis le rend une seule fois', () => {
    const store = new ScheduledStore();
    expect(store.add(entry('m1'))).toMatchObject({ ok: true, isNew: true });
    expect(store.take('m1')?.id).toBe('m1');
    expect(store.take('m1')).toBeUndefined();
  });

  it('confirme une demande renvoyée, mais refuse l’id d’un autre auteur', () => {
    const store = new ScheduledStore();
    const first = entry('m1');
    store.add(first);
    expect(store.add(entry('m1'))).toEqual({
      ok: true,
      entry: first,
      isNew: false,
    });
    const intruder = entry('m1', { author: { id: 'eve', name: 'Eve' } });
    expect(store.add(intruder)).toMatchObject({ ok: false });
  });

  it('limite le nombre de messages en attente par auteur', () => {
    const store = new ScheduledStore(2);
    store.add(entry('m1'));
    store.add(entry('m2', { conversationKey: 'group:g1' }));
    expect(store.add(entry('m3'))).toMatchObject({ ok: false });
    // Les autres auteurs ne sont pas concernés.
    const bob = { id: 'bob', name: 'Bob' };
    expect(store.add(entry('m4', { author: bob }))).toMatchObject({ ok: true });
  });

  it('ne laisse annuler un message que par son auteur', () => {
    const store = new ScheduledStore();
    store.add(entry('m1'));
    expect(store.take('m1', 'eve')).toBeUndefined();
    expect(store.take('m1', 'alice')?.id).toBe('m1');
  });

  it('liste les messages d’un auteur dans une conversation, du plus proche au plus lointain', () => {
    const store = new ScheduledStore();
    store.add(entry('later', { scheduledAt: now + 3_600_000 }));
    store.add(entry('sooner', { scheduledAt: now + 120_000 }));
    store.add(entry('elsewhere', { conversationKey: 'group:g1' }));
    store.add(entry('bob', { author: { id: 'bob', name: 'Bob' } }));
    const ids = store.listFor('direct:alice:bob', 'alice').map(({ id }) => id);
    expect(ids).toEqual(['sooner', 'later']);
  });

  it('retire d’un coup les messages qui n’ont plus à partir', () => {
    const store = new ScheduledStore();
    store.add(entry('m1'));
    store.add(entry('m2', { conversationKey: 'group:g1' }));
    const dropped = store.takeWhere(
      ({ conversationKey }) => conversationKey === 'group:g1',
    );
    expect(dropped.map(({ id }) => id)).toEqual(['m2']);
    expect(store.find('m2')).toBeUndefined();
    expect(store.find('m1')).toBeDefined();
  });

  it('ne montre à l’auteur que ce qui le concerne, dates en ISO', () => {
    const view = toScheduledView(entry('m1'));
    expect(view).toEqual({
      id: 'm1',
      content: 'Bon anniversaire !',
      attachments: [],
      viewOnce: false,
      important: false,
      scheduledAt: '2026-01-01T12:01:00.000Z',
      createdAt: '2026-01-01T12:00:00.000Z',
    });
  });
});
