import { BadRequestException } from '@nestjs/common';
import { assertNoBlockBetween, CANNOT_JOIN, type Db } from './groups.service';

/** Une base où `blocks` sont les blocages (`[qui bloque, qui est bloqué]`). */
function dbWith(blocks: [string, string][]) {
  const matches = (
    ids: { in: string[] },
    others: { in: string[] },
    [a, b]: [string, string],
  ) => ids.in.includes(a) && others.in.includes(b);

  return {
    userBlock: {
      findFirst: ({
        where,
      }: {
        where: {
          OR: { blockerId: { in: string[] }; blockedId: { in: string[] } }[];
        };
      }) =>
        Promise.resolve(
          blocks.find((block) =>
            where.OR.some((side) =>
              matches(side.blockerId, side.blockedId, block),
            ),
          ) ?? null,
        ),
    },
  } as unknown as Db;
}

describe('assertNoBlockBetween (un blocage tient aussi dans les groupes)', () => {
  it('refuse l’arrivée de qui a bloqué un membre, ou a été bloqué par lui', async () => {
    const db = dbWith([['alice', 'bob']]);

    // Bob, bloqué par Alice, ne la rejoint pas ; Alice ne rejoint pas Bob non plus.
    await expect(
      assertNoBlockBetween(db, ['bob'], ['alice', 'carol'], CANNOT_JOIN),
    ).rejects.toThrow(new BadRequestException(CANNOT_JOIN));
    await expect(
      assertNoBlockBetween(db, ['alice'], ['bob'], CANNOT_JOIN),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('laisse entrer qui n’a aucun blocage avec les membres', async () => {
    const db = dbWith([['alice', 'bob']]);

    await expect(
      assertNoBlockBetween(db, ['dan'], ['alice', 'bob'], CANNOT_JOIN),
    ).resolves.toBeUndefined();
    await expect(
      assertNoBlockBetween(db, [], ['alice'], CANNOT_JOIN),
    ).resolves.toBeUndefined();
  });
});
