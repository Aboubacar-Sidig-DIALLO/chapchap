import {
  EXTEND_VOICE_GRACE_MS,
  EXTEND_VOICE_WINDOW_MS,
  MESSAGE_TTL_MS,
  UNSEEN_MESSAGE_TTL_MS,
} from './chat.constants';
import { ChatService } from './chat.service';
import { ConversationStore } from './conversation-store';

const alice = { id: 'alice', name: 'Alice' };
const createdAt = '2026-01-01T12:00:00.000Z';
const sentAt = Date.parse(createdAt);
const HOUR_MS = 60 * 60 * 1000;

/** Alice écrit à `recipientIds` (Bob, par défaut). */
function send(store: ConversationStore, id: string, recipientIds = ['bob']) {
  return store.addMessage(
    { id, author: alice, content: 'Bonjour', attachments: [], createdAt },
    { recipientIds },
  ).message;
}

describe('ConversationStore (messages éphémères)', () => {
  describe("changements par l'auteur tant que personne ne l'a vu", () => {
    const bob = { id: 'bob', name: 'Bob' };
    const photo = {
      id: 'a1',
      name: 'photo.jpg',
      mimeType: 'image/jpeg',
      size: 1,
      url: '/attachments/a1',
    };

    function sendWithPhoto(store: ConversationStore) {
      return store.addMessage(
        {
          id: 'm1',
          author: alice,
          content: 'Regarde',
          attachments: [photo],
          createdAt,
        },
        { recipientIds: [bob.id] },
      ).message;
    }

    it('corrige le texte et le marque comme modifié', () => {
      const store = new ConversationStore();
      send(store, 'm1');
      const result = store.editMessage('m1', alice, 'Bonsoir', []);
      expect(result).toMatchObject({ ok: true, changed: true });
      expect(store.getHistory()[0].content).toBe('Bonsoir');
      expect(store.getHistory()[0].editedAt).toBeDefined();
    });

    it("refuse dès qu'un autre l'a lu, ou si ce n'est pas l'auteur", () => {
      const store = new ConversationStore();
      const message = send(store, 'm1');
      expect(store.editMessage('m1', bob, 'X', [])).toMatchObject({
        ok: false,
      });

      // Reçu seulement : encore modifiable ; lu : verrouillé.
      store.updateReceipt(bob, { deliveredSeq: message.seq });
      expect(store.editMessage('m1', alice, 'Salut', []).ok).toBe(true);
      store.updateReceipt(bob, { readSeq: message.seq });
      expect(store.editMessage('m1', alice, 'Coucou', []).ok).toBe(false);
      expect(store.unsendMessage('m1', alice).ok).toBe(false);
    });

    it("ne compte pas la lecture de l'auteur lui-même", () => {
      const store = new ConversationStore();
      const message = send(store, 'm1');
      store.updateReceipt(alice, { readSeq: message.seq });
      expect(store.unsendMessage('m1', alice).ok).toBe(true);
      expect(store.getHistory()).toHaveLength(0);
    });

    it('retire une pièce jointe, puis le message une fois vide', () => {
      const store = new ConversationStore();
      sendWithPhoto(store);
      expect(store.editMessage('m1', alice, '', [])).toMatchObject({
        ok: true,
      });

      const result = store.removeAttachment('m1', 'a1', alice);
      expect(result).toMatchObject({
        ok: true,
        attachment: photo,
        message: null,
      });
      expect(store.getHistory()).toHaveLength(0);
    });

    it("refuse de vider le texte d'un message sans pièce jointe", () => {
      const store = new ConversationStore();
      send(store, 'm1');
      expect(store.editMessage('m1', alice, '', []).ok).toBe(false);
    });
  });

  it('supprime un message pour tous en ne gardant que la mention du modérateur', () => {
    const store = new ConversationStore();
    const moderator = { id: 'bob', name: 'Bob' };
    send(store, 'm1');
    store.setReaction('m1', moderator, '❤️');

    expect(store.deleteMessage('m1', moderator)).toEqual({
      author: alice,
      attachments: [],
    });
    expect(store.getHistory()[0]).toMatchObject({
      content: '',
      attachments: [],
      reactions: [],
      deletedBy: moderator,
    });
    // Déjà supprimé : plus rien à faire, ni réaction possible.
    expect(store.deleteMessage('m1', moderator)).toBeNull();
    expect(store.setReaction('m1', alice, '❤️')).toBeNull();
    expect(store.deleteMessage('inconnu', moderator)).toBeNull();
  });

  it('garde un message jusqu’à son expiration, puis l’efface', () => {
    const store = new ConversationStore();
    send(store, 'm1', []);

    expect(store.pruneExpired(sentAt + MESSAGE_TTL_MS - 1)).toBe(false);
    expect(store.getHistory()).toHaveLength(1);

    expect(store.pruneExpired(sentAt + MESSAGE_TTL_MS)).toBe(true);
    expect(store.getHistory()).toHaveLength(0);
  });
});

