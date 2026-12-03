// La vraie base n'est pas utile ici : une doublure de Prisma suffit.
jest.mock('../database/database.module', () => ({
  InjectPrisma: () => () => undefined,
}));

import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { PrismaClient } from '../generated/prisma/client';
import { friendshipPinField, MAX_PINNED } from './pins';
import { PinsService } from './pins.service';

interface Setup {
  friendship?: { status: string } | null;
  member?: { pinnedAt: Date | null } | null;
  /** Amis déjà épinglés. */
  pinnedFriends?: number;
  /** Groupes déjà épinglés. */
  pinnedGroups?: number;
}

function setup({
  friendship = { status: 'ACCEPTED' },
  member = { pinnedAt: null },
  pinnedFriends = 0,
  pinnedGroups = 0,
}: Setup = {}) {
  const prisma = {
    friendship: {
      findUnique: jest.fn().mockResolvedValue(friendship),
      // Compté de chaque côté de la paire : tous du premier côté, aucun de l'autre.
      count: jest
        .fn()
        .mockResolvedValueOnce(pinnedFriends)
        .mockResolvedValue(0),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    groupMember: {
      findUnique: jest.fn().mockResolvedValue(member),
      count: jest.fn().mockResolvedValue(pinnedGroups),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const service = new PinsService(prisma as unknown as PrismaClient);
  return { service, prisma };
}

describe('Épingles (règles)', () => {
  it('chacun range son épingle de son côté de la paire', () => {
    expect(friendshipPinField('ana', 'bob')).toBe('userAPinnedAt');
    expect(friendshipPinField('bob', 'ana')).toBe('userBPinnedAt');
  });
});

describe('PinsService', () => {
  it('épingle un ami, de son côté de l’amitié seulement', async () => {
    const { service, prisma } = setup();

    await expect(service.pinFriend('bob', 'ana')).resolves.toBe(true);
    const [{ where, data }] = prisma.friendship.updateMany.mock.calls[0] as [
      { where: Record<string, unknown>; data: Record<string, unknown> },
    ];
    expect(where).toMatchObject({
      userAId: 'ana',
      userBId: 'bob',
      userBPinnedAt: null,
    });
    expect(data.userBPinnedAt).toBeInstanceOf(Date);
    expect(data).not.toHaveProperty('userAPinnedAt');
  });

  it('n’épingle que ses amis, pas une simple demande', async () => {
    const { service } = setup({ friendship: { status: 'PENDING' } });
    await expect(service.pinFriend('ana', 'bob')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('n’épingle que les groupes dont on est membre', async () => {
    const { service } = setup({ member: null });
    await expect(service.pinGroup('ana', 'g1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it(`refuse un groupe de plus que ${MAX_PINNED.group}`, async () => {
    const { service, prisma } = setup({ pinnedGroups: MAX_PINNED.group });
    await expect(service.pinGroup('ana', 'g1')).rejects.toThrow(
      new BadRequestException(
        `Vous avez déjà épinglé ${MAX_PINNED.group} groupes : désépinglez-en un d'abord`,
      ),
    );
    expect(prisma.groupMember.updateMany).not.toHaveBeenCalled();
  });

  it(`refuse un ami de plus que ${MAX_PINNED.direct}`, async () => {
    const { service, prisma } = setup({ pinnedFriends: MAX_PINNED.direct });
    await expect(service.pinFriend('ana', 'bob')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.friendship.updateMany).not.toHaveBeenCalled();
  });

  it('compte amis et groupes chacun de son côté', async () => {
    const { service } = setup({
      pinnedFriends: MAX_PINNED.direct,
      pinnedGroups: MAX_PINNED.group - 1,
    });
    await expect(service.pinGroup('ana', 'g1')).resolves.toBe(true);

    const other = setup({ pinnedGroups: MAX_PINNED.group });
    await expect(other.service.pinFriend('ana', 'bob')).resolves.toBe(true);
  });

  it('épingler de nouveau garde sa place, même au maximum', async () => {
    const pinnedAt = new Date('2026-12-01');
    const { service, prisma } = setup({
      member: { pinnedAt },
      pinnedGroups: MAX_PINNED.group,
    });
    await expect(service.pinGroup('ana', 'g1')).resolves.toBe(false);
    expect(prisma.groupMember.updateMany).not.toHaveBeenCalled();
  });

  it('désépingle sans vérifier la limite', async () => {
    const { service, prisma } = setup({ pinnedGroups: MAX_PINNED.group });
    await expect(service.unpinGroup('ana', 'g1')).resolves.toBe(true);
    expect(prisma.groupMember.updateMany).toHaveBeenCalledWith({
      where: { groupId: 'g1', userId: 'ana', pinnedAt: { not: null } },
      data: { pinnedAt: null },
    });
  });
});
