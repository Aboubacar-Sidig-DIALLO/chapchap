import { Injectable } from '@nestjs/common';
import { InjectPrisma } from '../database/database.module';
import {
  FriendshipStatus,
  type PrismaClient,
} from '../generated/prisma/client';
import { GroupPhotosService } from './group-photos.service';
import { callVoiceOf } from './group-voices.service';
import {
  directRights,
  groupPermissions,
  memberPermissions,
  rightsOf,
  roleOf,
} from './group-rights';
import type {
  Blocking,
  ConversationRights,
  GroupRole,
  GroupVoiceDescription,
  PublicUser,
} from './social.types';
import { pairOf, toPublicUser } from './social.utils';

/** Conversation demandée par le client (il ne fabrique jamais lui-même la clé). */
export type ConversationRef =
  { type: 'direct'; userId: string } | { type: 'group'; groupId: string };

/** Conversation dont l'accès a été vérifié. */
export interface Conversation {
  /** Identifiant unique côté serveur (nom de la salle Socket.io). */
  key: string;
  type: ConversationRef['type'];
  /** Nom affiché : l'ami ou le groupe. */
  title: string;
  /** Photo du groupe (adresse relative à l'API) ; `null` pour un ami ou un groupe sans photo. */
  photoUrl: string | null;
  /** Membres : l'ami et soi, ou les membres du groupe. */
  memberIds: string[];
  /**
   * Les membres d'un groupe (nom, photo) : ceux qu'on peut y mentionner
   * (« @Nom »). Vide entre amis, où l'on ne mentionne personne.
   */
  members: PublicUser[];
  /**
   * Ce que chaque membre peut y faire, à l'ouverture puis à chaque changement
   * du groupe : de quoi adapter l'interface. Avant chaque action, les droits
   * sont relus en base (`ConversationAccessService.rights`).
   */
  rightsByUser: Record<string, ConversationRights>;
  /**
   * Rôle de chaque membre (entre amis : simples membres), à l'ouverture puis
   * à chaque changement du groupe. Relu en base avant toute action qui en dépend.
   */
  rolesByUser: Record<string, GroupRole>;
  /** Ami concerné (conversation `direct`). */
  friendId?: string;
  /** Groupe concerné (conversation `group`). */
  groupId?: string;
  /** Groupe verrouillé par son propriétaire : plus rien n'y passe. */
  isLocked?: boolean;
  /** Groupe éphémère, ou ami tempo : la date de dissolution (ISO 8601). */
  expiresAt?: string;
  /**
   * Ami tempo : ceux des deux qui ont choisi de garder le lien. Chacun
   * ne reçoit que son propre choix (`conversationInfo`), jamais celui de l'autre.
   */
  keptByIds?: string[];
  /** Appel de groupe prévu : son heure, qui l'a prévu, son sujet et ses détails. */
  scheduledCall?: ScheduledCallInfo;
}

/** Un appel de groupe prévu, tel qu'une conversation ouverte le montre. */
export interface ScheduledCallInfo {
  /** Date ISO 8601. */
  at: string;
  /** Qui l'a prévu ; `null` s'il a supprimé son compte depuis. */
  by: { id: string; name: string } | null;
  title: string | null;
  description: string | null;
  /** Ses détails de vive voix, à la place de l'écrit. */
  voice: GroupVoiceDescription | null;
}

/** Même clé pour les deux amis, quel que soit celui qui ouvre la conversation. */
export function directKey(userId: string, otherId: string) {
  const { userAId, userBId } = pairOf(userId, otherId);
  return `direct:${userAId}:${userBId}`;
}

/** Les deux amis d'une conversation privée ; `null` pour toute autre clé. */
export function directKeyMembers(key: string): [string, string] | null {
  const [type, userAId, userBId, ...rest] = key.split(':');
  if (type !== 'direct' || !userAId || !userBId || rest.length > 0) return null;
  return [userAId, userBId];
}

export function groupKey(groupId: string) {
  return `group:${groupId}`;
}