describe('ConversationStore (compte à rebours au retour du destinataire)', () => {
  const bob = { id: 'bob', name: 'Bob' };
  const carol = { id: 'carol', name: 'Carol' };

  it('attend son destinataire, au plus jusqu’à la limite de garde', () => {
    const store = new ConversationStore();
    const message = send(store, 'm1');

    expect(message.countdown).toEqual({ waitingFor: ['bob'], endsAt: {} });
    expect(Date.parse(message.expiresAt)).toBe(sentAt + UNSEEN_MESSAGE_TTL_MS);
    // Bob est absent des heures : le message l'attend.
    expect(store.pruneExpired(sentAt + 5 * HOUR_MS)).toBe(false);
  });

  it('démarre l’heure quand il le voit, sans jamais la relancer', () => {
    const store = new ConversationStore();
    const message = send(store, 'm1');
    const seenAt = sentAt + 3 * HOUR_MS;

    const changes = store.markSeen(bob.id, message.seq, seenAt);
    expect(changes.map((change) => change.message.id)).toEqual(['m1']);
    expect(message.countdown).toEqual({
      waitingFor: [],
      endsAt: { bob: new Date(seenAt + MESSAGE_TTL_MS).toISOString() },
    });
    expect(Date.parse(message.expiresAt)).toBe(seenAt + MESSAGE_TTL_MS);

    // Revu plus tard : son heure ne repart pas de zéro.
    expect(store.markSeen(bob.id, message.seq, seenAt + HOUR_MS / 2)).toEqual(
      [],
    );
    expect(store.pruneExpired(seenAt + MESSAGE_TTL_MS)).toBe(true);
  });

  it('ignore l’auteur et les messages pas encore affichés', () => {
    const store = new ConversationStore();
    const first = send(store, 'm1');
    send(store, 'm2');

    expect(store.markSeen(alice.id, 99, sentAt)).toEqual([]);
    expect(
      store.markSeen(bob.id, first.seq, sentAt).map((c) => c.message.id),
    ).toEqual(['m1']);
    expect(store.find('m2')?.countdown.waitingFor).toEqual(['bob']);
  });

  it('en groupe, chacun a son heure ; le message vit jusqu’à la dernière', () => {
    const store = new ConversationStore();
    const message = send(store, 'm1', [bob.id, carol.id]);

    store.markSeen(bob.id, message.seq, sentAt + HOUR_MS);
    // Carol ne l'a pas vu : la limite de garde tient toujours.
    expect(Date.parse(message.expiresAt)).toBe(sentAt + UNSEEN_MESSAGE_TTL_MS);

    store.markSeen(carol.id, message.seq, sentAt + 2 * HOUR_MS);
    expect(Date.parse(message.expiresAt)).toBe(sentAt + 3 * HOUR_MS);

    // L'heure de Bob est passée : il ne le revoit plus, Carol si.
    const later = sentAt + 2 * HOUR_MS + 1;
    expect(store.historyFor(bob.id, later)).toHaveLength(0);
    expect(store.historyFor(carol.id, later)).toHaveLength(1);
    expect(store.historyFor(alice.id, later)).toHaveLength(1);
  });

  it('n’attend plus un membre parti du groupe', () => {
    const store = new ConversationStore();
    const message = send(store, 'm1', [bob.id, carol.id]);
    store.markSeen(bob.id, message.seq, sentAt);

    const changes = store.retainRecipients([alice.id, bob.id], sentAt);
    expect(changes).toHaveLength(1);
    expect(message.countdown.waitingFor).toEqual([]);
    expect(Date.parse(message.expiresAt)).toBe(sentAt + MESSAGE_TTL_MS);
    expect(store.retainRecipients([alice.id, bob.id], sentAt)).toEqual([]);
  });

  it('seul dans le groupe, son heure part dès l’envoi', () => {
    const message = send(new ConversationStore(), 'm1', [alice.id]);
    expect(message.countdown.waitingFor).toEqual([]);
    expect(Date.parse(message.expiresAt)).toBe(sentAt + MESSAGE_TTL_MS);
  });
});

