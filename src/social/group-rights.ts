import type { GroupRole as StoredRole } from '../generated/prisma/client';
import type {
  Blocking,
  ConversationRights,
  GroupAction,
  GroupPermissions,
  GroupRole,
  Restriction,
} from './social.types';

/**
 * Règles des droits dans un groupe, sans accès à la base : qui a quel rôle,
 * et ce que chacun peut y faire. Le serveur les applique à chaque action ;
 * le client ne s'en sert que pour adapter l'interface.
 */

export const GROUP_ACTIONS = [
  'write',
  'voice',
  'call',
] as const satisfies readonly GroupAction[];

export const ALL_ALLOWED: GroupPermissions = {
  write: true,
  voice: true,
  call: true,
};

const NO_RESTRICTION: ConversationRights['restrictions'] = {
  write: null,
  voice: null,
  call: null,
};

/** Groupe verrouillé : la raison de tout refus, partout. */
export const GROUP_LOCKED =
  'Ce groupe est verrouillé par son propriétaire pour le moment';

/** Entre amis : chacun écrit, parle et appelle librement, sans modération. */
export const DIRECT_RIGHTS: ConversationRights = {
  moderate: false,
  restrictions: NO_RESTRICTION,
};

/**
 * Entre amis, selon le blocage : libres, ou rien de possible, dans un sens
 * comme dans l'autre (`blocking` : je l'ai bloqué ; `blocked` : lui).
 */
export function directRights(blocking: Blocking | null): ConversationRights {
  if (!blocking) return DIRECT_RIGHTS;
  const restriction = blocking === 'by-me' ? 'blocking' : 'blocked';
  return {
    moderate: false,
    restrictions: { write: restriction, voice: restriction, call: restriction },
  };
}

/**
 * Plus rien ne passe dans cette conversation, pas même une réaction : amis
 * bloqués (dans un sens ou dans l'autre), ou groupe verrouillé.
 */
export function isCutOff(rights: ConversationRights | null): boolean {
  const restriction = rights?.restrictions.write;
  return (
    restriction === 'blocking' ||
    restriction === 'blocked' ||
    restriction === 'locked'
  );
}

/** Colonnes de `Group` : ce que les simples membres peuvent faire. */
interface StoredGroupPermissions {
  membersCanWrite: boolean;
  membersCanSendVoice: boolean;
  membersCanCall: boolean;
}

/** Colonnes de `GroupMember` : restrictions propres au membre. */
interface StoredMemberPermissions {
  canWrite: boolean;
  canSendVoice: boolean;
  canCall: boolean;
}

export function groupPermissions(
  group: StoredGroupPermissions,
): GroupPermissions {
  return {
    write: group.membersCanWrite,
    voice: group.membersCanSendVoice,
    call: group.membersCanCall,
  };
}

export function toStoredGroupPermissions(
  permissions: GroupPermissions,
): StoredGroupPermissions {
  return {
    membersCanWrite: permissions.write,
    membersCanSendVoice: permissions.voice,
    membersCanCall: permissions.call,
  };
}

export function memberPermissions(
  member: StoredMemberPermissions,
): GroupPermissions {
  return {
    write: member.canWrite,
    voice: member.canSendVoice,
    call: member.canCall,
  };
}

export function toStoredMemberPermissions(
  permissions: GroupPermissions,
): StoredMemberPermissions {
  return {
    canWrite: permissions.write,
    canSendVoice: permissions.voice,
    canCall: permissions.call,
  };
}

/** Le rôle d'un membre : le propriétaire est celui que désigne le groupe. */
export function roleOf(
  ownerId: string | null,
  member: { userId: string; role: StoredRole },
): GroupRole {
  if (member.userId === ownerId) return 'owner';
  return member.role === 'ADMIN' ? 'admin' : 'member';
}

/**
 * Le propriétaire et les administrateurs ajoutent des membres. Leurs
 * invitations ne valent que tant qu'ils en ont le droit : un auteur parti ou
 * destitué les rend caduques.
 */
export function canInvite(
  ownerId: string | null,
  members: { userId: string; role: StoredRole }[],
  userId: string,
): boolean {
  const member = members.find((item) => item.userId === userId);
  return member !== undefined && roleOf(ownerId, member) !== 'member';
}

/**
 * Ce qu'un membre peut faire. Groupe verrouillé : plus rien, pour personne
 * (propriétaire compris, qui le déverrouille quand il veut). Sinon, le
 * propriétaire et les administrateurs ne sont jamais restreints ; un simple
 * membre l'est par le groupe d'abord (l'action est réservée aux
 * administrateurs), puis à titre personnel.
 */
export function rightsOf(
  role: GroupRole,
  group: GroupPermissions,
  member: GroupPermissions,
  isLocked = false,
): ConversationRights {
  if (isLocked) {
    return {
      moderate: role !== 'member',
      restrictions: { write: 'locked', voice: 'locked', call: 'locked' },
    };
  }
  if (role !== 'member')
    return { moderate: true, restrictions: NO_RESTRICTION };

  const restrictionOf = (action: GroupAction): Restriction | null => {
    if (!group[action]) return 'group';
    if (!member[action]) return 'personal';
    return null;
  };
  return {
    moderate: false,
    restrictions: {
      write: restrictionOf('write'),
      voice: restrictionOf('voice'),
      call: restrictionOf('call'),
    },
  };
}

/**
 * Ce qu'exige l'envoi d'un message : un vocal demande `voice` ; du texte ou
 * tout autre fichier (image, document), `write`.
 */
