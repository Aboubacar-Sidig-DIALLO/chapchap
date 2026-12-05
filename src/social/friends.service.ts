import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectPrisma } from '../database/database.module';
import {
  FriendshipStatus,
  type Friendship,
  type PrismaClient,
} from '../generated/prisma/client';
import { PrismaClientKnownRequestError } from '../generated/prisma/internal/prismaNamespace';
import { directKey } from './conversation-access.service';
import {
  endingNoticeAtStart,
  friendshipKeepField,
  friendshipLifetimeError,
  LASTING,
  notExpired,
} from './friendship-lifetime';
import { OngoingCallsService } from './ongoing-calls.service';
import { friendshipPinField } from './pins';
import { PresenceService } from './presence.service';
import { PUBLIC_USER_SELECT, SEARCH_MAX_RESULTS } from './social.constants';
import { escapeLike, pairOf } from './social.utils';
import { TemporaryFriendsService } from './temporary-friends.service';
import type {
  Blocking,
  FriendshipChange,
  FriendsOverview,
  PublicUser,
  Relation,
  SearchResult,
} from './social.types';

function relationOf(
  friendship: Pick<Friendship, 'status' | 'requesterId'> | null,
  userId: string,
): Relation {
  if (!friendship) return 'none';
  if (friendship.status === FriendshipStatus.ACCEPTED) return 'friend';
  return friendship.requesterId === userId ? 'outgoing' : 'incoming';
}

/** Tous les liens d'amitié qui impliquent `userId`. */
function involving(userId: string) {
  return { OR: [{ userAId: userId }, { userBId: userId }] };
}

const byName = (a: PublicUser, b: PublicUser) =>
  a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' });

@Injectable()
export class FriendsService {
  constructor(
    @InjectPrisma() private readonly prisma: PrismaClient,
    private readonly presence: PresenceService,
    private readonly ongoingCalls: OngoingCallsService,
    private readonly temporaryFriends: TemporaryFriendsService,
  ) {}

  /** Tous ceux qui ont un lien avec `userId` : amis et demandes en cours, dans les deux sens. */
  async relatedUserIds(userId: string): Promise<string[]> {
    const friendships = await this.prisma.friendship.findMany({
      where: involving(userId),
      select: { userAId: true, userBId: true },
    });
    return friendships.map((friendship) =>
      friendship.userAId === userId ? friendship.userBId : friendship.userAId,
    );
  }

  /** Identifiants des amis de `userId` (demandes acceptées). */
  async friendIds(userId: string): Promise<string[]> {
    const friendships = await this.prisma.friendship.findMany({
      where: {
        status: FriendshipStatus.ACCEPTED,
        AND: [involving(userId), notExpired(new Date())],
      },
      select: { userAId: true, userBId: true },
    });
    return friendships.map((f) =>
      f.userAId === userId ? f.userBId : f.userAId,
    );
  }

  /** Recherche par nom (hors soi-même), avec le lien que l'on a avec chacun. */
  async search(userId: string, query: string): Promise<SearchResult[]> {
    const users = await this.prisma.user.findMany({
      where: {
        id: { not: userId },
        name: { contains: escapeLike(query), mode: 'insensitive' },
      },
      select: PUBLIC_USER_SELECT,
      orderBy: { name: 'asc' },
      take: SEARCH_MAX_RESULTS,
    });
    if (users.length === 0) return [];

    const ids = users.map((user) => user.id);
    const friendships = await this.prisma.friendship.findMany({
      where: {
        AND: [
          {
            OR: [
              { userAId: userId, userBId: { in: ids } },
              { userBId: userId, userAId: { in: ids } },
            ],
          },
          notExpired(new Date()),
        ],
      },
    });
    const byOtherId = new Map(
      friendships.map((f) => [f.userAId === userId ? f.userBId : f.userAId, f]),
    );

    return users.map((user) => {
      const friendship = byOtherId.get(user.id) ?? null;
      return {
        ...user,
        relation: relationOf(friendship, userId),
        expiresAt: friendship?.expiresAt?.toISOString() ?? null,
      };
    });
  }