describe('ChatService (ménage des conversations)', () => {
  it('oublie une conversation vide où plus personne n’est connecté', () => {
    const service = new ChatService();
    const store = service.conversation('direct:a:b');
    send(store, 'm1', []);

    service.removeExpired(sentAt + MESSAGE_TTL_MS);

    // Une nouvelle conversation, vierge, est créée à la demande.
    expect(service.conversation('direct:a:b')).not.toBe(store);
  });

  it('garde une conversation vide tant que quelqu’un y est connecté', () => {
    const service = new ChatService();
    const store = service.conversation('group:g1');
    service.addConnection('socket-1', alice, 'group:g1');

    service.removeExpired(sentAt + MESSAGE_TTL_MS);

    expect(service.conversation('group:g1')).toBe(store);
  });

  it('efface tous les messages d’une conversation fermée', () => {
    const service = new ChatService();
    send(service.conversation('direct:a:b'), 'm1');

    service.deleteConversation('direct:a:b');

    expect(service.conversation('direct:a:b').getHistory()).toHaveLength(0);
  });
});

describe('ConversationStore (vue unique)', () => {
  const bob = { id: 'bob', name: 'Bob' };
  const carol = { id: 'carol', name: 'Carol' };
  const voice = {
    id: 'v1',
    name: 'vocal.webm',
    mimeType: 'audio/webm',
    size: 1,
    url: '/attachments/v1',
    voice: { durationMs: 4200, waveform: [] },
  };

  function sendOnce(store: ConversationStore, recipients = [bob.id]) {
    return store.addMessage(
      { id: 'm1', author: alice, content: '', attachments: [voice], createdAt },
      { recipientIds: recipients, viewOnce: true },
    ).message;
  }

  it('annonce le contenu sans jamais diffuser la pièce jointe', () => {
    const message = sendOnce(new ConversationStore());

    expect(message.attachments).toEqual([]);
    expect(message.viewOnce).toEqual({
      items: [{ kind: 'voice', durationMs: 4200 }],
      openedBy: [],
    });
    expect(JSON.stringify(message)).not.toContain('/attachments/v1');
  });

  it('ne s’ouvre qu’une fois par destinataire', () => {
    const store = new ConversationStore();
    sendOnce(store, [bob.id, carol.id]);

    expect(store.openViewOnce('m1', bob)).toEqual({
      ok: true,
      content: '',
      attachments: [voice],
      isAuthor: false,
    });
    expect(store.openViewOnce('m1', bob).ok).toBe(false);
    expect(store.openViewOnce('m1', carol)).toMatchObject({ ok: true });
    expect(store.find('m1')?.viewOnce?.openedBy).toEqual([bob, carol]);
  });

  it('son auteur le rouvre à volonté, même après tous ses destinataires, sans que cela compte', () => {
    const store = new ConversationStore();
    sendOnce(store);

    expect(store.openViewOnce('m1', alice)).toEqual({
      ok: true,
      content: '',
      attachments: [voice],
      isAuthor: true,
    });
    store.openViewOnce('m1', bob);
    expect(store.openViewOnce('m1', alice)).toMatchObject({
      ok: true,
      attachments: [voice],
    });
    expect(store.find('m1')?.viewOnce?.openedBy).toEqual([bob]);
  });

  it('un texte : annoncé sans jamais être diffusé, remis une fois à l’ouverture', () => {
    const store = new ConversationStore();
    const { message } = store.addMessage(
      {
        id: 'm1',
        author: alice,
        content: 'Le code est 4821',
        attachments: [],
        createdAt,
      },
      { recipientIds: [bob.id], viewOnce: true },
    );

    expect(message.content).toBe('');
    expect(message.viewOnce?.items).toEqual([{ kind: 'text' }]);
    expect(JSON.stringify(store.getHistory())).not.toContain('4821');
    expect(store.openViewOnce('m1', bob)).toEqual({
      ok: true,
      content: 'Le code est 4821',
      attachments: [],
      isAuthor: false,
    });
    expect(store.openViewOnce('m1', bob).ok).toBe(false);
    // Son auteur, lui, le relit encore.
    expect(store.openViewOnce('m1', alice)).toMatchObject({
      ok: true,
      content: 'Le code est 4821',
    });
  });

  it('refuse ceux à qui il n’était pas destiné', () => {
    const store = new ConversationStore();
    sendOnce(store);

    expect(store.openViewOnce('m1', carol).ok).toBe(false);
  });

  it('expiré ou retiré, même son auteur ne peut plus l’ouvrir', () => {
    const store = new ConversationStore();
    sendOnce(store);

    store.pruneExpired(sentAt + UNSEEN_MESSAGE_TTL_MS);

    expect(store.openViewOnce('m1', alice).ok).toBe(false);
  });

  it('ouvert, il est vu : son auteur ne peut plus le retirer', () => {
    const store = new ConversationStore();
    sendOnce(store);
    store.openViewOnce('m1', bob);

    expect(store.unsendMessage('m1', alice).ok).toBe(false);
  });

  it('retiré avant d’être ouvert, il rend ses fichiers à effacer', () => {
    const store = new ConversationStore();
    sendOnce(store);

    expect(store.unsendMessage('m1', alice)).toEqual({
      ok: true,
      attachments: [voice],
    });
    expect(store.openViewOnce('m1', bob).ok).toBe(false);
  });

  it('supprimé par un modérateur, il ne peut plus être ouvert', () => {
    const store = new ConversationStore();
    sendOnce(store);

    expect(store.deleteMessage('m1', carol)?.attachments).toEqual([voice]);
    expect(store.find('m1')?.viewOnce).toBeUndefined();
    expect(store.openViewOnce('m1', bob).ok).toBe(false);
  });

  it('expiré, il ne peut plus être ouvert', () => {
    const store = new ConversationStore();
    sendOnce(store);

    store.pruneExpired(sentAt + UNSEEN_MESSAGE_TTL_MS);

    expect(store.openViewOnce('m1', bob).ok).toBe(false);
  });
});

