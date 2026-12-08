import {
  BadRequestException,
  GoneException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectPrisma } from '../database/database.module';
import type { Prisma, PrismaClient } from '../generated/prisma/client';
import { GroupPhotosService } from './group-photos.service';
import { voiceDescriptionOf } from './group-voices.service';
import { canInvite, roleOf } from './group-rights';
import {
  assertNoBlockBetween,
  assertUnlocked,
  BY_SENIORITY,
  CANNOT_JOIN,
  clearPendingEntry,
  memberIdsOf,
  requireRole,
} from './groups.service';
import { GROUP_MAX_MEMBERS, PUBLIC_USER_SELECT } from './social.constants';
import type { GroupInvitation } from './social.types';

const INVITATION_GONE = "Cette invitation n'est plus valable";

const INVITATION_INCLUDE = {
  inviter: { select: PUBLIC_USER_SELECT },
  group: {
    select: {
      id: true,
      name: true,
      photo: true,
      description: true,
      voiceDescription: true,
      voiceDescriptionMs: true,
      voiceDescriptionWaveform: true,
      ownerId: true,
      lockedAt: true,
      members: {
        select: {
          userId: true,
          role: true,
          user: { select: PUBLIC_USER_SELECT },
        },
        orderBy: BY_SENIORITY,
      },
    },
  },
} satisfies Prisma.GroupInvitationInclude;

type StoredInvitation = Prisma.GroupInvitationGetPayload<{
  include: typeof INVITATION_INCLUDE;
}>;

/** Réponse à une invitation acceptée : le groupe rejoint, et qui prévenir. */
export interface AcceptedInvitation {
  group: { id: string; name: string };
  inviterId: string;
  /** `false` s'il en faisait déjà partie (entré entre-temps par un lien). */
  joined: boolean;
  /** Membres après l'arrivée de l'invité (lui compris). */
  memberIds: string[];
}

/**
 * Invitations à rejoindre un groupe, vues par l'invité : il les consulte,
 * puis les accepte (il devient membre) ou les refuse (rien ne change). Son
 * auteur, ou tout autre responsable du groupe, peut aussi l'annuler.
 *
 * Une invitation dont l'auteur ne peut plus ajouter de membres (parti,
 * destitué) n'est plus proposée, ni acceptée.
 */
@Injectable()
export class GroupInvitationsService {
  constructor(@InjectPrisma() private readonly prisma: PrismaClient) {}

  /** Invitations reçues par `userId`, de la plus récente à la plus ancienne. */
  async listFor(userId: string): Promise<GroupInvitation[]> {
    const invitations = await this.prisma.groupInvitation.findMany({
      where: { inviteeId: userId },
      include: INVITATION_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
    return invitations.filter(isStillValid).map(toInvitation);
  }

  /**
   * `userId` accepte l'invitation : il rejoint le groupe. Une invitation
   * devenue caduque est effacée, et l'erreur l'explique.
   */
  async accept(
    userId: string,
    invitationId: string,
  ): Promise<AcceptedInvitation> {
    const outcome = await this.prisma.$transaction(async (tx) => {
      const invitation = await tx.groupInvitation.findFirst({
        where: { id: invitationId, inviteeId: userId },
        include: INVITATION_INCLUDE,
      });
      if (!invitation) throw new NotFoundException(INVITATION_GONE);
      // Verrouillé : l'invitation attend le déverrouillage, elle n'est pas perdue.
      assertUnlocked(invitation.group);
      await tx.groupInvitation.delete({ where: { id: invitation.id } });
      if (!isStillValid(invitation)) return null;

      const { group } = invitation;
      const result = {
        group: { id: group.id, name: group.name },
        inviterId: invitation.inviterId,
      };
      const memberIds = group.members.map((member) => member.userId);
      if (memberIds.includes(userId)) {
        return { ...result, joined: false, memberIds };
      }
      if (memberIds.length >= GROUP_MAX_MEMBERS) {
        throw new BadRequestException(
          `Ce groupe est complet (${GROUP_MAX_MEMBERS} membres au plus)`,
        );
      }
      // Un blocage survenu depuis l'invitation : l'invitation attend, sans effet.
      await assertNoBlockBetween(tx, [userId], memberIds, CANNOT_JOIN);
      await tx.groupMember.create({ data: { groupId: group.id, userId } });
      // Sa demande pour rejoindre, s'il en avait fait une, n'a plus d'objet.
      await clearPendingEntry(tx, group.id, userId);
      return { ...result, joined: true, memberIds: [...memberIds, userId] };
    });
    if (!outcome) throw new GoneException(INVITATION_GONE);
    return outcome;
  }

  /** `userId` refuse l'invitation. Renvoie le groupe concerné. */
  async decline(userId: string, invitationId: string): Promise<string> {
    const invitation = await this.prisma.groupInvitation.findFirst({
      where: { id: invitationId, inviteeId: userId },
      select: { id: true, groupId: true },
    });
    if (!invitation) throw new NotFoundException(INVITATION_GONE);
    await this.prisma.groupInvitation.deleteMany({
      where: { id: invitation.id },
    });
    return invitation.groupId;
  }

  /**
   * Annule l'invitation de `inviteeId` (propriétaire ou administrateur du
   * groupe). Renvoie les membres du groupe, à prévenir.
   */
  async cancel(
    userId: string,
    groupId: string,
    inviteeId: string,
  ): Promise<string[]> {
    return this.prisma.$transaction(async (tx) => {
      await requireRole(tx, userId, groupId, 'manager');
      const { count } = await tx.groupInvitation.deleteMany({
        where: { groupId, inviteeId },
      });
      if (count === 0) throw new NotFoundException(INVITATION_GONE);
      return memberIdsOf(tx, groupId);
    });
  }

  /** Membres d'un groupe (vide s'il n'existe plus). */
  memberIds(groupId: string): Promise<string[]> {
    return memberIdsOf(this.prisma, groupId);
  }
}

function isStillValid({ group, inviterId }: StoredInvitation): boolean {
  return canInvite(group.ownerId, group.members, inviterId);
}

function toInvitation(invitation: StoredInvitation): GroupInvitation {
  const { group } = invitation;
  return {
    id: invitation.id,
    group: {
      id: group.id,
      name: group.name,
      photoUrl: GroupPhotosService.url(group.photo),
      description: group.description,
      voiceDescription: voiceDescriptionOf(group),
      members: group.members.map((member) => ({
        ...member.user,
        role: roleOf(group.ownerId, member),
      })),
    },
    invitedBy: invitation.inviter,
    createdAt: invitation.createdAt.toISOString(),
  };
}