  /** Amis, demandes reçues et demandes envoyées. */
  async overview(userId: string): Promise<FriendsOverview> {
    const userSelect = { ...PUBLIC_USER_SELECT, lastSeenAt: true } as const;
    const [friendships, blocks] = await Promise.all([
      this.prisma.friendship.findMany({
        // Un lien tempo échu n'est plus montré, même avant son balayage.
        where: { AND: [involving(userId), notExpired(new Date())] },
        include: {
          userA: { select: userSelect },
          userB: { select: userSelect },
        },
      }),
      this.prisma.userBlock.findMany({
        where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
        select: { blockerId: true, blockedId: true },
      }),
    ]);
    const blockingOf = (otherId: string): Blocking | null => {
      if (blocks.some((block) => block.blockedId === otherId)) return 'by-me';
      return blocks.some((block) => block.blockerId === otherId)
        ? 'by-them'
        : null;
    };

    const overview: FriendsOverview = {
      friends: [],
      incoming: [],
      outgoing: [],
    };
    for (const friendship of friendships) {
      const { lastSeenAt, ...other } =
        friendship.userAId === userId ? friendship.userB : friendship.userA;
      const relation = relationOf(friendship, userId);
      // La présence n'est montrée qu'aux amis, jamais pour une simple demande.
      if (relation === 'friend') {
        const online = this.presence.isOnline(other.id);
        overview.friends.push({
          ...other,
          presence: {
            online,
            lastSeenAt: online ? null : (lastSeenAt?.toISOString() ?? null),
          },
          call: this.ongoingCalls.viewFor(directKey(userId, other.id), userId),
          blocking: blockingOf(other.id),
          // Seule votre épingle : la sienne ne vous regarde pas.
          pinnedAt:
            friendship[friendshipPinField(userId, other.id)]?.toISOString() ??
            null,
          expiresAt: friendship.expiresAt?.toISOString() ?? null,
          // Votre choix seulement : le sien ne vous est jamais dit.
          isKept: friendship[friendshipKeepField(userId, other.id)] !== null,
        });
        continue;
      }
      const request = {
        ...other,
        expiresAt: friendship.expiresAt?.toISOString() ?? null,
      };
      if (relation === 'incoming') overview.incoming.push(request);
      else overview.outgoing.push(request);
    }

    overview.friends.sort(byName);
    overview.incoming.sort(byName);
    overview.outgoing.sort(byName);
    return overview;
  }

  /**
   * Demande `otherId` en ami : pour de bon, ou tempo jusqu'à `expiresAt`.
   * S'il nous avait déjà fait une demande, c'est une acceptation, à ses
   * conditions : vous devenez amis, pour la durée qu'il a proposée.
   */
  async addFriend(
    userId: string,
    otherId: string,
    expiresAt: Date | null = null,
  ): Promise<FriendshipChange> {
    if (otherId === userId) {
      throw new BadRequestException(
        'Vous ne pouvez pas vous ajouter vous-même',
      );
    }
    const other = await this.prisma.user.findUnique({
      where: { id: otherId },
      select: { id: true },
    });
    if (!other) throw new NotFoundException('Utilisateur introuvable');

    const now = new Date();
    const pair = pairOf(userId, otherId);
    // Une demande tempo échue, pas encore balayée, ne compte plus. Un lien
    // échu, lui, attend le balayage, qui ferme aussi la conversation.
    await this.prisma.friendship.deleteMany({
      where: {
        ...pair,
        status: FriendshipStatus.PENDING,
        expiresAt: { lte: now },
      },
    });
    const existing = await this.prisma.friendship.findUnique({
      where: { userAId_userBId: pair },
    });

    if (!existing) {
      await this.assertTempoRequest(userId, otherId, expiresAt, now);
      try {
        await this.prisma.friendship.create({
          data: { ...pair, requesterId: userId, expiresAt },
        });
        return { relation: 'outgoing', changed: true };
      } catch (error) {
        // Demande croisée au même instant : on repart du lien créé par l'autre.
        if (isUniqueViolation(error)) {
          return this.addFriend(userId, otherId, expiresAt);
        }
        throw error;
      }
    }

    if (relationOf(existing, userId) === 'incoming') {
      const end = existing.expiresAt;
      if (end) await this.temporaryFriends.assertRoom(userId, otherId, now);
      await this.prisma.friendship.update({
        where: { id: existing.id },
        data: {
          status: FriendshipStatus.ACCEPTED,
          endingNoticeAt: end && endingNoticeAtStart(end, now),
        },
      });
      return { relation: 'friend', changed: true };
    }
    return { relation: relationOf(existing, userId), changed: false };
  }

  /** Une nouvelle demande tempo : une durée permise, et de la place des deux côtés. */
  private async assertTempoRequest(
    userId: string,
    otherId: string,
    expiresAt: Date | null,
    now: Date,
  ) {
    if (!expiresAt) return;
    const error = friendshipLifetimeError(expiresAt, now.getTime());
    if (error) throw new BadRequestException(error);
    await this.temporaryFriends.assertRoom(userId, otherId, now);
  }

  /**
   * L'amitié en cours entre `userId` et `otherId` (sa fin, si c'est un lien
   * tempo) ; `null` s'ils ne sont pas amis, ou si le lien a expiré.
   */
  async liveFriendship(
    userId: string,
    otherId: string,
  ): Promise<{ expiresAt: Date | null } | null> {
    const friendship = await this.prisma.friendship.findFirst({
      where: {
        ...pairOf(userId, otherId),
        status: FriendshipStatus.ACCEPTED,
        ...notExpired(new Date()),
      },
      select: { expiresAt: true },
    });
    return friendship;
  }