describe('ConversationStore (compléter son dernier vocal)', () => {
  const bob = { id: 'bob', name: 'Bob' };
  const voice = (id: string, durationMs: number) => ({
    id,
    name: 'vocal.webm',
    mimeType: 'audio/webm',
    size: 1,
    url: `/attachments/${id}`,
    voice: { durationMs, waveform: [] },
  });

  /** Quelques secondes après l'envoi : la fenêtre pour compléter est ouverte. */
  const justAfter = Date.parse(createdAt) + 3_000;

  function sendVoice(store: ConversationStore) {
    return store.addMessage(
      {
        id: 'm1',
        author: alice,
        content: '',
        attachments: [voice('v1', 4000)],
        createdAt,
      },
      { recipientIds: [bob.id] },
    ).message;
  }

  it('remplace le vocal par sa version complète, dans le même message', () => {
    const store = new ConversationStore();
    const message = sendVoice(store);

    const result = store.extendVoice('m1', alice, voice('v2', 9000), justAfter);

    expect(result).toMatchObject({ ok: true, previous: { id: 'v1' } });
    expect(store.getHistory()).toHaveLength(1);
    expect(message.attachments.map((item) => item.id)).toEqual(['v2']);
    expect(message.editedAt).toBeDefined();
  });

  it('reste permis s’il a été affiché, plus dès qu’il a été écouté', () => {
    const store = new ConversationStore();
    const message = sendVoice(store);
    store.updateReceipt(bob, { readSeq: message.seq });
    expect(
      store.extendVoice('m1', alice, voice('v2', 9000), justAfter).ok,
    ).toBe(true);

    store.updateListenProgress('m1', bob, 10);
    expect(
      store.extendVoice('m1', alice, voice('v3', 12000), justAfter).ok,
    ).toBe(false);
  });

  it('refuse un autre auteur, un vocal plus court, ou un message écrit', () => {
    const store = new ConversationStore();
    sendVoice(store);
    expect(store.extendVoice('m1', bob, voice('v2', 9000), justAfter).ok).toBe(
      false,
    );
    expect(
      store.extendVoice('m1', alice, voice('v2', 2000), justAfter).ok,
    ).toBe(false);

    send(store, 'text');
    expect(
      store.extendVoice('text', alice, voice('v2', 9000), justAfter).ok,
    ).toBe(false);
  });

  it('se commence juste après l’envoi, le temps d’enregistrer et d’envoyer la suite', () => {
    const sentAt = Date.parse(createdAt);
    // Suite de 5 s (4 s → 9 s) : fenêtre + 5 s enregistrées + marge d'envoi.
    const deadline =
      sentAt + EXTEND_VOICE_WINDOW_MS + 5_000 + EXTEND_VOICE_GRACE_MS;

    const store = new ConversationStore();
    sendVoice(store);
    expect(store.extendVoice('m1', alice, voice('v2', 9000), deadline).ok).toBe(
      true,
    );

    // Des heures plus tard, un client modifié ne réécrit pas le vocal.
    const late = new ConversationStore();
    sendVoice(late);
    expect(
      late.extendVoice('m1', alice, voice('v2', 9000), deadline + 1),
    ).toEqual({
      ok: false,
      error: 'Trop tard pour compléter ce vocal',
    });
  });

  it('rouvre la fenêtre à chaque complément', () => {
    const store = new ConversationStore();
    sendVoice(store);
    const firstAt = Date.parse(createdAt) + 5_000;
    expect(store.extendVoice('m1', alice, voice('v2', 6000), firstAt).ok).toBe(
      true,
    );

    // Compté depuis le premier complément, pas depuis l'envoi.
    const secondAt = firstAt + EXTEND_VOICE_WINDOW_MS + EXTEND_VOICE_GRACE_MS;
    expect(store.extendVoice('m1', alice, voice('v3', 7000), secondAt).ok).toBe(
      true,
    );
  });

  it('refuse dès que l’écoute a commencé, même à 0 %', () => {
    const store = new ConversationStore();
    sendVoice(store);
    expect(store.updateListenProgress('m1', bob, 0)).toBe(true);
    expect(
      store.extendVoice('m1', alice, voice('v2', 9000), justAfter).ok,
    ).toBe(false);
  });
});

