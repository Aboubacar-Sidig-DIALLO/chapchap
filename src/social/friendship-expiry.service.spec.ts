// Les vraies classes chargent Better Auth et Prisma : des doublures suffisent ici.
jest.mock('./social.gateway', () => ({ SocialGateway: class {} }));
jest.mock('./temporary-friends.service', () => ({
  TemporaryFriendsService: class {},
}));

import { FriendshipExpiryService } from './friendship-expiry.service';
import type { SocialEvents } from './social-events.service';
import type { SocialGateway } from './social.gateway';
import type {
  DissolvedPair,
  EndingFriendship,
  TemporaryFriendsService,
} from './temporary-friends.service';

const alice = { id: 'alice', name: 'Alice', image: null };
const bob = { id: 'bob', name: 'Bob', image: null };

function setup({
  ending = [],
  dissolved = [],
}: {
  ending?: EndingFriendship[];
  dissolved?: DissolvedPair[];
}) {
  const temporaryFriends = {
    claimEndingNotices: jest.fn().mockResolvedValue(ending),
    dissolveExpired: jest.fn().mockResolvedValue(dissolved),
  };
  const socialGateway = { notifyChange: jest.fn() };
  const socialEvents = { revokeAccess: jest.fn() };
  const service = new FriendshipExpiryService(
    temporaryFriends as unknown as TemporaryFriendsService,
    socialGateway as unknown as SocialGateway,
    socialEvents as unknown as SocialEvents,
  );
  return { service, temporaryFriends, socialGateway, socialEvents };
}

describe('FriendshipExpiryService (amis tempo)', () => {
  it('propose de garder le lien à qui ne l’a pas encore fait', async () => {
    const expiresAt = new Date('2026-12-05T06:00:00Z');
    const { service, socialGateway } = setup({
      ending: [
        { userA: alice, userB: bob, expiresAt, keptByA: true, keptByB: false },
      ],
    });

    await service.sweep();

    expect(socialGateway.notifyChange).toHaveBeenCalledTimes(1);
    expect(socialGateway.notifyChange).toHaveBeenCalledWith(['bob'], {
      type: 'friend-ending',
      user: alice,
      expiresAt: expiresAt.toISOString(),
    });
  });

  it('prévient chacun de la fin et ferme leur conversation', async () => {
    const { service, socialGateway, socialEvents } = setup({
      dissolved: [{ userA: alice, userB: bob, wasFriends: true }],
    });

    await service.sweep();

    expect(socialGateway.notifyChange).toHaveBeenCalledWith(['alice'], {
      type: 'friend-ended',
      user: bob,
    });
    expect(socialGateway.notifyChange).toHaveBeenCalledWith(['bob'], {
      type: 'friend-ended',
      user: alice,
    });
    expect(socialEvents.revokeAccess).toHaveBeenCalledWith({
      conversationKey: 'direct:alice:bob',
      userIds: ['alice', 'bob'],
    });
  });

  it('efface sans annonce une demande tempo restée sans réponse', async () => {
    const { service, socialGateway, socialEvents } = setup({
      dissolved: [{ userA: alice, userB: bob, wasFriends: false }],
    });

    await service.sweep();

    expect(socialGateway.notifyChange).toHaveBeenCalledTimes(1);
    expect(socialGateway.notifyChange).toHaveBeenCalledWith(['alice', 'bob']);
    expect(socialEvents.revokeAccess).not.toHaveBeenCalled();
  });

  it('ne lance pas deux balayages à la fois', async () => {
    const { service, temporaryFriends } = setup({});

    await Promise.all([service.sweep(), service.sweep()]);

    expect(temporaryFriends.dissolveExpired).toHaveBeenCalledTimes(1);
  });
});
