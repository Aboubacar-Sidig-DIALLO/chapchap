import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectPrisma } from '../database/database.module';
import type {
  Prisma,
  PrismaClient,
  GroupRole as StoredRole,
} from '../generated/prisma/client';
import {
  ConversationAccessService,
  groupKey,
} from './conversation-access.service';
import { lifetimeError } from './group-lifetime';
import { type MuteDuration, muteFor, toGroupMute } from './group-mute';
import { scheduledCallError } from './scheduled-call';
import { GroupPhotosService } from './group-photos.service';
import {
  callVoiceColumns,
  callVoiceOf,
  GroupVoicesService,
  voiceColumns,
  voiceDescriptionOf,
} from './group-voices.service';
import {
  ALL_ALLOWED,
  canInvite,
  GROUP_LOCKED,
  confirmsGroupName,
  groupPermissions,
  memberPermissions,
  restrictionError,
  roleOf,
  toStoredGroupPermissions,
  toStoredMemberPermissions,
} from './group-rights';
import { OngoingCallsService } from './ongoing-calls.service';
import { GROUP_MAX_MEMBERS, PUBLIC_USER_SELECT } from './social.constants';
import type {
  GroupPermissions,
  GroupSummary,
  GroupVisibility,
  PublicUser,
} from './social.types';

export type Db = PrismaClient | Prisma.TransactionClient;

/** Ordre d'ancienneté des membres : le premier arrivé d'abord. */
export const BY_SENIORITY = [
  { joinedAt: 'asc' },
  { userId: 'asc' },
] satisfies Prisma.GroupMemberOrderByWithRelationInput[];

const GROUP_INCLUDE = {
  members: {
    select: {
      userId: true,
      role: true,
      canWrite: true,
      canSendVoice: true,
      canCall: true,
      // Seules celles du lecteur sont montrées (voir `toSummary`).
      muted: true,
      mutedUntil: true,
      pinnedAt: true,
      user: { select: PUBLIC_USER_SELECT },
    },
    orderBy: BY_SENIORITY,
  },
  invitations: {
    select: {
      inviterId: true,
      createdAt: true,
      invitee: { select: PUBLIC_USER_SELECT },
      inviter: { select: PUBLIC_USER_SELECT },
    },
    orderBy: { createdAt: 'asc' },
  },
  joinRequests: {
    select: { createdAt: true, user: { select: PUBLIC_USER_SELECT } },
    orderBy: { createdAt: 'asc' },
  },
  callScheduledBy: { select: PUBLIC_USER_SELECT },
} satisfies Prisma.GroupInclude;

type GroupWithMembers = Prisma.GroupGetPayload<{
  include: typeof GROUP_INCLUDE;
}>;

/** Un groupe, ceux qu'on vient d'y inviter et ceux qui y sont entrés d'emblée, à prévenir. */
/** Ce qu'il faut pour créer un groupe (déjà validé). */
export interface NewGroup {
  name: string;
  memberIds: string[];
  expiresAt: Date | null;
  description: string | null;
  /** Présentation vocale : un vocal déjà envoyé (`POST /attachments`). */
  voiceAttachmentId: string | null;
}

/** Les fichiers d'un groupe, à effacer du disque quand il disparaît. */
const GROUP_FILES = {
  photo: true,
  voiceDescription: true,
  callVoice: true,
} as const;

type GroupFiles = {
  photo: string | null;
  voiceDescription: string | null;
  callVoice: string | null;
};

/** Plus d'appel prévu : ni heure, ni auteur, ni sujet, ni détails (écrits ou vocaux). */
const NO_SCHEDULED_CALL = {
  callScheduledAt: null,
  callScheduledBy: { disconnect: true },
  callTitle: null,
  callDescription: null,
  ...callVoiceColumns(null),
} as const;

export interface GroupInvited {
  group: GroupSummary;
  invitedIds: string[];
  /** Ils avaient demandé à le rejoindre : les deux côtés ont dit oui, ils sont membres. */
  joinedIds: string[];
}

/** Visibilité changée, et ceux dont la demande a été effacée (le groupe est devenu privé). */
export interface VisibilityChange {
  group: GroupSummary;
  droppedRequesterIds: string[];
}

/** Le groupe vient d'être verrouillé ou déverrouillé (`changed: false` : il l'était déjà). */
export interface LockChange {
  group: GroupSummary;
  changed: boolean;
}

/** Un groupe qui vient d'être supprimé, et ceux qui en étaient membres. */
export interface DeletedGroup {
  group: { id: string; name: string };
  memberIds: string[];
}

/** Un appel prévu dont l'heure est venue : le groupe, qui fait sonner, et son sujet. */
export interface DueGroupCall {
  groupId: string;
  by: PublicUser;
  title: string | null;
}

/**
 * Un appel à prévoir : son heure, et de quoi lui donner du contexte — des
 * détails écrits, ou de vive voix (un vocal déjà envoyé). `keepVoice` : en
 * le modifiant, garder ses détails vocaux actuels.
 */
export interface ScheduledCallInput {
  at: Date;
  title: string | null;
  description: string | null;
  voiceAttachmentId: string | null;
  keepVoice: boolean;
}

/** Changement de rôle ou de restrictions d'un membre. */
export interface MemberUpdate {
  role?: 'admin' | 'member';
  permissions?: GroupPermissions;
}