describe('Non-lus (pastilles de l’accueil, même après une absence)', () => {
  const now = sentAt + 1000;

  it('compte les messages que le destinataire n’a pas encore vus', () => {
    const store = new ConversationStore();
    send(store, 'm1');
    const second = send(store, 'm2');

    expect(store.unseenBy('bob', now).map((m) => m.id)).toEqual(['m1', 'm2']);
    expect(store.unseenBy('alice', now)).toEqual([]);

    store.markSeen('bob', second.seq - 1, now);
    expect(store.unseenBy('bob', now).map((m) => m.id)).toEqual(['m2']);
  });

  it('oublie les messages supprimés ou expirés', () => {
    const store = new ConversationStore();
    send(store, 'm1');
    send(store, 'm2');
    store.deleteMessage('m1', alice);

    expect(store.unseenBy('bob', now).map((m) => m.id)).toEqual(['m2']);
    expect(store.unseenBy('bob', sentAt + UNSEEN_MESSAGE_TTL_MS)).toEqual([]);
  });

  it('les regroupe par conversation, vue par chacun de ses destinataires', () => {
    const service = new ChatService();
    send(service.conversation('direct:alice:bob'), 'd1');
    send(service.conversation('group:g1'), 'g1', ['bob', 'carol']);
    send(service.conversation('direct:alice:carol'), 'other', ['carol']);

    const unread = service.unreadFor('bob', now);
    expect(unread.map((item) => item.conversation)).toEqual([
      { type: 'direct', userId: 'alice' },
      { type: 'group', groupId: 'g1' },
    ]);
    expect(unread.map((item) => item.messages.map((m) => m.id))).toEqual([
      ['d1'],
      ['g1'],
    ]);
    expect(service.unreadFor('alice', now)).toEqual([]);
  });
});
