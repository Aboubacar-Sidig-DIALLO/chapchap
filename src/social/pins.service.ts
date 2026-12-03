import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectPrisma } from '../database/database.module';
import {
  FriendshipStatus,
  type PrismaClient,
} from '../generated/prisma/client';
import {
  type FriendshipPinField,
  friendshipPinField,
  MAX_PINNED,
  PIN_LIMIT_ERRORS,
} from './pins';
import { pairOf } from './social.utils';

const FRIEND_NOT_FOUND = 'Ami introuvable';
const GROUP_NOT_FOUND = 'Groupe introuvable';

/** Refuse une épingle de plus quand `pinned` atteint la limite de ce type de conversation. */
function assertRoom(type: keyof typeof MAX_PINNED, pinned: number) {
  if (pinned >= MAX_PINNED[type]) {
    throw new BadRequestException(PIN_LIMIT_ERRORS[type]);
  }
}

/**
 * Épingler ses conversations préférées en haut de l'accueil : au plus 3 amis
 * et 3 groupes ({@link MAX_PINNED}), comptés chacun de son côté (épingler un
 * groupe ne prend jamais la place d'un ami). L'épingle est rangée
 * sur le lien lui-même (l'amitié, l'adhésion au groupe) : elle disparaît avec
 * lui, sans jamais rien laisser derrière. Personne d'autre ne la voit.
 *
 * Épingler une conversation déjà épinglée, ou désépingler celle qui ne l'est
 * pas, ne change rien : sa place reste la même. `true` si quelque chose a changé.
 */
@Injectable()
export class PinsService {
  constructor(@InjectPrisma() private readonly prisma: PrismaClient) {}

  async pinFriend(userId: string, friendId: string): Promise<boolean> {
    const field = friendshipPinField(userId, friendId);
    const friendship = await this.prisma.friendship.findUnique({
      where: { userAId_userBId: pairOf(userId, friendId) },
      select: { status: true, [field]: true },
    });
    if (friendship?.status !== FriendshipStatus.ACCEPTED) {
      throw new NotFoundException(FRIEND_NOT_FOUND);
    }
    if (friendship[field]) return false;
    await this.assertRoomForFriend(userId);
    return this.setFriendPin(userId, friendId, field, new Date());
  }

  unpinFriend(userId: string, friendId: string): Promise<boolean> {
    const field = friendshipPinField(userId, friendId);
    return this.setFriendPin(userId, friendId, field, null);
  }

  async pinGroup(userId: string, groupId: string): Promise<boolean> {
    const member = await this.prisma.groupMember.findUnique({
      where: { groupId_userId: { groupId, userId } },
      select: { pinnedAt: true },
    });
    if (!member) throw new NotFoundException(GROUP_NOT_FOUND);
    if (member.pinnedAt) return false;
    await this.assertRoomForGroup(userId);
    return this.setGroupPin(userId, groupId, new Date());
  }

  unpinGroup(userId: string, groupId: string): Promise<boolean> {
    return this.setGroupPin(userId, groupId, null);
  }

  /**
   * Il reste une place parmi ses amis épinglés. Deux onglets qui épinglent au
   * même instant pourraient la dépasser d'une : sans gravité, l'accueil les
   * montre tous, et désépingler reste possible.
   */
  private async assertRoomForFriend(userId: string) {
    const [asA, asB] = await Promise.all([
      this.prisma.friendship.count({
        where: { userAId: userId, userAPinnedAt: { not: null } },
      }),
      this.prisma.friendship.count({
        where: { userBId: userId, userBPinnedAt: { not: null } },
      }),
    ]);
    assertRoom('direct', asA + asB);
  }

  /** Il reste une place parmi ses groupes épinglés (même tolérance). */
  private async assertRoomForGroup(userId: string) {
    const pinned = await this.prisma.groupMember.count({
      where: { userId, pinnedAt: { not: null } },
    });
    assertRoom('group', pinned);
  }

  /** Pose (ou retire, `null`) l'épingle d'un ami ; seulement si elle change. */
  private async setFriendPin(
    userId: string,
    friendId: string,
    field: FriendshipPinField,
    pinnedAt: Date | null,
  ): Promise<boolean> {
    const { count } = await this.prisma.friendship.updateMany({
      where: {
        ...pairOf(userId, friendId),
        status: FriendshipStatus.ACCEPTED,
        [field]: pinnedAt ? null : { not: null },
      },
      data: { [field]: pinnedAt },
    });
    return count > 0;
  }

  /** Pose (ou retire, `null`) l'épingle d'un groupe ; seulement si elle change. */
  private async setGroupPin(
    userId: string,
    groupId: string,
    pinnedAt: Date | null,
  ): Promise<boolean> {
    const { count } = await this.prisma.groupMember.updateMany({
      where: { groupId, userId, pinnedAt: pinnedAt ? null : { not: null } },
      data: { pinnedAt },
    });
    return count > 0;
  }
}
