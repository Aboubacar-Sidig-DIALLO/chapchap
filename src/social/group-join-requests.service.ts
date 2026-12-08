import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectPrisma } from '../database/database.module';
import type { PrismaClient } from '../generated/prisma/client';
import { GroupPhotosService } from './group-photos.service';
import { canInvite, roleOf } from './group-rights';
import {
  assertNoBlockBetween,
  assertUnlocked,
  CANNOT_ADD,
  CANNOT_JOIN,
  clearPendingEntry,
  type Db,
  memberIdsOf,
  requireRole,
} from './groups.service';
import { GROUP_MAX_MEMBERS, SEARCH_MAX_RESULTS } from './social.constants';
import type { GroupSearchResult, JoinStatus } from './social.types';
import { escapeLike } from './social.utils';

/** Un groupe privé n'existe pas pour qui n'en est pas membre : même réponse qu'introuvable. */
const NOT_FOUND = 'Groupe introuvable';
const REQUEST_GONE = 'Cette demande n’est plus en attente';
const GROUP_FULL = `Ce groupe est complet (${GROUP_MAX_MEMBERS} membres au plus)`;

/** Ce que l'on retient d'un groupe pour prévenir qui de droit. */
export interface JoinGroupRef {
  id: string;
  name: string;
}

/** Une demande envoyée : on vient d'entrer (invitation en attente), ou l'on attend. */
export interface JoinOutcome {
  group: JoinGroupRef;
  status: Extract<JoinStatus, 'member' | 'requested'>;
  /** `requested` : le propriétaire et les administrateurs, à prévenir. */
  managerIds: string[];
  /** `member` : tous les membres, lui compris. */
  memberIds: string[];
  /** La demande était déjà envoyée : rien de nouveau à annoncer. */
  changed: boolean;
}

/** Une demande traitée par un responsable : le groupe, et ses membres à prévenir. */
export interface HandledRequest {
  group: JoinGroupRef;
  memberIds: string[];
}

/**
 * Groupes publics (par défaut) : chacun peut les trouver par leur nom et
 * demander à les rejoindre ; le propriétaire et les administrateurs
 * acceptent ou refusent. Un groupe que son propriétaire a rendu privé reste
 * introuvable : on n'y entre que sur invitation.
 *
 * Une demande ne fait entrer personne d'office : seule son acceptation par
 * un responsable du groupe le fait. Exception : qui était déjà invité entre
 * aussitôt, l'accord du groupe lui étant acquis.
 */
@Injectable()
export class GroupJoinRequestsService {
  constructor(@InjectPrisma() private readonly prisma: PrismaClient) {}

  /** Groupes publics dont le nom contient `query`, et où en est `userId` avec chacun. */
  async search(userId: string, query: string): Promise<GroupSearchResult[]> {
    const groups = await this.prisma.group.findMany({
      where: {
        // Verrouillé : introuvable, comme un groupe privé.
        isPublic: true,
        lockedAt: null,
        name: { contains: escapeLike(query), mode: 'insensitive' },
      },
      select: {
        id: true,
        name: true,
        photo: true,
        _count: { select: { members: true } },
        members: { where: { userId }, select: { userId: true } },
        joinRequests: { where: { userId }, select: { userId: true } },
        invitations: { where: { inviteeId: userId }, select: { id: true } },
      },
      orderBy: { name: 'asc' },
      take: SEARCH_MAX_RESULTS,
    });

    return groups.map((group) => ({
      id: group.id,
      name: group.name,
      photoUrl: GroupPhotosService.url(group.photo),
      memberCount: group._count.members,
      status:
        group.members.length > 0
          ? 'member'
          : group.joinRequests.length > 0
            ? 'requested'
            : group.invitations.length > 0
              ? 'invited'
              : 'none',
    }));
  }

