import { ConversationStore } from '../conversation-store';
import type { UnheardVoice } from '../chat.types';
import { orderListenQueue } from './listen-queue';

const lea = { id: 'lea', name: 'Léa' };
const tom = { id: 'tom', name: 'Tom' };
const me = { id: 'me', name: 'Moi' };
/** Envoyés à l'instant : encore loin de leur expiration. */
const createdAt = new Date().toISOString();

function voiceAttachment(id: string) {
  return {
    id,
    name: 'vocal.webm',
    mimeType: 'audio/webm',
    size: 1,
    url: `/attachments/${id}`,
    voice: { durationMs: 4000, waveform: [1, 2, 3] },
  };
}

function sendVoice(
  store: ConversationStore,
  id: string,
  { author = lea, recipientIds = [me.id], viewOnce = false } = {},
) {
  return store.addMessage(
    { id, author, content: '', attachments: [voiceAttachment(id)], createdAt },
    { recipientIds, viewOnce },
  ).message;
}

describe('File d’écoute', () => {
  describe('vocaux en attente (ConversationStore)', () => {
    it('garde les vocaux reçus, pas encore écoutés jusqu’au bout', () => {
      const store = new ConversationStore();
      sendVoice(store, 'v1');
      sendVoice(store, 'v2');
      store.updateListenProgress('v2', me, 40);
      expect(store.unheardVoicesBy(me.id).map((m) => m.id)).toEqual([
        'v1',
        'v2',
      ]);

      store.markListened('v1', me);
      expect(store.unheardVoicesBy(me.id).map((m) => m.id)).toEqual(['v2']);
    });

    it('écarte ses propres vocaux, la vue unique, et ce qui ne lui était pas destiné', () => {
      const store = new ConversationStore();
      sendVoice(store, 'mine', { author: me, recipientIds: [lea.id] });
      sendVoice(store, 'once', { viewOnce: true });
      sendVoice(store, 'before', { recipientIds: [tom.id] });
      expect(store.unheardVoicesBy(me.id)).toEqual([]);
    });

    it('écouté depuis l’accueil, le vocal est vu, et lui seul', () => {
      const store = new ConversationStore();
      sendVoice(store, 'v1');
      sendVoice(store, 'v2');
      const changes = store.markMessageSeen(me.id, 'v2');
      expect(changes.map((change) => change.message.id)).toEqual(['v2']);
      expect(store.unseenBy(me.id).map((m) => m.id)).toEqual(['v1']);
      // Déjà vu : rien ne change.
      expect(store.markMessageSeen(me.id, 'v2')).toEqual([]);
    });
  });

  describe('ordre d’écoute', () => {
    const at = (minute: number) =>
      new Date(Date.UTC(2026, 0, 1, 12, minute)).toISOString();
    const voice = (
      messageId: string,
      conversation: UnheardVoice['conversation'],
      minute: number,
      important = false,
    ) =>
      ({
        conversation,
        groupName: null,
        messageId,
        author: lea,
        voice: voiceAttachment(messageId),
        createdAt: at(minute),
        ...(important && { important: true as const }),
        listenedPercent: 0,
      }) satisfies UnheardVoice;

    const rando = { type: 'group', groupId: 'rando' } as const;
    const withTom = { type: 'direct', userId: 'tom' } as const;

    it('importants d’abord, puis conversation par conversation', () => {
      const ordered = orderListenQueue([
        voice('tom-2', withTom, 5),
        voice('rando-1', rando, 1),
        voice('tom-1', withTom, 2),
        voice('rando-2', rando, 6),
        voice('urgent', withTom, 9, true),
      ]);
      expect(ordered.map((item) => item.messageId)).toEqual([
        'urgent',
        'rando-1',
        'rando-2',
        'tom-1',
        'tom-2',
      ]);
    });
  });
});
