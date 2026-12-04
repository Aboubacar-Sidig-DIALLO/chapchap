import type { Attachment } from '../attachments/attachment.types';
import {
  messageNotification,
  messagePreview,
} from '../push/push.notifications';
import { parseMessageDraft } from './message-draft';

const voice: Attachment = {
  id: 'v1',
  name: 'vocal.webm',
  mimeType: 'audio/webm',
  size: 1,
  url: '/attachments/v1',
  voice: { durationMs: 42_000, waveform: [] },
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

describe('parseMessageDraft (message important)', () => {
  it('marque un vocal ordinaire comme important', () => {
    expect(
      parseMessageDraft({ attachmentIds: ['v1'], important: true }, resolve),
    ).toMatchObject({ ok: true, important: true });
  });

  it('ne marque rien par défaut, ni sur une valeur douteuse', () => {
    expect(parseMessageDraft({ attachmentIds: ['v1'] }, resolve)).toMatchObject(
      { ok: true, important: false },
    );
    expect(
      parseMessageDraft({ attachmentIds: ['v1'], important: 'oui' }, resolve),
    ).toMatchObject({ ok: true, important: false });
  });

  it('marque aussi un message écrit, même accompagné d’une photo', () => {
    expect(
      parseMessageDraft({ content: 'Rappelle-moi', important: true }, resolve),
    ).toMatchObject({ ok: true, important: true });
    expect(
      parseMessageDraft(
        { content: 'Regarde', attachmentIds: ['p1'], important: true },
        resolve,
      ),
    ).toMatchObject({ ok: true, important: true });
  });

  it('refuse une photo seule ou un vocal à écoute unique', () => {
    expect(
      parseMessageDraft({ attachmentIds: ['p1'], important: true }, resolve).ok,
    ).toBe(false);
    expect(
      parseMessageDraft(
        { attachmentIds: ['v1'], viewOnce: true, important: true },
        resolve,
      ).ok,
    ).toBe(false);
  });
});

describe('parseMessageDraft (vue unique)', () => {
  it('accepte un texte seul ou des pièces jointes seules', () => {
    expect(
      parseMessageDraft({ content: 'Secret', viewOnce: true }, resolve),
    ).toMatchObject({ ok: true, viewOnce: true, content: 'Secret' });
    expect(
      parseMessageDraft({ attachmentIds: ['p1'], viewOnce: true }, resolve),
    ).toMatchObject({ ok: true, viewOnce: true });
  });

  it('refuse un texte accompagné de pièces jointes, ou un message vide', () => {
    expect(
      parseMessageDraft(
        { content: 'Regarde', attachmentIds: ['p1'], viewOnce: true },
        resolve,
      ).ok,
    ).toBe(false);
    expect(
      parseMessageDraft({ content: '   ', viewOnce: true }, resolve).ok,
    ).toBe(false);
  });

  it('refuse un texte à vue unique marqué important', () => {
    expect(
      parseMessageDraft(
        { content: 'Secret', viewOnce: true, important: true },
        resolve,
      ).ok,
    ).toBe(false);
  });
});

describe('Notification d’un message important', () => {
  it('le dit, sans rien changer d’autre', () => {
    const preview = messagePreview({ attachments: [voice], important: true });
    const notification = messageNotification(
      { type: 'direct', userId: 'alice' },
      { id: 'alice', name: 'Alice', image: null },
      preview,
      '2026-01-01T12:00:00.000Z',
    );
    expect(notification.body).toBe('❗ Vocal important · 0:42');
    expect(notification.kind).toBe('message');
  });

  it('annonce un message écrit important, sans en dévoiler le contenu', () => {
    const preview = messagePreview({ attachments: [photo], important: true });
    expect(preview).toEqual({ type: 'text', important: true });
    expect(
      messageNotification(
        { type: 'direct', userId: 'alice' },
        { id: 'alice', name: 'Alice', image: null },
        preview,
        '2026-01-01T12:00:00.000Z',
      ).body,
    ).toBe('❗ Message important');
  });
});
