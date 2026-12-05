import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { InjectPrisma } from '../database/database.module';
import {
  FriendshipStatus,
  type PrismaClient,
} from '../generated/prisma/client';
import {
  friendshipKeepField,
  LASTING,
  TEMPORARY_LIMIT_ERRORS,
} from './friendship-lifetime';
import { GroupVoicesService } from './group-voices.service';
import {
  FRIENDSHIP_ENDING_NOTICE_MS,
  MAX_TEMPORARY_FRIENDS,
  PUBLIC_USER_SELECT,
} from './social.constants';
import type { PublicUser } from './social.types';
import { pairOf } from './social.utils';

/** Les deux membres d'un lien tempo, de quoi prévenir chacun avec le nom de l'autre. */
export interface TemporaryPair {
  userA: PublicUser;
  userB: PublicUser;
}

/** Un lien (ou une demande) tempo échu, supprimé. */
export interface DissolvedPair extends TemporaryPair {
  /** `true` : c'étaient des amis, leur conversation se ferme ; `false` : une demande restée sans réponse. */
  wasFriends: boolean;
}

/** Un lien dont la fin approche : qui prévenir (ceux qui ne l'ont pas encore gardé). */
export interface EndingFriendship extends TemporaryPair {
  expiresAt: Date;
  keptByA: boolean;
  keptByB: boolean;
}

/** Le résultat d'un choix de garder (ou non) un lien tempo. */
export interface KeepChange {
  /** `false` : c'était déjà votre choix. */
  changed: boolean;
  /** L'autre l'avait gardé aussi : l'amitié dure désormais, avec lui. `null` sinon. */
  lastingWith: PublicUser | null;
}

const PAIR_SELECT = {
  id: true,
  expiresAt: true,
  userAKeepsAt: true,
  userBKeepsAt: true,
  userA: { select: PUBLIC_USER_SELECT },
  userB: { select: PUBLIC_USER_SELECT },
} as const;

/**
 * Les règles propres aux amis tempo : leur nombre, le choix secret de
 * garder le lien, l'annonce de la fin qui approche, puis la dissolution.
 */
@Injectable()
export class TemporaryFriendsService {
  constructor(
    @InjectPrisma() private readonly prisma: PrismaClient,
    private readonly groupVoices: GroupVoicesService,
  ) {}

  /**
   * Refuse un nouveau lien tempo si `userId` (ou `otherId`, quand on le
   * connaît déjà) en a trop.
   */
  async assertRoom(
    userId: string,
    otherId: string | null = null,
    now = new Date(),
  ) {
    const [mine, theirs] = await Promise.all([
      this.countLive(userId, now),
      otherId ? this.countLive(otherId, now) : 0,
    ]);
    if (mine >= MAX_TEMPORARY_FRIENDS) {
      throw new ConflictException(TEMPORARY_LIMIT_ERRORS.self);
    }
    if (theirs >= MAX_TEMPORARY_FRIENDS) {
      throw new ConflictException(TEMPORARY_LIMIT_ERRORS.other);
    }
  }

  /**
   * `userId` choisit de garder (`kept`) son lien tempo avec `otherId`,
   * ou se ravise. S'ils l'ont gardé tous les deux, l'amitié devient durable.
   * Deux choix simultanés aboutissent : le second voit le premier.
   */
  async setKept(
    userId: string,
    otherId: string,
    kept: boolean,
    now = new Date(),
  ): Promise<KeepChange> {
    const pair = pairOf(userId, otherId);
    const mine = friendshipKeepField(userId, otherId);
    const theirs = friendshipKeepField(otherId, userId);
    const live = {
      ...pair,
      status: FriendshipStatus.ACCEPTED,
      expiresAt: { gt: now },
    };

    const exists = await this.prisma.friendship.count({ where: live });
    if (exists === 0) {
      throw new BadRequestException(
        'Ce lien n’est pas (ou plus) un lien tempo',
      );
    }
    const { count } = await this.prisma.friendship.updateMany({
      where: { ...live, [mine]: kept ? null : { not: null } },
      data: { [mine]: kept ? now : null },
    });
    if (!kept) return { changed: count > 0, lastingWith: null };

    const lasting = await this.prisma.friendship.updateMany({
      where: { ...live, [mine]: { not: null }, [theirs]: { not: null } },
      data: LASTING,
    });
    const lastingWith =
      lasting.count > 0
        ? await this.prisma.user.findUnique({
            where: { id: otherId },
            select: PUBLIC_USER_SELECT,
          })
        : null;
    return { changed: count > 0 || lastingWith !== null, lastingWith };
  }

  /**
   * Les liens dont la fin arrive dans l'heure, pas encore annoncée : chacun
   * n'est réclamé qu'une fois (même si deux balayages se croisent).
   */
  async claimEndingNotices(now = new Date()): Promise<EndingFriendship[]> {
    const due = await this.prisma.friendship.findMany({
      where: {
        status: FriendshipStatus.ACCEPTED,
        endingNoticeAt: null,
        expiresAt: {
          gt: now,
          lte: new Date(now.getTime() + FRIENDSHIP_ENDING_NOTICE_MS),
        },
      },
      select: PAIR_SELECT,
    });

    const claimed: EndingFriendship[] = [];
    for (const friendship of due) {
      const { count } = await this.prisma.friendship.updateMany({
        where: { id: friendship.id, endingNoticeAt: null },
        data: { endingNoticeAt: now },
      });
      if (count === 0 || !friendship.expiresAt) continue;
      claimed.push({
        userA: friendship.userA,
        userB: friendship.userB,
        expiresAt: friendship.expiresAt,
        keptByA: friendship.userAKeepsAt !== null,
        keptByB: friendship.userBKeepsAt !== null,
      });
    }
    return claimed;
  }

  /**
   * Dissout les liens tempo arrivés à échéance, comme un retrait : les
   * blocages entre eux partent avec. Chaque lien est relu dans sa
   * transaction : gardé par les deux entre-temps, il est épargné. Une
   * demande tempo restée sans réponse disparaît de même (`wasFriends`).
   */
  async dissolveExpired(now = new Date()): Promise<DissolvedPair[]> {
    const due = await this.prisma.friendship.findMany({
      where: { expiresAt: { lte: now } },
      select: { ...PAIR_SELECT, status: true, messageVoice: true },
    });

    const dissolved: DissolvedPair[] = [];
    for (const { id, userA, userB, status, messageVoice } of due) {
      const removed = await this.prisma.$transaction(async (tx) => {
        const { count } = await tx.friendship.deleteMany({
          where: { id, expiresAt: { lte: now } },
        });
        if (count === 0) return false;
        await tx.userBlock.deleteMany({
          where: {
            OR: [
              { blockerId: userA.id, blockedId: userB.id },
              { blockerId: userB.id, blockedId: userA.id },
            ],
          },
        });
        return true;
      });
      if (removed) {
        await this.groupVoices.removeFriendNote(messageVoice);
        dissolved.push({
          userA,
          userB,
          wasFriends: status === FriendshipStatus.ACCEPTED,
        });
      }
    }
    return dissolved;
  }

  /** Les liens tempo encore en cours de `userId` (les demandes ne comptent pas). */
  private countLive(userId: string, now: Date) {
    return this.prisma.friendship.count({
      where: {
        OR: [{ userAId: userId }, { userBId: userId }],
        status: FriendshipStatus.ACCEPTED,
        expiresAt: { gt: now },
      },
    });
  }
}