/** Droits d'un utilisateur dans une conversation ouverte ; `null` s'il n'en est pas membre. */
export function rightsIn(
  conversation: Conversation,
  userId: string,
): ConversationRights | null {
  return conversation.rightsByUser[userId] ?? null;
}

const MAX_ID_LENGTH = 64;

function isId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= MAX_ID_LENGTH
  );
}

/** Lecture prudente de ce qu'envoie le client. */
export function parseConversationRef(value: unknown): ConversationRef | null {
  const ref = (value ?? {}) as Record<string, unknown>;
  if (ref.type === 'direct' && isId(ref.userId)) {
    return { type: 'direct', userId: ref.userId };
  }
  if (ref.type === 'group' && isId(ref.groupId)) {
    return { type: 'group', groupId: ref.groupId };
  }
  return null;
}

const GROUP_PERMISSIONS_SELECT = {
  ownerId: true,
  membersCanWrite: true,
  membersCanSendVoice: true,
  membersCanCall: true,
  lockedAt: true,
} as const;

const MEMBER_RIGHTS_SELECT = {
  userId: true,
  role: true,
  canWrite: true,
  canSendVoice: true,
  canCall: true,
} as const;

type GroupRow = Parameters<typeof groupPermissions>[0] & {
  ownerId: string | null;
  lockedAt: Date | null;
};
type MemberRow = Parameters<typeof memberPermissions>[0] &
  Parameters<typeof roleOf>[1];

/** Droits d'un membre, d'après les réglages de son groupe et les siens. */
function memberRights(group: GroupRow, member: MemberRow) {
  return rightsOf(
    roleOf(group.ownerId, member),
    groupPermissions(group),
    memberPermissions(member),
    group.lockedAt !== null,
  );
}

/** L'autre côté d'un blocage : ce que je vis, vu par mon ami. */
function seenByOther(blocking: Blocking | null): Blocking | null {
  if (!blocking) return null;
  return blocking === 'by-me' ? 'by-them' : 'by-me';
}

/**
 * Qui peut parler où, et comment : une conversation privée exige d'être
 * amis, et qu'aucun des deux n'ait bloqué l'autre ; une conversation de
 * groupe, d'en être membre, avec les droits que lui laissent son rôle et
 * les restrictions du propriétaire.
 */
@Injectable()
export class ConversationAccessService {
  constructor(@InjectPrisma() private readonly prisma: PrismaClient) {}

  /** La conversation demandée, si `userId` y a accès ; sinon `null`. */
  async open(
    userId: string,
    ref: ConversationRef,
  ): Promise<Conversation | null> {
    switch (ref.type) {
      case 'direct': {
        const friendship = await this.liveFriendship(userId, ref.userId);
        if (!friendship) return null;
        const friend = await this.prisma.user.findUnique({
          where: { id: ref.userId },
          select: { name: true },
        });
        if (!friend) return null;
        const blocking = await this.blocking(userId, ref.userId);
        return {
          key: directKey(userId, ref.userId),
          type: 'direct',
          title: friend.name,
          photoUrl: null,
          memberIds: [userId, ref.userId],
          members: [],
          rightsByUser: {
            [userId]: directRights(blocking),
            [ref.userId]: directRights(seenByOther(blocking)),
          },
          rolesByUser: { [userId]: 'member', [ref.userId]: 'member' },
          friendId: ref.userId,
          expiresAt: friendship.expiresAt?.toISOString(),
          keptByIds: [
            friendship.userAKeepsAt && friendship.userAId,
            friendship.userBKeepsAt && friendship.userBId,
          ].filter((id): id is string => Boolean(id)),
        };
      }

      case 'group': {
        const conversation = await this.group(ref.groupId);
        return conversation?.memberIds.includes(userId) ? conversation : null;
      }
    }
  }

