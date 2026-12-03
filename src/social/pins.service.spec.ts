// La vraie base n'est pas utile ici : une doublure de Prisma suffit.
jest.mock('../database/database.module', () => ({
  InjectPrisma: () => () => undefined,
}));

import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { PrismaClient } from '../generated/prisma/client';
import { friendshipPinField, MAX_PINNED_CONVERSATIONS } from './pins';
import { PinsService } from './pins.service';

interface Setup {
  friendship?: { status: string } | null;
  member?: { pinnedAt: Date | null } | null;
  /** Conversations déjà épinglées. */
  pinned?: number;
}

function setup({
  friendship = { status: 'ACCEPTED' },
  member = { pinnedAt: null },
  pinned = 0,
}: Setup = {}) {
  const prisma = {
    friendship: {
      findUnique: jest.fn().mockResolvedValue(friendship),
      count: jest.fn().mockResolvedValue(0),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    groupMember: {
      findUnique: jest.fn().mockResolvedValue(member),
      count: jest.fn().mockResolvedValue(pinned),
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

  it(`refuse une épingle de plus que ${MAX_PINNED_CONVERSATIONS}`, async () => {
    const { service, prisma } = setup({ pinned: MAX_PINNED_CONVERSATIONS });
    await expect(service.pinGroup('ana', 'g1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.groupMember.updateMany).not.toHaveBeenCalled();
  });

  it('épingler de nouveau garde sa place, même au maximum', async () => {
    const pinnedAt = new Date('2026-12-01');
    const { service, prisma } = setup({
      member: { pinnedAt },
      pinned: MAX_PINNED_CONVERSATIONS,
    });
    await expect(service.pinGroup('ana', 'g1')).resolves.toBe(false);
    expect(prisma.groupMember.updateMany).not.toHaveBeenCalled();
  });

  it('désépingle sans vérifier la limite', async () => {
    const { service, prisma } = setup({ pinned: MAX_PINNED_CONVERSATIONS });
    await expect(service.unpinGroup('ana', 'g1')).resolves.toBe(true);
    expect(prisma.groupMember.updateMany).toHaveBeenCalledWith({
      where: { groupId: 'g1', userId: 'ana', pinnedAt: { not: null } },
      data: { pinnedAt: null },
    });
  });
});