export function actionsOfMessage(
  content: string,
  attachments: { voice?: unknown }[],
): GroupAction[] {
  const actions = new Set<GroupAction>();
  if (content) actions.add('write');
  for (const attachment of attachments) {
    actions.add(attachment.voice ? 'voice' : 'write');
  }
  return [...actions];
}

const RESTRICTION_MESSAGES: Record<GroupAction, Record<Restriction, string>> = {
  write: {
    group: 'Seuls les administrateurs peuvent écrire dans ce groupe',
    personal: 'Vous ne pouvez plus écrire dans ce groupe',
    blocking: 'Vous avez bloqué cette personne : débloquez-la pour lui écrire',
    blocked: 'Vous ne pouvez pas écrire à cette personne pour le moment',
    locked: GROUP_LOCKED,
  },
  voice: {
    group:
      'Seuls les administrateurs peuvent envoyer des vocaux dans ce groupe',
    personal: 'Vous ne pouvez plus envoyer de vocaux dans ce groupe',
    blocking:
      'Vous avez bloqué cette personne : débloquez-la pour lui envoyer un vocal',
    blocked:
      'Vous ne pouvez pas envoyer de vocal à cette personne pour le moment',
    locked: GROUP_LOCKED,
  },
  call: {
    group: 'Seuls les administrateurs peuvent lancer un appel dans ce groupe',
    personal: "Vous ne pouvez plus lancer d'appel dans ce groupe",
    blocking: 'Vous avez bloqué cette personne : débloquez-la pour l’appeler',
    blocked: 'Vous ne pouvez pas appeler cette personne pour le moment',
    locked: GROUP_LOCKED,
  },
};

/** Pourquoi ces actions sont refusées (la première interdite) ; `null` si toutes sont permises. */
export function restrictionError(
  rights: ConversationRights,
  actions: GroupAction[],
): string | null {
  for (const action of actions) {
    const restriction = rights.restrictions[action];
    if (restriction) return RESTRICTION_MESSAGES[action][restriction];
  }
  return null;
}

/**
 * Supprimer un groupe se fait en connaissance de cause : son propriétaire
 * en recopie le nom. Ni la casse, ni les espaces en trop, ni la forme des
 * accents (claviers mobiles) ne comptent ; les lettres, si. Même règle que
 * le client (`features/social/lib/group-rights.ts`).
 */
export function confirmsGroupName(typed: string, groupName: string): boolean {
  const normalize = (value: string) =>
    value.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('fr');
  return (
    normalize(groupName) !== '' && normalize(typed) === normalize(groupName)
  );
}

const GROUP_RANK: Record<GroupRole, number> = { member: 0, admin: 1, owner: 2 };

/**
 * `actor` peut-il supprimer le message d'un autre, dont l'auteur a le rôle
 * `author` (`member` s'il a quitté le groupe) ? Seulement s'il modère
 * (propriétaire ou administrateur) et sur plus bas que lui : un
 * administrateur ne supprime ni les messages du propriétaire, qui l'a nommé,
 * ni ceux d'un autre administrateur. Même hiérarchie que dans les appels.
 * Même règle que le client (`features/social/lib/group-rights.ts`).
 */
export function canModerateMessage(
  actor: GroupRole | undefined,
  author: GroupRole,
): boolean {
  return (
    (actor === 'owner' || actor === 'admin') &&
    GROUP_RANK[actor] > GROUP_RANK[author]
  );
}

/**
 * Place de chacun dans un appel de groupe : son rôle dans le groupe, hôte
 * (le simple membre qui a lancé l'appel), ou invité (extérieur).
 */
export type CallRole = GroupRole | 'host' | 'guest';

/** Ceux qui peuvent gérer un direct, du plus haut au plus bas. */
export type CallManagerRole = 'owner' | 'admin' | 'host';

const CALL_RANK: Record<CallRole, number> = {
  guest: 0,
  member: 1,
  host: 2,
  admin: 3,
  owner: 4,
};

export function managesCall(
  role: CallRole | undefined,
): role is CallManagerRole {
  return role === 'owner' || role === 'admin' || role === 'host';
}

/**
 * Le rôle qui donne la main sur le direct, selon qui y est : l'hôte ne le
 * gère qu'en l'absence du propriétaire et des administrateurs ; sinon, il y
 * est un membre comme un autre.
 */
export function callAuthority(
  role: CallRole,
  present: readonly CallRole[],
): CallRole {
  if (role !== 'host') return role;
  const managerIsHere = present.some(
    (other) => other === 'owner' || other === 'admin',
  );
  return managerIsHere ? 'member' : role;
}

/**
 * Pendant un appel de groupe, `actor` (rôle qui a la main, voir
 * `callAuthority`) peut-il couper le micro de `target` ou le retirer de
 * l'appel ? Jamais sur plus haut ou égal : propriétaire, puis
 * administrateurs, puis hôte ; nul ne gère le propriétaire.
 */
export function canModerateCall(
  actor: CallRole | undefined,
  target: CallRole,
): boolean {
  return managesCall(actor) && CALL_RANK[actor] > CALL_RANK[target];
}

/**
 * `actor` peut-il défaire ce qu'a décidé `author` (un micro bloqué, le tour
 * de parole) ? Seulement s'il gère le direct et n'est pas moins haut : un
 * hôte ne lève pas ce qu'un administrateur a imposé.
 */
export function canOverrule(
  actor: CallRole | undefined,
  author: CallRole,
): boolean {
  return managesCall(actor) && CALL_RANK[actor] >= CALL_RANK[author];
}
