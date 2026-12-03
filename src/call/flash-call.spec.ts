import { ChatService } from '../chat/chat.service';
import type { Conversation } from '../social/conversation-access.service';
import { OngoingCallsService } from '../social/ongoing-calls.service';
import type { CallTransport } from './call-transport';
import { CallCoordinator } from './call.coordinator';
import { CallRoom, CallService } from './call.service';
import { parseFlashMinutes } from './flash-call';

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
  rolesByUser: { ana: 'owner', bob: 'member' },
  memberIds: ['ana', 'bob'],
  groupId: 'g1',
};
const ana = { id: 'ana', name: 'Ana' };
const bob = { id: 'bob', name: 'Bob' };
const audio = { audio: true, video: false };
const FIVE_MINUTES = 5 * 60_000;

describe('parseFlashMinutes', () => {
  it('accepte de 1 à 60 minutes entières, rien pour un appel ordinaire', () => {
    expect(parseFlashMinutes(undefined)).toBeNull();
    expect(parseFlashMinutes(1)).toBe(60_000);
    expect(parseFlashMinutes(60)).toBe(60 * 60_000);
  });

  it('refuse le reste', () => {
    for (const value of [0, 61, 2.5, -5, '10', Number.NaN]) {
      expect(parseFlashMinutes(value)).toBe('invalid');
    }
  });
});

describe('CallRoom (appel éclair)', () => {
  it('entre amis, le minuteur ne part qu’à la réponse', () => {
    const room = new CallRoom(direct);
    room.join('p1', ana, audio, FIVE_MINUTES);
    expect(room.flash()).toEqual({ durationMs: FIVE_MINUTES, endsAt: null });

    room.join('p2', bob, audio);
    const { endsAt } = room.flash()!;
    expect(Date.parse(endsAt!) - Date.parse(room.startedAt()!)).toBe(
      FIVE_MINUTES,
    );
  });

  it('seul celui qui lance l’appel en choisit la durée', () => {
    const room = new CallRoom(group);
    room.join('p1', ana, audio);
    room.join('p2', bob, audio, FIVE_MINUTES);
    expect(room.flash()).toBeNull();
  });

  it('la trace dit que c’était un appel éclair, et s’il est allé au bout', () => {
    const room = new CallRoom(group);
    room.join('p1', ana, audio, FIVE_MINUTES);
    room.markRanOut();
    room.clear();
    expect(room.endIfEmpty()?.flash).toEqual({
      durationMs: FIVE_MINUTES,
      ranOut: true,
    });
  });
});

describe('CallCoordinator (appel éclair)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  function setup() {
    const callService = new CallService();
    const chatService = new ChatService();
    const transport = {
      participants: jest.fn(),
      floor: jest.fn(),
      flash: jest.fn(),
      ended: jest.fn(),
      newMessage: jest.fn(),
    };
    const coordinator = new CallCoordinator(
      callService,
      chatService,
      new OngoingCallsService(),
      transport as unknown as CallTransport,
    );
    const join = (peerId: string, user: typeof ana, flashMs?: number) =>
      coordinator.join(
        callService.room(group),
        { peerId, user },
        audio,
        flashMs,
      );
    return { coordinator, callService, chatService, transport, join };
  }

  it('termine l’appel pour tous à l’heure dite, et le note dans la trace', () => {
    const { callService, chatService, transport, join } = setup();
    join('p-ana', ana, FIVE_MINUTES);
    join('p-bob', bob);

    jest.advanceTimersByTime(FIVE_MINUTES - 1);
    expect(callService.find(group.key)).not.toBeNull();

    jest.advanceTimersByTime(1);
    expect(transport.ended).toHaveBeenCalledWith(['p-ana', 'p-bob']);
    expect(callService.find(group.key)).toBeNull();
    const [trace] = chatService.conversation(group.key).getHistory();
    expect(trace.call?.flash).toEqual({
      durationMs: FIVE_MINUTES,
      ranOut: true,
    });
  });

  it('un appel terminé avant l’heure n’en arrête pas un suivant', () => {
    const { coordinator, callService, transport, join } = setup();
    join('p-ana', ana, FIVE_MINUTES);
    coordinator.leave(group.key, 'p-ana');

    join('p-bob', bob);
    jest.advanceTimersByTime(FIVE_MINUTES);
    expect(callService.find(group.key)).not.toBeNull();
    expect(transport.flash).toHaveBeenLastCalledWith(group.key, null);
  });
});