  /**
   * La conversation d'un groupe, telle qu'elle est maintenant (nom, photo,
   * membres et leurs droits), sans vérifier d'accès ; `null` si le groupe
   * n'existe plus.
   */
  async group(groupId: string): Promise<Conversation | null> {
    const group = await this.prisma.group.findUnique({
      where: { id: groupId },
      select: {
        name: true,
        photo: true,
        expiresAt: true,
        callScheduledAt: true,
        callScheduledBy: { select: { id: true, name: true } },
        callTitle: true,
        callDescription: true,
        callVoice: true,
        callVoiceMs: true,
        callVoiceWaveform: true,
        ...GROUP_PERMISSIONS_SELECT,
        members: {
          select: {
            ...MEMBER_RIGHTS_SELECT,
            user: { select: { id: true, name: true, image: true } },
          },
        },
      },
    });
    if (!group) return null;

    const rightsByUser: Record<string, ConversationRights> = {};
    const rolesByUser: Record<string, GroupRole> = {};
    for (const member of group.members) {
      rightsByUser[member.userId] = memberRights(group, member);
      rolesByUser[member.userId] = roleOf(group.ownerId, member);
    }
    return {
      key: groupKey(groupId),
      type: 'group',
      title: group.name,
      photoUrl: GroupPhotosService.url(group.photo),
      memberIds: group.members.map((member) => member.userId),
      members: group.members.map((member) => toPublicUser(member.user)),
      rightsByUser,
      rolesByUser,
      groupId,
      isLocked: group.lockedAt !== null,
      expiresAt: group.expiresAt?.toISOString(),
      scheduledCall: group.callScheduledAt
        ? {
            at: group.callScheduledAt.toISOString(),
            by: group.callScheduledBy,
            title: group.callTitle,
            description: group.callDescription,
            voice: callVoiceOf(group),
          }
        : undefined,
    };
  }

  /**
   * Droits actuels de `userId` dans la conversation, relus en base avant
   * chaque action : une amitié, une appartenance ou une autorisation a pu
   * changer depuis l'ouverture. `null` : il n'y a plus accès.
   */
  async rights(
    userId: string,
    conversation: Conversation,
  ): Promise<ConversationRights | null> {
    if (conversation.friendId) {
      const { friendId } = conversation;
      if (!(await this.liveFriendship(userId, friendId))) return null;
      return directRights(await this.blocking(userId, friendId));
    }
    if (!conversation.groupId) return null;

    const member = await this.prisma.groupMember.findUnique({
      where: { groupId_userId: { groupId: conversation.groupId, userId } },
      select: {
        ...MEMBER_RIGHTS_SELECT,
        group: { select: GROUP_PERMISSIONS_SELECT },
      },
    });
    return member ? memberRights(member.group, member) : null;
  }

  /** Qui a bloqué l'autre entre `userId` et `otherId` (lui d'abord) ; `null` : personne. */
  async blocking(userId: string, otherId: string): Promise<Blocking | null> {
    const blocks = await this.prisma.userBlock.findMany({
      where: {
        OR: [
          { blockerId: userId, blockedId: otherId },
          { blockerId: otherId, blockedId: userId },
        ],
      },
      select: { blockerId: true },
    });
    if (blocks.some((block) => block.blockerId === userId)) return 'by-me';
    return blocks.length > 0 ? 'by-them' : null;
  }

  /**
   * L'amitié acceptée entre les deux, si elle vaut encore : un lien tempo
   * échu coupe l'accès dès sa date, sans attendre son balayage.
   */
  private async liveFriendship(userId: string, otherId: string) {
    if (userId === otherId) return null;
    const friendship = await this.prisma.friendship.findUnique({
      where: { userAId_userBId: pairOf(userId, otherId) },
      select: {
        status: true,
        userAId: true,
        userBId: true,
        expiresAt: true,
        userAKeepsAt: true,
        userBKeepsAt: true,
      },
    });
    if (friendship?.status !== FriendshipStatus.ACCEPTED) return null;
    if (friendship.expiresAt && friendship.expiresAt <= new Date()) return null;
    return friendship;
  }
}