  /**
   * `userId` demande à rejoindre un groupe public. Déjà invité (par qui peut
   * toujours ajouter des membres) : il entre aussitôt. Sinon, sa demande
   * attend la réponse du propriétaire ou d'un administrateur.
   */
  async request(userId: string, groupId: string): Promise<JoinOutcome> {
    return this.prisma.$transaction(async (tx) => {
      const group = await tx.group.findUnique({
        where: { id: groupId },
        select: {
          id: true,
          name: true,
          isPublic: true,
          lockedAt: true,
          ownerId: true,
          members: { select: { userId: true, role: true } },
          invitations: {
            where: { inviteeId: userId },
            select: { inviterId: true },
          },
        },
      });
      if (!group?.isPublic || group.lockedAt) {
        throw new NotFoundException(NOT_FOUND);
      }
      const ref = { id: group.id, name: group.name };
      const memberIds = group.members.map((member) => member.userId);
      if (memberIds.includes(userId)) {
        throw new BadRequestException('Vous faites déjà partie de ce groupe');
      }
      if (memberIds.length >= GROUP_MAX_MEMBERS) {
        throw new BadRequestException(GROUP_FULL);
      }
      // Ni demande ni entrée auprès de quelqu'un qui l'a bloqué, ou qu'il a bloqué.
      await assertNoBlockBetween(tx, [userId], memberIds, CANNOT_JOIN);

      const isInvited = group.invitations.some((invitation) =>
        canInvite(group.ownerId, group.members, invitation.inviterId),
      );
      if (isInvited) {
        await join(tx, groupId, userId);
        return {
          group: ref,
          status: 'member',
          managerIds: [],
          memberIds: [...memberIds, userId],
          changed: true,
        };
      }

      const { count } = await tx.groupJoinRequest.createMany({
        data: [{ groupId, userId }],
        skipDuplicates: true,
      });
      return {
        group: ref,
        status: 'requested',
        managerIds: group.members
          .filter((member) => roleOf(group.ownerId, member) !== 'member')
          .map((member) => member.userId),
        memberIds,
        changed: count > 0,
      };
    });
  }

  /** `userId` retire sa demande. Renvoie les responsables du groupe, à prévenir. */
  async cancel(userId: string, groupId: string): Promise<string[]> {
    const { count } = await this.prisma.groupJoinRequest.deleteMany({
      where: { groupId, userId },
    });
    if (count === 0) throw new NotFoundException(REQUEST_GONE);
    return memberIdsOf(this.prisma, groupId);
  }

  /**
   * Le propriétaire ou un administrateur (`managerId`) accepte la demande de
   * `userId` : il devient membre du groupe.
   */
  async accept(
    managerId: string,
    groupId: string,
    userId: string,
  ): Promise<HandledRequest> {
    return this.prisma.$transaction(async (tx) => {
      const group = await requireRole(tx, managerId, groupId, 'manager');
      // Verrouillé : la demande attend le déverrouillage.
      assertUnlocked(group);
      const { name } = group;
      const request = await tx.groupJoinRequest.findUnique({
        where: { groupId_userId: { groupId, userId } },
        select: { userId: true },
      });
      if (!request) throw new NotFoundException(REQUEST_GONE);
      const memberIds = await memberIdsOf(tx, groupId);
      if (memberIds.length >= GROUP_MAX_MEMBERS) {
        throw new BadRequestException(GROUP_FULL);
      }
      // Un blocage survenu depuis la demande : elle attend, sans effet.
      await assertNoBlockBetween(tx, [userId], memberIds, CANNOT_ADD);
      await join(tx, groupId, userId);
      return {
        group: { id: groupId, name },
        memberIds: [...memberIds, userId],
      };
    });
  }

  /** Le propriétaire ou un administrateur refuse la demande de `userId`. */
  async decline(
    managerId: string,
    groupId: string,
    userId: string,
  ): Promise<HandledRequest> {
    return this.prisma.$transaction(async (tx) => {
      const { name } = await requireRole(tx, managerId, groupId, 'manager');
      const { count } = await tx.groupJoinRequest.deleteMany({
        where: { groupId, userId },
      });
      if (count === 0) throw new NotFoundException(REQUEST_GONE);
      return {
        group: { id: groupId, name },
        memberIds: await memberIdsOf(tx, groupId),
      };
    });
  }
}

/** `userId` entre dans le groupe : ses demande et invitation n'ont plus d'objet. */
async function join(db: Db, groupId: string, userId: string) {
  await db.groupMember.create({ data: { groupId, userId } });
  await clearPendingEntry(db, groupId, userId);
}
