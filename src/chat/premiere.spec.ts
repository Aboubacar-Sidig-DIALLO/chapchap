import type { Attachment } from '../attachments/attachment.types';
import { messagePreview } from '../push/push.notifications';
import { ConversationStore } from './conversation-store';
import { parseMessageDraft } from './message-draft';

const alice = { id: 'alice', name: 'Alice' };
const bob = { id: 'bob', name: 'Bob' };
const createdAt = new Date().toISOString();

const voice: Attachment = {
  id: 'v1',
  name: 'vocal.webm',
  mimeType: 'audio/webm',
  size: 1,
  url: '/attachments/v1',
  voice: { durationMs: 42_000, waveform: [10, 60, 30] },
};
const photo: Attachment = {
  id: 'p1',
  name: 'photo.jpg',
  mimeType: 'image/jpeg',
  size: 1,
  url: '/attachments/p1',
};
const files: Record<string, Attachment> = { v1: voice, p1: photo };
const resolve = (ids: unknown[]) => ids.map((id) => files[id as string]);

/** Alice envoie un vocal à écouter ensemble. */
function sendPremiere(store: ConversationStore) {
  return store.addMessage(
    { id: 'm1', author: alice, content: '', attachments: [voice], createdAt },
    { recipientIds: [bob.id], together: true },
  ).message;
}

describe('Vocal à écouter ensemble', () => {
  describe('à l’envoi', () => {
    it('accepte un vocal seul', () => {
      expect(
        parseMessageDraft({ attachmentIds: ['v1'], together: true }, resolve),
      ).toMatchObject({ ok: true, together: true });
    });

    it('refuse du texte, une photo, ou la vue unique', () => {
      for (const raw of [
        { content: 'Écoutez', attachmentIds: ['v1'] },
        { attachmentIds: ['p1'] },
        { attachmentIds: ['v1', 'p1'] },
        { attachmentIds: ['v1'], viewOnce: true },
      ]) {
        expect(parseMessageDraft({ ...raw, together: true }, resolve).ok).toBe(
          false,
        );
      }
    });
  });

  it('arrive scellé : ni fichier, ni écoute, ni moment où réagir', () => {
    const store = new ConversationStore();
    const message = sendPremiere(store);

    expect(message.attachments).toEqual([]);
    expect(message.premiere).toEqual({
      durationMs: 42_000,
      waveform: [10, 60, 30],
    });
    expect(store.canListen('m1', bob)).toBe(false);
    expect(store.markListened('m1', bob)).toBe(false);
    expect(store.setReaction('m1', bob, '❤️', 1000)).toBeNull();
  });

  it('ne se lance que par son auteur, une seule fois', () => {
    const store = new ConversationStore();
    sendPremiere(store);

    expect(store.releasePremiere('m1', bob)).toMatchObject({ ok: false });
    const released = store.releasePremiere('m1', alice);
    expect(released).toMatchObject({ ok: true, attachments: [voice] });
    expect(store.find('m1')?.attachments).toEqual([voice]);
    expect(store.find('m1')?.premiere?.releasedAt).toBeDefined();
    expect(store.canListen('m1', bob)).toBe(true);
    expect(store.releasePremiere('m1', alice)).toMatchObject({ ok: false });
  });

  it('se retire par son auteur seul, même déjà entendu, fichier compris', () => {
    const store = new ConversationStore();
    sendPremiere(store);
    store.releasePremiere('m1', alice);
    store.markListened('m1', bob);

    expect(store.withdrawPremiere('m1', bob)).toMatchObject({ ok: false });
    expect(store.withdrawPremiere('m1', alice)).toEqual({
      ok: true,
      attachments: [voice],
    });
    expect(store.find('m1')).toBeUndefined();
    expect(store.withdrawPremiere('m1', alice)).toMatchObject({ ok: false });
  });

  it('ne retire pas un vocal ordinaire par ce chemin', () => {
    const store = new ConversationStore();
    store.addMessage(
      { id: 'm2', author: alice, content: '', attachments: [voice], createdAt },
      { recipientIds: [bob.id] },
    );
    expect(store.withdrawPremiere('m2', alice)).toMatchObject({ ok: false });
    expect(store.find('m2')).toBeDefined();
  });

  it('ne se complète pas', () => {
    const store = new ConversationStore();
    sendPremiere(store);
    store.releasePremiere('m1', alice);
    const longer = {
      ...voice,
      id: 'v2',
      voice: { durationMs: 50_000, waveform: [] },
    };
    expect(store.extendVoice('m1', alice, longer).ok).toBe(false);
  });

  it('s’annonce comme tel dans les notifications, puis comme un vocal', () => {
    const store = new ConversationStore();
    const message = sendPremiere(store);
    expect(messagePreview(message)).toEqual({
      type: 'premiere',
      durationMs: 42_000,
    });

    store.releasePremiere('m1', alice);
    expect(messagePreview(store.find('m1')!)).toMatchObject({ type: 'voice' });
  });
});
