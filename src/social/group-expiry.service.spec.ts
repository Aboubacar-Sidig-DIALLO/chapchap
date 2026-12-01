// Les vraies classes chargent Better Auth et Prisma : des doublures suffisent ici.
jest.mock('./social.gateway', () => ({ SocialGateway: class {} }));
jest.mock('./groups.service', () => ({ GroupsService: class {} }));

import { GroupExpiryService } from './group-expiry.service';
import type { GroupsService } from './groups.service';
import type { SocialEvents } from './social-events.service';
import type { SocialGateway } from './social.gateway';

function setup(
  dissolved: Awaited<ReturnType<GroupsService['dissolveExpired']>>,
) {
  const groupsService = {
    dissolveExpired: jest.fn().mockResolvedValue(dissolved),
  };
  const socialGateway = { notifyChange: jest.fn() };
  const socialEvents = { revokeAccess: jest.fn() };
  const service = new GroupExpiryService(
    groupsService as unknown as GroupsService,
    socialGateway as unknown as SocialGateway,
    socialEvents as unknown as SocialEvents,
  );
  return { service, groupsService, socialGateway, socialEvents };
}

describe('GroupExpiryService (groupes éphémères)', () => {
  it('prévient les membres et ferme la conversation d’un groupe dissous', async () => {
    const group = { id: 'g1', name: 'Soirée' };
    const { service, socialGateway, socialEvents } = setup([
      { group, memberIds: ['alice', 'bob'] },
    ]);

    await service.sweep();

    expect(socialGateway.notifyChange).toHaveBeenCalledWith(['alice', 'bob'], {
      type: 'group-dissolved',
      group,
    });
    expect(socialEvents.revokeAccess).toHaveBeenCalledWith({
      conversationKey: 'group:g1',
      userIds: ['alice', 'bob'],
      isGone: true,
    });
  });

  it('ne lance pas deux balayages à la fois', async () => {
    const { service, groupsService } = setup([]);

    await Promise.all([service.sweep(), service.sweep()]);

    expect(groupsService.dissolveExpired).toHaveBeenCalledTimes(1);
  });
});
