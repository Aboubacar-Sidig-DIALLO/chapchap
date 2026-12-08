import type { Attachment } from '../attachments/attachment.types';
import type { AttachmentsService } from '../attachments/attachments.service';
import { ChatService } from '../chat/chat.service';
import {
  type Conversation,
  type ConversationAccessService,
  type ConversationRef,
  directKey,
} from '../social/conversation-access.service';
import { DIRECT_RIGHTS } from '../social/group-rights';
import { broadcastMessageId, BroadcastService } from './broadcast.service';

const alice = { id: 'alice', name: 'Alice' };
const BROADCAST_ID = '6f1c2a5e-8a3b-4c1d-9e2f-0a1b2c3d4e5f';
const voice: Attachment = {
  id: 'v1',
  name: 'vocal.webm',
  mimeType: 'audio/webm',
  size: 1,
  url: '/attachments/v1',
  voice: { durationMs: 4200, waveform: [] },
};

/** Alice est amie avec Bob et Carol, pas avec Dan. */
function setup({ friends = ['bob', 'carol'] } = {}) {
  const chatService = new ChatService();
  const publish = jest.fn();
  let copies = 0;
  let available = true;

  const attachments = {
    // Le vocal a été envoyé par Alice : elle seule peut s'en servir.
    claim: (id: string, userId: string) =>
      available && id === voice.id && userId === alice.id
        ? { attachment: voice }
        : undefined,
    duplicate: (source: Attachment) => {
      copies++;
      return Promise.resolve({
        ...source,
        id: `copy-${copies}`,
        url: `/attachments/copy-${copies}`,
      });
    },
    expireAt: jest.fn(),
    discard: jest.fn(() => {
      available = false;
      return Promise.resolve();
    }),
  };
  const access = {
    open: (userId: string, ref: ConversationRef) =>
      Promise.resolve<Conversation | null>(
        ref.type === 'direct' && friends.includes(ref.userId)
          ? {
              key: directKey(userId, ref.userId),
              type: 'direct',
              title: ref.userId,
              photoUrl: null,
              memberIds: [userId, ref.userId],
              members: [],
              rightsByUser: {
                [userId]: DIRECT_RIGHTS,
                [ref.userId]: DIRECT_RIGHTS,
              },
              rolesByUser: { [userId]: 'member', [ref.userId]: 'member' },
              friendId: ref.userId,
            }
          : null,
      ),
  };

  const service = new BroadcastService(
    chatService,
    { publish },
    attachments as unknown as AttachmentsService,
    access as unknown as ConversationAccessService,
  );
  const historyWith = (friendId: string) =>
    chatService.conversation(directKey(alice.id, friendId)).getHistory();
  return { service, publish, attachments, historyWith };
}

const input = (friendIds: string[]) => ({
  id: BROADCAST_ID,
  attachmentId: voice.id,
  friendIds,
});

describe('BroadcastService (un vocal, plusieurs amis)', () => {
  it('le dépose dans chaque conversation privée, chacun avec sa copie', async () => {
    const { service, publish, attachments, historyWith } = setup();

    const result = await service.sendVoice(alice, input(['bob', 'carol']));

    expect(result).toEqual({ sentTo: ['bob', 'carol'], failed: [] });
    const [toBob] = historyWith('bob');
    const [toCarol] = historyWith('carol');
    expect(toBob.attachments[0].id).not.toBe(toCarol.attachments[0].id);
    // Chacun l'attend seul : rien ne dit qui d'autre l'a reçu.
    expect(toBob.countdown.waitingFor).toEqual(['bob']);
    expect(toCarol.countdown.waitingFor).toEqual(['carol']);
    expect(publish).toHaveBeenCalledTimes(2);
    // L'original a servi : il disparaît.
    expect(attachments.discard).toHaveBeenCalledWith([voice]);
  });

  it('signale ceux qui ne sont pas (ou plus) amis, et garde l’original', async () => {
    const { service, attachments, historyWith } = setup();

    const result = await service.sendVoice(alice, input(['bob', 'dan']));

    expect(result).toEqual({
      sentTo: ['bob'],
      failed: [{ userId: 'dan', error: "Vous n'êtes plus amis" }],
    });
    expect(historyWith('bob')).toHaveLength(1);
    expect(attachments.discard).not.toHaveBeenCalled();
  });

  it('refuse le vocal de quelqu’un d’autre, sans l’effacer', async () => {
    const { service, attachments, historyWith } = setup();
    const bob = { id: 'bob', name: 'Bob' };

    const result = await service.sendVoice(bob, input(['carol']));

    expect(result.sentTo).toEqual([]);
    expect(historyWith('carol')).toHaveLength(0);
    expect(attachments.discard).not.toHaveBeenCalled();
  });

  it('un renvoi ne le fait pas partir deux fois', async () => {
    const { service, publish, historyWith } = setup();

    await service.sendVoice(alice, input(['bob']));
    const again = await service.sendVoice(alice, input(['bob']));

    expect(again).toEqual({ sentTo: ['bob'], failed: [] });
    expect(historyWith('bob')).toHaveLength(1);
    expect(historyWith('bob')[0].id).toBe(
      broadcastMessageId(BROADCAST_ID, 'bob'),
    );
    expect(publish).toHaveBeenCalledTimes(1);
  });

  it('donne à chaque ami un id de message différent', () => {
    expect(broadcastMessageId(BROADCAST_ID, 'bob')).not.toBe(
      broadcastMessageId(BROADCAST_ID, 'carol'),
    );
    expect(broadcastMessageId(BROADCAST_ID, 'bob')).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
  });

  it('dépose une annonce écrite dans chaque conversation, une seule fois', async () => {
    const { service, publish, historyWith } = setup();
    const text = {
      id: BROADCAST_ID,
      content: 'J’ai déménagé !',
      friendIds: ['bob', 'carol', 'dan'],
    };

    const result = await service.sendText(alice, text);
    await service.sendText(alice, text);

    expect(result).toEqual({
      sentTo: ['bob', 'carol'],
      failed: [{ userId: 'dan', error: "Vous n'êtes plus amis" }],
    });
    expect(historyWith('bob')).toMatchObject([
      { content: 'J’ai déménagé !', attachments: [] },
    ]);
    expect(historyWith('carol')[0].countdown.waitingFor).toEqual(['carol']);
    expect(publish).toHaveBeenCalledTimes(2);
  });
});