  /**
   * Rend `userId` et `inviterId` amis d'emblée : `userId` accepte l'invitation
   * que `inviterId` lui a donnée (lien ou QR code), ce qui vaut accord des
   * deux. Une demande en cours, dans un sens ou dans l'autre, est acceptée.
   *
   * `expiresAt` : amis tempo, jusqu'à cette date. Une invitation sans
   * fin rend durable un lien tempo en cours ; l'inverse ne raccourcit
   * jamais une amitié qui dure.
   */
  async befriend(
    userId: string,
    inviterId: string,
    expiresAt: Date | null = null,
  ): Promise<FriendshipChange> {
    if (inviterId === userId) {
      throw new BadRequestException(
        'Vous ne pouvez pas vous ajouter vous-même',
      );
    }
    const pair = pairOf(userId, inviterId);
    const current = await this.liveFriendship(userId, inviterId);
    if (current) {
      if (expiresAt || !current.expiresAt) {
        return { relation: 'friend', changed: false };
      }
      await this.prisma.friendship.update({
        where: { userAId_userBId: pair },
        data: { ...LASTING, status: FriendshipStatus.ACCEPTED },
      });
      return { relation: 'friend', changed: true };
    }

    const now = new Date();
    if (expiresAt)
      await this.temporaryFriends.assertRoom(userId, inviterId, now);
    const lifetime = {
      expiresAt,
      userAKeepsAt: null,
      userBKeepsAt: null,
      endingNoticeAt: expiresAt && endingNoticeAtStart(expiresAt, now),
    };
    // Un lien échu pas encore balayé repart de zéro, sans ses anciens blocages.
    await this.prisma.$transaction([
      this.prisma.userBlock.deleteMany({
        where: blocksBetween(userId, inviterId),
      }),
      this.prisma.friendship.upsert({
        where: { userAId_userBId: pair },
        create: {
          ...pair,
          requesterId: inviterId,
          status: FriendshipStatus.ACCEPTED,
          ...lifetime,
        },
        update: { status: FriendshipStatus.ACCEPTED, ...lifetime },
      }),
    ]);
    return { relation: 'friend', changed: true };
  }

  /**
   * Supprime le lien avec `otherId`, quel qu'il soit : retire un ami,
   * refuse une demande reçue ou annule une demande envoyée.
   */
  async removeFriend(
    userId: string,
    otherId: string,
  ): Promise<FriendshipChange> {
    // Plus amis : un blocage entre eux n'a plus d'objet, il part avec l'amitié.
    const [{ count }] = await this.prisma.$transaction([
      this.prisma.friendship.deleteMany({ where: pairOf(userId, otherId) }),
      this.prisma.userBlock.deleteMany({
        where: blocksBetween(userId, otherId),
      }),
    ]);
    return { relation: 'none', changed: count > 0 };
  }

  /**
   * `userId` bloque son ami `otherId` : ils restent amis, mais plus rien ne
   * passe entre eux, dans un sens comme dans l'autre. `false` : il l'était déjà.
   */
  async block(userId: string, otherId: string): Promise<boolean> {
    const friendship = await this.prisma.friendship.findUnique({
      where: { userAId_userBId: pairOf(userId, otherId) },
      select: { status: true },
    });
    if (friendship?.status !== FriendshipStatus.ACCEPTED) {
      throw new BadRequestException('Vous ne pouvez bloquer que vos amis');
    }
    const { count } = await this.prisma.userBlock.createMany({
      data: [{ blockerId: userId, blockedId: otherId }],
      skipDuplicates: true,
    });
    return count > 0;
  }

  /**
   * `userId` débloque `otherId` : leur amitié reprend comme avant.
   * `false` : il ne l'avait pas bloqué.
   */
  async unblock(userId: string, otherId: string): Promise<boolean> {
    const { count } = await this.prisma.userBlock.deleteMany({
      where: { blockerId: userId, blockedId: otherId },
    });
    return count > 0;
  }

  /** `true` si tous les `otherIds` sont amis avec `userId`. */
  async areAllFriends(userId: string, otherIds: string[]): Promise<boolean> {
    const count = await this.prisma.friendship.count({
      where: {
        status: FriendshipStatus.ACCEPTED,
        AND: [
          {
            OR: [
              { userAId: userId, userBId: { in: otherIds } },
              { userBId: userId, userAId: { in: otherIds } },
            ],
          },
          notExpired(new Date()),
        ],
      },
    });
    return count === otherIds.length;
  }
}

/** Les blocages entre deux personnes, dans un sens comme dans l'autre. */
function blocksBetween(userId: string, otherId: string) {
  return {
    OR: [
      { blockerId: userId, blockedId: otherId },
      { blockerId: otherId, blockedId: userId },
    ],
  };
}

function isUniqueViolation(error: unknown) {
  return (
    error instanceof PrismaClientKnownRequestError && error.code === 'P2002'
  );
}