const NOT_FOUND = 'Groupe introuvable';
const NOT_A_MEMBER = 'Cette personne ne fait plus partie du groupe';

/** Qui peut faire quoi : le propriétaire seul, ou aussi ses administrateurs. */
const REQUIRED_ROLE = {
  owner: {
    roles: ['owner'],
    error: 'Seul le propriétaire du groupe peut faire cela',
  },
  manager: {
    roles: ['owner', 'admin'],
    error:
      'Seuls le propriétaire et les administrateurs du groupe peuvent faire cela',
  },
} as const;

/**
 * Groupes d'amis. Chaque groupe a un propriétaire, toujours membre, qui le
 * renomme, change sa photo, gère ses membres, leurs rôles et leurs
 * autorisations. Ses administrateurs l'aident : ils invitent des membres et
 * suppriment des messages. Pour partir, le propriétaire désigne son
 * successeur ; le dernier à partir supprime le groupe. Le propriétaire peut
 * aussi le supprimer pour tous, en en recopiant le nom.
 *
 * Nul n'entre dans un groupe sans l'avoir choisi : il y est invité, ami ou
 * non (voir `GroupInvitationsService`), il suit un lien d'invitation, ou sa
 * demande pour rejoindre un groupe public est acceptée.
 */
@Injectable()
export class GroupsService {
  private readonly logger = new Logger(GroupsService.name);

  constructor(
    @InjectPrisma() private readonly prisma: PrismaClient,
    private readonly ongoingCalls: OngoingCallsService,
    private readonly groupPhotos: GroupPhotosService,
    private readonly groupVoices: GroupVoicesService,
    private readonly conversationAccess: ConversationAccessService,
  ) {}

