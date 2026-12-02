// Les vraies classes chargent Better Auth et Prisma : des doublures suffisent ici.
jest.mock('./social.gateway', () => ({ SocialGateway: class {} }));
jest.mock('./groups.service', () => ({ GroupsService: class {} }));
jest.mock('./conversation-access.service', () => ({
  ConversationAccessService: class {},
}));

import type { ConversationAccessService } from './conversation-access.service';
import type { GroupsService } from './groups.service';
import type { OngoingCallsService } from './ongoing-calls.service';
import { ScheduledCallsService } from './scheduled-calls.service';
import type { SocialEvents } from './social-events.service';
import type { SocialGateway } from './social.gateway';

const lea = { id: 'lea', name: 'Léa', image: null };

function setup({ isLocked = false, inCall = [] as string[] } = {}) {
  const conversation = {
    key: 'group:g1',
    memberIds: ['lea', 'tom', 'zoe'],
    isLocked,
  };
  const groupsService = {
    takeDueCalls: jest
      .fn()
      .mockResolvedValue([{ groupId: 'g1', by: lea, title: 'Point hebdo' }]),
  };
  const conversationAccess = {
    group: jest.fn().mockResolvedValue(conversation),
  };
  const ongoingCalls = {
    viewFor: jest.fn().mockReturnValue(
      inCall.length > 0
        ? {
            participants: inCall.map((id) => ({ id, name: id, image: null })),
          }
        : null,
    ),
  };
  const socialGateway = {
    notifyChange: jest.fn(),
    ringScheduledCall: jest.fn(),
  };
  const socialEvents = { groupUpdated: jest.fn() };
  const service = new ScheduledCallsService(
    groupsService as unknown as GroupsService,
    conversationAccess as unknown as ConversationAccessService,
    ongoingCalls as unknown as OngoingCallsService,
    socialGateway as unknown as SocialGateway,
    socialEvents as unknown as SocialEvents,
  );
  return { service, groupsService, conversation, socialGateway, socialEvents };
}

describe('ScheduledCallsService (appels de groupe prévus)', () => {
  it('fait sonner tous les membres à l’heure, au nom de son auteur et avec son sujet', async () => {
    const { service, conversation, socialGateway, socialEvents } = setup();

    await service.sweep();

    expect(socialGateway.ringScheduledCall).toHaveBeenCalledWith(
      conversation,
      ['lea', 'tom', 'zoe'],
      lea,
      'Point hebdo',
    );
    expect(socialGateway.notifyChange).toHaveBeenCalledWith([
      'lea',
      'tom',
      'zoe',
    ]);
    expect(socialEvents.groupUpdated).toHaveBeenCalledWith('g1');
  });

  it('ne dérange pas ceux qui sont déjà dans un appel en cours', async () => {
    const { service, socialGateway } = setup({ inCall: ['tom'] });

    await service.sweep();

    expect(socialGateway.ringScheduledCall).toHaveBeenCalledWith(
      expect.anything(),
      ['lea', 'zoe'],
      lea,
      'Point hebdo',
    );
  });

  it('ne sonne pas dans un groupe verrouillé, mais retire l’appel de sa fiche', async () => {
    const { service, socialGateway } = setup({ isLocked: true });

    await service.sweep();

    expect(socialGateway.ringScheduledCall).not.toHaveBeenCalled();
    expect(socialGateway.notifyChange).toHaveBeenCalled();
  });

  it('ne lance pas deux passages à la fois', async () => {
    const { service, groupsService } = setup();

    await Promise.all([service.sweep(), service.sweep()]);

    expect(groupsService.takeDueCalls).toHaveBeenCalledTimes(1);
  });
});
