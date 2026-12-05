import { ChatService } from '../chat/chat.service';
import type { Conversation } from '../social/conversation-access.service';
import { OngoingCallsService } from '../social/ongoing-calls.service';
import type { CallTransport } from './call-transport';
import { CallCoordinator } from './call.coordinator';
import { CallService } from './call.service';

const direct: Conversation = {
  key: 'direct:ana:bob',
  type: 'direct',
  title: 'Bob',
  photoUrl: null,
  memberIds: ['ana', 'bob'],
  members: [],
  rightsByUser: {},
  rolesByUser: { ana: 'member', bob: 'member' },
  friendId: 'bob',
};
const ana = { id: 'ana', name: 'Ana' };
const media = { audio: true, video: false };

describe('raccrocher pendant la sonnerie', () => {
  it('termine l’appel et annonce la fin sur l’accueil', () => {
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
    const updates: unknown[] = [];
    ongoingCalls.changes$.subscribe((u) => updates.push(u));
    const coordinator = new CallCoordinator(
      callService,
      chatService,
      ongoingCalls,
      transport as unknown as CallTransport,
    );

    const room = callService.room(direct);
    coordinator.join(room, { peerId: 'p-ana', user: ana }, media);
    expect(room.isRinging()).toBe(true);
    expect(ongoingCalls.viewFor(direct.key, 'bob')).not.toBeNull();
    expect(updates).toHaveLength(1);

    coordinator.leave(direct.key, 'p-ana');
    expect(callService.find(direct.key)).toBeNull();
    expect(ongoingCalls.viewFor(direct.key, 'bob')).toBeNull();
    expect(updates).toHaveLength(2);
    expect((updates[1] as { call: unknown }).call).toBeNull();
  });
});
