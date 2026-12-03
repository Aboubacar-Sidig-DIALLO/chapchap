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
  MAX_PINNED_CONVERSATIONS,
  PIN_LIMIT_ERROR,
} from './pins';
import { pairOf } from './social.utils';

const FRIEND_NOT_FOUND = 'Ami introuvable';
const GROUP_NOT_FOUND = 'Groupe introuvable';

/**
 * Épingler ses conversations préférées (amis ou groupes) en haut de
 * l'accueil, {@link MAX_PINNED_CONVERSATIONS} au plus. L'épingle est rangée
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
    await this.assertRoomFor(userId);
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
    await this.assertRoomFor(userId);
    return this.setGroupPin(userId, groupId, new Date());
  }

  unpinGroup(userId: string, groupId: string): Promise<boolean> {
    return this.setGroupPin(userId, groupId, null);
  }

  /**
   * Il reste une place parmi ses épingles. Deux onglets qui épinglent au même
   * instant pourraient la dépasser d'une : sans gravité, l'accueil les montre
   * toutes, et désépingler reste possible.
   */
  private async assertRoomFor(userId: string) {
    const [groups, asA, asB] = await Promise.all([
      this.prisma.groupMember.count({
        where: { userId, pinnedAt: { not: null } },
      }),
      this.prisma.friendship.count({
        where: { userAId: userId, userAPinnedAt: { not: null } },
      }),
      this.prisma.friendship.count({
        where: { userBId: userId, userBPinnedAt: { not: null } },
      }),
    ]);
    if (groups + asA + asB >= MAX_PINNED_CONVERSATIONS) {
      throw new BadRequestException(PIN_LIMIT_ERROR);
    }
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