  /** Groupes dont l'utilisateur fait partie, du plus récent au plus ancien. */
  async list(userId: string): Promise<GroupSummary[]> {
    const groups = await this.prisma.group.findMany({
      where: { members: { some: { userId } } },
      include: GROUP_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
    return groups.map((group) => this.toSummary(group, userId));
  }

  /** Un groupe dont l'utilisateur fait partie. */
  async get(userId: string, groupId: string): Promise<GroupSummary> {
    const group = await this.prisma.group.findFirst({
      where: { id: groupId, members: { some: { userId } } },
      include: GROUP_INCLUDE,
    });
    if (!group) throw new NotFoundException(NOT_FOUND);
    return this.toSummary(group, userId);
  }

  /** Les autres membres des groupes de `userId`, chacun une fois. */
  async coMemberIds(userId: string): Promise<string[]> {
    const members = await this.prisma.groupMember.findMany({
      where: {
        group: { members: { some: { userId } } },
        userId: { not: userId },
      },
      select: { userId: true },
      distinct: ['userId'],
    });
    return members.map((member) => member.userId);
  }

  /**
   * Après la suppression d'un compte : supprime ses groupes restés sans
   * membre, donne un nouveau propriétaire à ceux qu'il possédait (il n'a pas
   * pu le choisir), et renvoie les membres restants, chacun une fois.
   */
  async pruneAndListMembers(groupIds: string[]): Promise<string[]> {
    if (groupIds.length === 0) return [];

    const empty = await this.prisma.group.findMany({
      where: { id: { in: groupIds }, members: { none: {} } },
      select: { id: true, ...GROUP_FILES },
    });
    await this.prisma.group.deleteMany({
      where: { id: { in: empty.map((group) => group.id) } },
    });
    await Promise.all(empty.map((group) => this.removeFiles(group)));

    const ownerless = await this.prisma.group.findMany({
      where: { id: { in: groupIds }, ownerId: null },
      select: { id: true },
    });
    for (const group of ownerless)
      await appointSuccessor(this.prisma, group.id);

    const members = await this.prisma.groupMember.findMany({
      where: { groupId: { in: groupIds } },
      select: { userId: true },
      distinct: ['userId'],
    });
    return members.map((member) => member.userId);
  }

  /** Membres actuels d'un groupe (vide s'il n'existe plus). */
  async memberIds(groupId: string): Promise<string[]> {
    return memberIdsOf(this.prisma, groupId);
  }

  /**
   * Met le groupe en sourdine pour `userId` (ou la lève, `duration: null`).
   * Un choix personnel : il ne demande aucun droit, et même un groupe
   * verrouillé peut se taire. Renvoie le groupe tel qu'il le voit.
   */
  async setMute(
    userId: string,
    groupId: string,
    duration: MuteDuration | null,
  ): Promise<GroupSummary> {
    const { count } = await this.prisma.groupMember.updateMany({
      where: { groupId, userId },
      data: muteFor(duration),
    });
    if (count === 0) throw new NotFoundException(NOT_FOUND);
    return this.get(userId, groupId);
  }

  /**
   * Parmi `userIds`, ceux qui ont mis le groupe en sourdine en ce moment. En
   * cas de panne, personne : mieux vaut une notification de trop qu'un
   * message qu'on ne voit pas arriver.
   */
  async mutedMemberIds(
    groupId: string,
    userIds: string[],
    now = new Date(),
  ): Promise<string[]> {
    if (userIds.length === 0) return [];
    try {
      const members = await this.prisma.groupMember.findMany({
        where: {
          groupId,
          userId: { in: userIds },
          muted: true,
          OR: [{ mutedUntil: null }, { mutedUntil: { gt: now } }],
        },
        select: { userId: true },
      });
      return members.map((member) => member.userId);
    } catch (error) {
      this.logger.warn(`Sourdines illisibles : ${String(error)}`);
      return [];
    }
  }

  /**
   * Crée un groupe dont le créateur est le propriétaire, et seul membre : les
   * personnes choisies (amies ou non) y sont invitées et n'entrent qu'en
   * acceptant. Sans invitation, le groupe naît avec son seul créateur. Avec
   * `expiresAt`, il est éphémère : il se dissoudra tout seul à cette date.
   * Il peut se présenter : quelques mots (`description`), et/ou un vocal déjà
   * envoyé (`voiceAttachmentId`), gardé pour de bon.
   */
  async create(userId: string, input: NewGroup): Promise<GroupInvited> {
    const { name, memberIds, expiresAt, description, voiceAttachmentId } =
      input;
    if (expiresAt) assertLifetime(expiresAt);
    // Amis ou non ; liste vide : le groupe naît avec son seul créateur.
    const inviteeIds = await this.validInviteeIds(userId, memberIds, {
      allowEmpty: true,
    });
    await assertNoBlockBetween(
      this.prisma,
      inviteeIds,
      [userId],
      CANNOT_INVITE,
    );
    // Vérifiée et copiée avant la création : un vocal refusé n'en laisse aucune trace.
    const voice = voiceAttachmentId
      ? await this.groupVoices.adopt(voiceAttachmentId, userId)
      : null;

    let group: GroupWithMembers;
    try {
      group = await this.prisma.group.create({
        data: {
          name,
          expiresAt,
          description,
          ...voiceColumns(voice),
          ownerId: userId,
          members: { create: { userId } },
          invitations: {
            create: inviteeIds.map((inviteeId) => ({
              inviteeId,
              inviterId: userId,
            })),
          },
        },
        include: GROUP_INCLUDE,
      });
    } catch (error) {
      await this.groupVoices.remove(voice?.file ?? null);
      throw error;
    }
    if (voiceAttachmentId) {
      await this.groupVoices.discardUpload(voiceAttachmentId, userId);
    }
    return {
      group: this.toSummary(group, userId),
      invitedIds: inviteeIds,
      joinedIds: [],
    };
  }

  /** Renomme le groupe (propriétaire). */
  async rename(
    userId: string,
    groupId: string,
    name: string,
  ): Promise<GroupSummary> {
    await this.require(this.prisma, userId, groupId, 'owner');
    return this.update(userId, groupId, { name });
  }

  /**
   * Remplace la présentation du groupe (propriétaire) : quelques mots, ou un
   * vocal déjà envoyé — l'un ou l'autre ; aucun des deux la supprime.
   * L'ancien vocal est effacé du disque.
   */
  async setDescription(
    userId: string,
    groupId: string,
    {
      description,
      voiceAttachmentId,
    }: { description: string | null; voiceAttachmentId: string | null },
  ): Promise<GroupSummary> {
    // Vérifié avant d'écrire quoi que ce soit sur le disque.
    const { voiceDescription: previous } = await this.require(
      this.prisma,
      userId,
      groupId,
      'owner',
    );
    const voice = voiceAttachmentId
      ? await this.groupVoices.adopt(voiceAttachmentId, userId)
      : null;

    let group: GroupSummary;
    try {
      group = await this.update(userId, groupId, {
        description,
        ...voiceColumns(voice),
      });
    } catch (error) {
      await this.groupVoices.remove(voice?.file ?? null);
      throw error;
    }
    await this.groupVoices.remove(previous);
    if (voiceAttachmentId) {
      await this.groupVoices.discardUpload(voiceAttachmentId, userId);
    }
    return group;
  }

  /**
   * Ce que tous les simples membres peuvent faire : écrire, envoyer des
   * vocaux, lancer un appel (propriétaire).
   */
  async setPermissions(
    userId: string,
    groupId: string,
    permissions: GroupPermissions,
  ): Promise<GroupSummary> {
    await this.require(this.prisma, userId, groupId, 'owner');
    return this.update(userId, groupId, toStoredGroupPermissions(permissions));
  }

  /**
   * Rend le groupe public (trouvable, on peut demander à le rejoindre) ou
   * privé (sur invitation seulement), propriétaire. Redevenu privé, il
   * n'accepte plus de demandes : celles en attente sont effacées.
   */
  async setVisibility(
    userId: string,
    groupId: string,
    visibility: GroupVisibility,
  ): Promise<VisibilityChange> {
    const isPublic = visibility === 'public';
    const droppedRequesterIds = await this.prisma.$transaction(async (tx) => {
      await this.require(tx, userId, groupId, 'owner');
      await tx.group.update({ where: { id: groupId }, data: { isPublic } });
      if (isPublic) return [];
      const requests = await tx.groupJoinRequest.findMany({
        where: { groupId },
        select: { userId: true },
      });
      await tx.groupJoinRequest.deleteMany({ where: { groupId } });
      return requests.map((request) => request.userId);
    });
    return { group: await this.get(userId, groupId), droppedRequesterIds };
  }

  /**
   * Verrouille le groupe (propriétaire) : introuvable, fermé aux arrivées, et
   * plus rien ne s'y dit, pour personne, jusqu'à ce qu'il le déverrouille ;
   * il retrouve alors sa visibilité et ses réglages d'avant.
   */
  async setLocked(
    userId: string,
    groupId: string,
    locked: boolean,
  ): Promise<LockChange> {
    const group = await this.require(this.prisma, userId, groupId, 'owner');
    const changed = (group.lockedAt !== null) !== locked;
    if (changed) {
      await this.prisma.group.update({
        where: { id: groupId },
        data: { lockedAt: locked ? new Date() : null },
      });
    }
    return { group: await this.get(userId, groupId), changed };
  }

  /**
   * Change la date de dissolution du groupe (propriétaire) : prolonger la
   * soirée, l'écourter, rendre éphémère un groupe qui dure, ou le garder
   * (`null`).
   */
  async setLifetime(
    userId: string,
    groupId: string,
    expiresAt: Date | null,
  ): Promise<GroupSummary> {
    if (expiresAt) assertLifetime(expiresAt);
    await this.require(this.prisma, userId, groupId, 'owner');
    return this.update(userId, groupId, { expiresAt });
  }

  /**
   * Prévoit un appel du groupe à `at` (« Appel à 20:00 »), avec son sujet et
   * ses détails — écrits ou de vive voix — s'il y en a : il sonnera chez tous
   * les membres à l'heure dite. Il faut pouvoir lancer un appel dans ce
   * groupe (droits relus en base). Un appel déjà prévu est remplacé, et son
   * ancien vocal effacé du disque (sauf `keepVoice`).
   */
  async scheduleCall(
    userId: string,
    groupId: string,
    {
      at,
      title,
      description,
      voiceAttachmentId,
      keepVoice,
    }: ScheduledCallInput,
  ): Promise<GroupSummary> {
    const timeError = scheduledCallError(at);
    if (timeError) throw new BadRequestException(timeError);

    const conversation = await this.conversationAccess.group(groupId);
    const rights =
      conversation &&
      (await this.conversationAccess.rights(userId, conversation));
    if (!rights) throw new NotFoundException(NOT_FOUND);
    const restricted = restrictionError(rights, ['call']);
    if (restricted) throw new ForbiddenException(restricted);

    // Vérifié avant d'écrire quoi que ce soit sur le disque.
    const { callVoice: previous } = await this.prisma.group.findUniqueOrThrow({
      where: { id: groupId },
      select: { callVoice: true },
    });
    const voice = voiceAttachmentId
      ? await this.groupVoices.adopt(voiceAttachmentId, userId)
      : null;
    const keepsPrevious = keepVoice && previous !== null;

    let group: GroupSummary;
    try {
      group = await this.update(userId, groupId, {
        callScheduledAt: at,
        callScheduledBy: { connect: { id: userId } },
        callTitle: title,
        callDescription: description,
        ...(keepsPrevious ? {} : callVoiceColumns(voice)),
      });
    } catch (error) {
      await this.groupVoices.remove(voice?.file ?? null);
      throw error;
    }
    if (!keepsPrevious) await this.groupVoices.remove(previous);
    if (voiceAttachmentId) {
      await this.groupVoices.discardUpload(voiceAttachmentId, userId);
    }
    return group;
  }

  /**
   * Annule l'appel prévu : son auteur, le propriétaire ou un administrateur.
   * Renvoie le groupe, sans appel prévu.
   */
  async cancelScheduledCall(
    userId: string,
    groupId: string,
  ): Promise<GroupSummary> {
    const member = await this.prisma.groupMember.findUnique({
      where: { groupId_userId: { groupId, userId } },
      select: {
        userId: true,
        role: true,
        group: {
          select: {
            ownerId: true,
            callScheduledAt: true,
            callScheduledById: true,
            callVoice: true,
          },
        },
      },
    });
    if (!member) throw new NotFoundException(NOT_FOUND);
    const { group } = member;
    if (!group.callScheduledAt) {
      throw new BadRequestException('Aucun appel n’est prévu dans ce groupe');
    }
    const isManager = roleOf(group.ownerId, member) !== 'member';
    if (group.callScheduledById !== userId && !isManager) {
      throw new ForbiddenException(
        'Seuls son auteur, le propriétaire et les administrateurs peuvent annuler cet appel',
      );
    }
    const updated = await this.update(userId, groupId, NO_SCHEDULED_CALL);
    await this.groupVoices.remove(group.callVoice);
    return updated;
  }

  /**
   * Les appels prévus arrivés à leur heure : chacun est retiré du groupe (il
   * ne sonnera qu'une fois, même si deux passages se croisent), et renvoyé
   * avec ses membres, et qui fait sonner — son auteur, à défaut le propriétaire.
   */
  async takeDueCalls(now = new Date()): Promise<DueGroupCall[]> {
    const due = await this.prisma.group.findMany({
      where: { callScheduledAt: { lte: now } },
      select: {
        id: true,
        callTitle: true,
        callVoice: true,
        callScheduledBy: { select: PUBLIC_USER_SELECT },
        owner: { select: PUBLIC_USER_SELECT },
      },
    });

    const taken: DueGroupCall[] = [];
    for (const group of due) {
      // Seul le passage qui le retire le fait sonner (et efface son vocal).
      const { count } = await this.prisma.group.updateMany({
        where: { id: group.id, callScheduledAt: { lte: now } },
        data: {
          callScheduledAt: null,
          callScheduledById: null,
          callTitle: null,
          callDescription: null,
          ...callVoiceColumns(null),
        },
      });
      if (count > 0) await this.groupVoices.remove(group.callVoice);
      const by = group.callScheduledBy ?? group.owner;
      if (count === 0 || !by) continue;
      taken.push({ groupId: group.id, by, title: group.callTitle });
    }
    return taken;
  }

  /**
   * Dissout les groupes éphémères arrivés à échéance, comme une suppression :
   * membres, invitations et photo disparaissent avec eux. Chaque groupe est
   * relu dans sa transaction : prolongé entre-temps, il est épargné.
   * Renvoie les groupes dissous et leurs membres d'alors, à prévenir.
   */
  async dissolveExpired(now = new Date()): Promise<DeletedGroup[]> {
    const due = await this.prisma.group.findMany({
      where: { expiresAt: { lte: now } },
      select: { id: true },
    });

    const dissolved: DeletedGroup[] = [];
    for (const { id } of due) {
      const result = await this.prisma.$transaction(async (tx) => {
        const group = await tx.group.findFirst({
          where: { id, expiresAt: { lte: now } },
          select: { name: true, ...GROUP_FILES },
        });
        if (!group) return null;
        const memberIds = await memberIdsOf(tx, id);
        // Membres et invitations suivent (suppression en cascade).
        await tx.group.delete({ where: { id } });
        return {
          group: { id, name: group.name },
          memberIds,
          files: group,
        };
      });
      if (!result) continue;

      await this.removeFiles(result.files);
      dissolved.push({ group: result.group, memberIds: result.memberIds });
    }
    return dissolved;
  }

  /**
   * Remplace la photo du groupe (`bytes`), ou la retire (`null`).
   * Propriétaire ; l'ancienne photo est supprimée du disque.
   */
  async setPhoto(
    userId: string,
    groupId: string,
    bytes: Buffer | null,
  ): Promise<GroupSummary> {
    // Vérifié avant d'écrire quoi que ce soit sur le disque.
    const { photo: previous } = await this.require(
      this.prisma,
      userId,
      groupId,
      'owner',
    );
    const photo = bytes ? await this.groupPhotos.save(bytes) : null;

    try {
      const group = await this.update(userId, groupId, { photo });
      await this.groupPhotos.remove(previous);
      return group;
    } catch (error) {
      await this.groupPhotos.remove(photo);
      throw error;
    }
  }

  /**
   * Invite des personnes au groupe (propriétaire ou administrateur), amies
   * ou non : elles n'y entrent qu'en acceptant. Qui avait déjà demandé à le
   * rejoindre y entre aussitôt, son accord étant acquis. Inviter à nouveau
   * quelqu'un qui n'a pas encore répondu renouvelle son invitation, au nom
   * du nouvel auteur.
   */
  async invite(
    userId: string,
    groupId: string,
    memberIds: string[],
  ): Promise<GroupInvited> {
    const inviteeIds = await this.validInviteeIds(userId, memberIds);

    const { invitedIds, joinedIds } = await this.prisma.$transaction(
      async (tx) => {
        assertUnlocked(await this.require(tx, userId, groupId, 'manager'));
        const currentIds = new Set(await memberIdsOf(tx, groupId));
        const newIds = inviteeIds.filter((id) => !currentIds.has(id));
        if (newIds.length === 0) {
          throw new BadRequestException(
            'Ces personnes font déjà partie du groupe',
          );
        }
        // Ni avec l'auteur de l'invitation, ni avec un membre déjà là.
        await assertNoBlockBetween(tx, newIds, [...currentIds], CANNOT_INVITE);
        // Les invitations en attente réservent leur place.
        const otherPending = await tx.groupInvitation.count({
          where: { groupId, inviteeId: { notIn: newIds } },
        });
        if (
          currentIds.size + otherPending + newIds.length >
          GROUP_MAX_MEMBERS
        ) {
          throw new BadRequestException(
            `Un groupe compte au plus ${GROUP_MAX_MEMBERS} membres, invitations en attente comprises`,
          );
        }
        const requests = await tx.groupJoinRequest.findMany({
          where: { groupId, userId: { in: newIds } },
          select: { userId: true },
        });
        const requesterIds = new Set(requests.map((request) => request.userId));
        for (const inviteeId of newIds) {
          if (requesterIds.has(inviteeId)) {
            await tx.groupMember.create({
              data: { groupId, userId: inviteeId },
            });
            await clearPendingEntry(tx, groupId, inviteeId);
            continue;
          }
          await tx.groupInvitation.upsert({
            where: { groupId_inviteeId: { groupId, inviteeId } },
            create: { groupId, inviteeId, inviterId: userId },
            update: { inviterId: userId, createdAt: new Date() },
          });
        }
        return {
          invitedIds: newIds.filter((id) => !requesterIds.has(id)),
          joinedIds: [...requesterIds],
        };
      },
    );

    return { group: await this.get(userId, groupId), invitedIds, joinedIds };
  }

  /**
   * Vérifie que `userId` peut inviter dans le groupe par un lien : les mêmes
   * que ceux qui invitent des membres (propriétaire ou administrateur), et
   * comme pour eux, pas tant que le groupe est verrouillé. L'auteur l'apprend
   * tout de suite, au lieu que ses invités trouvent un lien inutilisable.
   */
  async assertCanInvite(userId: string, groupId: string): Promise<void> {
    assertUnlocked(await this.require(this.prisma, userId, groupId, 'manager'));
  }

  /** Ce qu'on montre du groupe à qui reçoit une invitation ; `null` s'il n'existe plus. */
  async invitePreview(groupId: string) {
    const group = await this.prisma.group.findUnique({
      where: { id: groupId },
      select: {
        id: true,
        name: true,
        photo: true,
        members: { select: { userId: true } },
      },
    });
    if (!group) return null;
    return {
      id: group.id,
      name: group.name,
      photoUrl: GroupPhotosService.url(group.photo),
      memberIds: group.members.map((member) => member.userId),
    };
  }

  /**
   * `userId` rejoint le groupe grâce à l'invitation de `inviterId`, qui doit
   * toujours pouvoir y ajouter des membres (ses droits ont pu changer depuis).
   * Sans effet s'il en fait déjà partie (`joined: false`).
   */
  async joinByInvite(
    inviterId: string,
    groupId: string,
    userId: string,
  ): Promise<{ joined: boolean; memberIds: string[] }> {
    return this.prisma.$transaction(async (tx) => {
      assertUnlocked(await this.require(tx, inviterId, groupId, 'manager'));
      const memberIds = await memberIdsOf(tx, groupId);
      if (memberIds.includes(userId)) return { joined: false, memberIds };
      if (memberIds.length >= GROUP_MAX_MEMBERS) {
        throw new BadRequestException(
          `Ce groupe est complet (${GROUP_MAX_MEMBERS} membres au plus)`,
        );
      }
      await assertNoBlockBetween(tx, [userId], memberIds, CANNOT_JOIN);
      await tx.groupMember.create({ data: { groupId, userId } });
      // Entré par le lien : son invitation ou sa demande en attente n'a plus d'objet.
      await clearPendingEntry(tx, groupId, userId);
      return { joined: true, memberIds: [...memberIds, userId] };
    });
  }

  /**
   * Nomme ou destitue un administrateur, ou règle les restrictions d'un
   * membre (propriétaire). Un administrateur n'est jamais restreint : le
   * nommer lève ses restrictions personnelles.
   */
  async updateMember(
    userId: string,
    groupId: string,
    memberId: string,
    { role, permissions }: MemberUpdate,
  ): Promise<GroupSummary> {
    if (memberId === userId) {
      throw new BadRequestException(
        'Le propriétaire a toujours tous les droits sur son groupe',
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await this.require(tx, userId, groupId, 'owner');
      const member = await tx.groupMember.findUnique({
        where: { groupId_userId: { groupId, userId: memberId } },
        select: { role: true },
      });
      if (!member) throw new NotFoundException(NOT_A_MEMBER);

      const nextRole: StoredRole =
        role === undefined
          ? member.role
          : role === 'admin'
            ? 'ADMIN'
            : 'MEMBER';
      if (permissions && nextRole === 'ADMIN') {
        throw new BadRequestException(
          "Un administrateur n'est jamais restreint : retirez-lui d'abord ce rôle",
        );
      }
      await tx.groupMember.update({
        where: { groupId_userId: { groupId, userId: memberId } },
        data: {
          role: nextRole,
          ...(nextRole === 'ADMIN' && toStoredMemberPermissions(ALL_ALLOWED)),
          ...(permissions && toStoredMemberPermissions(permissions)),
        },
      });
    });
    return this.get(userId, groupId);
  }

  /**
   * Retire un membre du groupe (propriétaire, qui ne peut pas se retirer
   * lui-même : il quitte le groupe). Renvoie les membres restants.
   */
  async removeMember(
    userId: string,
    groupId: string,
    memberId: string,
  ): Promise<string[]> {
    if (memberId === userId) {
      throw new BadRequestException('Pour partir, quittez le groupe');
    }
    return this.prisma.$transaction(async (tx) => {
      await this.require(tx, userId, groupId, 'owner');
      const { count } = await tx.groupMember.deleteMany({
        where: { groupId, userId: memberId },
      });
      if (count === 0) throw new NotFoundException(NOT_A_MEMBER);
      return memberIdsOf(tx, groupId);
    });
  }

  /**
   * Quitte un groupe. Le propriétaire désigne son successeur (`successorId`),
   * obligatoire tant qu'il reste quelqu'un ; le dernier à partir supprime le
   * groupe (et ses fichiers). Renvoie les membres restants, à prévenir.
   */
  async leave(
    userId: string,
    groupId: string,
    successorId?: string,
  ): Promise<string[]> {
    const { remaining, deletedFiles } = await this.prisma.$transaction(
      async (tx) => {
        const group = await tx.group.findFirst({
          where: { id: groupId, members: { some: { userId } } },
          select: { ownerId: true, ...GROUP_FILES },
        });
        if (!group) throw new NotFoundException(NOT_FOUND);

        await tx.groupMember.delete({
          where: { groupId_userId: { groupId, userId } },
        });
        const remaining = await memberIdsOf(tx, groupId);
        if (remaining.length === 0) {
          await tx.group.delete({ where: { id: groupId } });
          return { remaining, deletedFiles: group };
        }
        if (group.ownerId === userId) {
          await transferOwnership(tx, groupId, remaining, successorId);
        }
        return { remaining, deletedFiles: null };
      },
    );

    if (deletedFiles) await this.removeFiles(deletedFiles);
    return remaining;
  }

  /**
   * Le propriétaire supprime le groupe, pour tous : membres, invitations,
   * photo et présentation vocale disparaissent avec lui. Il en recopie le nom (`confirmName`), pour
   * que ce ne soit jamais un accident. Renvoie le groupe et ses membres d'alors.
   */
  async delete(
    userId: string,
    groupId: string,
    confirmName: string,
  ): Promise<DeletedGroup> {
    const { deleted, files } = await this.prisma.$transaction(async (tx) => {
      const group = await this.require(tx, userId, groupId, 'owner');
      if (!confirmsGroupName(confirmName, group.name)) {
        throw new BadRequestException(
          'Le nom saisi ne correspond pas à celui du groupe',
        );
      }
      const memberIds = await memberIdsOf(tx, groupId);
      // Membres et invitations suivent (suppression en cascade).
      await tx.group.delete({ where: { id: groupId } });
      return {
        deleted: { group: { id: groupId, name: group.name }, memberIds },
        files: group,
      };
    });

    await this.removeFiles(files);
    return deleted;
  }

  /** Efface du disque la photo et les vocaux (présentation, appel prévu) d'un groupe disparu. */
  private async removeFiles({
    photo,
    voiceDescription,
    callVoice,
  }: GroupFiles) {
    await Promise.all([
      this.groupPhotos.remove(photo),
      this.groupVoices.remove(voiceDescription),
      this.groupVoices.remove(callVoice),
    ]);
  }

  /** Modifie le groupe ; renvoie son résumé tel que `viewerId` (l'auteur du changement) le voit. */
  private async update(
    viewerId: string,
    groupId: string,
    data: Prisma.GroupUpdateInput,
  ): Promise<GroupSummary> {
    const group = await this.prisma.group.update({
      where: { id: groupId },
      data,
      include: GROUP_INCLUDE,
    });
    return this.toSummary(group, viewerId);
  }

  private require(
    db: Db,
    userId: string,
    groupId: string,
    required: RequiredRole,
  ) {
    return requireRole(db, userId, groupId, required);
  }

  /**
   * Personnes à inviter dans un groupe, amies ou non : des comptes qui
   * existent, sans doublon ni `userId` lui-même. `allowEmpty` : création
   * d'un groupe sans invitation (le créateur reste seul membre).
   */
  private async validInviteeIds(
    userId: string,
    memberIds: string[],
    { allowEmpty = false }: { allowEmpty?: boolean } = {},
  ) {
    const inviteeIds = [...new Set(memberIds)].filter((id) => id !== userId);
    if (inviteeIds.length === 0) {
      if (allowEmpty) return [];
      throw new BadRequestException('Choisissez au moins une personne');
    }
    const count = await this.prisma.user.count({
      where: { id: { in: inviteeIds } },
    });
    if (count !== inviteeIds.length) {
      throw new BadRequestException(
        'Certaines de ces personnes n’ont plus de compte',
      );
    }
    return inviteeIds;
  }

  /**
   * Le groupe tel que `viewerId` le voit : l'appel en cours (lui en a-t-on
   * retiré ?), les demandes pour rejoindre s'il peut y répondre, et sa
   * sourdine (jamais celle des autres).
   */
  private toSummary(group: GroupWithMembers, viewerId: string): GroupSummary {
    const isManager = canInvite(group.ownerId, group.members, viewerId);
    const viewer = group.members.find((member) => member.userId === viewerId);
    return {
      id: group.id,
      name: group.name,
      photoUrl: GroupPhotosService.url(group.photo),
      description: group.description,
      voiceDescription: voiceDescriptionOf(group),
      ownerId: group.ownerId,
      createdAt: group.createdAt.toISOString(),
      members: group.members.map((member) => ({
        ...member.user,
        role: roleOf(group.ownerId, member),
        permissions: memberPermissions(member),
      })),
      pendingInvitations: group.invitations
        .filter((invitation) =>
          canInvite(group.ownerId, group.members, invitation.inviterId),
        )
        .map((invitation) => ({
          user: invitation.invitee,
          invitedBy: invitation.inviter,
          createdAt: invitation.createdAt.toISOString(),
        })),
      visibility: group.isPublic ? 'public' : 'private',
      lockedAt: group.lockedAt?.toISOString() ?? null,
      expiresAt: group.expiresAt?.toISOString() ?? null,
      scheduledCall: group.callScheduledAt
        ? {
            at: group.callScheduledAt.toISOString(),
            by: group.callScheduledBy,
            title: group.callTitle,
            description: group.callDescription,
            voice: callVoiceOf(group),
          }
        : null,
      joinRequests: isManager
        ? group.joinRequests.map((request) => ({
            user: request.user,
            createdAt: request.createdAt.toISOString(),
          }))
        : [],
      permissions: groupPermissions(group),
      call: this.ongoingCalls.viewFor(groupKey(group.id), viewerId),
      mute: viewer ? toGroupMute(viewer) : null,
      pinnedAt: viewer?.pinnedAt?.toISOString() ?? null,
    };
  }
}

export type RequiredRole = keyof typeof REQUIRED_ROLE;

/**
 * Le groupe, si `userId` y a le rôle requis ; sinon une erreur explicite
 * (introuvable pour qui n'en est pas membre).
 */
export async function requireRole(
  db: Db,
  userId: string,
  groupId: string,
  required: RequiredRole,
) {
  const member = await db.groupMember.findUnique({
    where: { groupId_userId: { groupId, userId } },
    select: {
      userId: true,
      role: true,
      group: {
        select: {
          name: true,
          ownerId: true,
          lockedAt: true,
          ...GROUP_FILES,
        },
      },
    },
  });
  if (!member) throw new NotFoundException(NOT_FOUND);

  const { roles, error } = REQUIRED_ROLE[required];
  const role = roleOf(member.group.ownerId, member);
  if (!(roles as readonly string[]).includes(role)) {
    throw new ForbiddenException(error);
  }
  return member.group;
}

/** Date de dissolution hors de la plage permise (15 minutes à 30 jours) : refusée. */
function assertLifetime(expiresAt: Date) {
  const error = lifetimeError(expiresAt);
  if (error) throw new BadRequestException(error);
}

/**
 * Refus dû au verrou du groupe : temporaire, et à dire tel quel (pas à
 * confondre avec un droit perdu, ni à masquer en « lien expiré »).
 */
export class GroupLockedException extends ForbiddenException {
  constructor() {
    super(GROUP_LOCKED);
  }
}

/** Groupe verrouillé : personne n'y entre (invitation, lien, demande) tant qu'il l'est. */
export function assertUnlocked(group: { lockedAt: Date | null }) {
  if (group.lockedAt) throw new GroupLockedException();
}

/**
 * Un blocage tient aussi dans les groupes : deux personnes dont l'une a
 * bloqué l'autre ne s'y retrouvent jamais ensemble, quel que soit le chemin
 * (invitation, lien, demande, création). Sans quoi bloquer ne servirait à
 * rien : il suffirait d'inviter l'autre dans un groupe pour lui reparler.
 *
 * Lève `message` si l'une des `newcomerIds` est liée par un blocage, dans un
 * sens ou dans l'autre, à l'une des `memberIds`. Le message reste neutre : il
 * ne dit ni qui, ni qui a bloqué qui.
 */
export async function assertNoBlockBetween(
  db: Db,
  newcomerIds: string[],
  memberIds: string[],
  message: string,
) {
  if (newcomerIds.length === 0 || memberIds.length === 0) return;
  const block = await db.userBlock.findFirst({
    where: {
      OR: [
        { blockerId: { in: newcomerIds }, blockedId: { in: memberIds } },
        { blockerId: { in: memberIds }, blockedId: { in: newcomerIds } },
      ],
    },
    select: { blockerId: true },
  });
  if (block) throw new BadRequestException(message);
}

/** Message neutre quand un blocage empêche d'entrer (voir `assertNoBlockBetween`). */
export const CANNOT_JOIN = 'Vous ne pouvez pas rejoindre ce groupe';
export const CANNOT_ADD = 'Cette personne ne peut pas rejoindre ce groupe';
export const CANNOT_INVITE =
  'Certaines de ces personnes ne peuvent pas être invitées dans ce groupe';

/** Entré dans le groupe : sa demande et son invitation en attente s'effacent. */
export async function clearPendingEntry(
  db: Db,
  groupId: string,
  userId: string,
) {
  await db.groupJoinRequest.deleteMany({ where: { groupId, userId } });
  await db.groupInvitation.deleteMany({
    where: { groupId, inviteeId: userId },
  });
}

/** Membres d'un groupe, du plus ancien au plus récent. */
export async function memberIdsOf(db: Db, groupId: string): Promise<string[]> {
  const members = await db.groupMember.findMany({
    where: { groupId },
    select: { userId: true },
    orderBy: BY_SENIORITY,
  });
  return members.map((member) => member.userId);
}

/**
 * Le propriétaire part : `successorId`, l'un des membres restants, prend sa
 * place. Devenu propriétaire, il n'a plus besoin d'un rôle ni de restrictions.
 */
async function transferOwnership(
  db: Db,
  groupId: string,
  remainingIds: string[],
  successorId: string | undefined,
) {
  if (!successorId) {
    throw new BadRequestException(
      'Choisissez le nouveau propriétaire du groupe avant de partir',
    );
  }
  if (!remainingIds.includes(successorId)) {
    throw new BadRequestException(
      'Le nouveau propriétaire doit faire partie du groupe',
    );
  }
  await makeOwner(db, groupId, successorId);
}

/**
 * Le propriétaire a disparu sans choisir (compte supprimé) : son plus ancien
 * administrateur lui succède, à défaut le membre le plus ancien.
 */
async function appointSuccessor(db: Db, groupId: string) {
  const successor =
    (await db.groupMember.findFirst({
      where: { groupId, role: 'ADMIN' },
      select: { userId: true },
      orderBy: BY_SENIORITY,
    })) ??
    (await db.groupMember.findFirst({
      where: { groupId },
      select: { userId: true },
      orderBy: BY_SENIORITY,
    }));
  if (successor) await makeOwner(db, groupId, successor.userId);
}

async function makeOwner(db: Db, groupId: string, userId: string) {
  await db.group.update({ where: { id: groupId }, data: { ownerId: userId } });
  await db.groupMember.update({
    where: { groupId_userId: { groupId, userId } },
    data: { role: 'MEMBER', ...toStoredMemberPermissions(ALL_ALLOWED) },
  });
}
