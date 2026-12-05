import { z } from 'zod';
import { MUTE_DURATION_IDS } from './group-mute';
import {
  CALL_DESCRIPTION_MAX_LENGTH,
  CALL_TITLE_MAX_LENGTH,
  GROUP_MAX_MEMBERS,
  FRIEND_NOTE_MAX_LENGTH,
  GROUP_DESCRIPTION_MAX_LENGTH,
  GROUP_NAME_MAX_LENGTH,
  SEARCH_MAX_LENGTH,
  SEARCH_MIN_LENGTH,
} from './social.constants';

/** Validation des entrées de l'API sociale. */

/** Identifiant d'utilisateur ou de groupe. */
export const idSchema = z.string().min(1).max(64);

export const searchQuerySchema = z
  .string({ error: 'Indiquez un nom à rechercher' })
  .trim()
  .min(SEARCH_MIN_LENGTH, `Au moins ${SEARCH_MIN_LENGTH} caractères`)
  .max(SEARCH_MAX_LENGTH, 'Recherche trop longue');

/** Nom de groupe, espaces superflus retirés. */
const groupNameSchema = z
  .string({ error: 'Donnez un nom au groupe' })
  .trim()
  .transform((name) => name.replace(/\s+/g, ' '))
  .pipe(
    z
      .string()
      .min(1, 'Donnez un nom au groupe')
      .max(GROUP_NAME_MAX_LENGTH, 'Nom de groupe trop long'),
  );

/** Personnes à inviter après création : au moins une, amies ou non. */
const inviteeIdsSchema = z
  .array(idSchema, { error: 'Choisissez au moins une personne' })
  .min(1, 'Choisissez au moins une personne')
  .max(GROUP_MAX_MEMBERS - 1, 'Trop de membres');

/**
 * Membres proposés à la création : 0 (groupe créé seul) jusqu'au plafond,
 * amies ou non. Le créateur n'y figure pas.
 */
const createMemberIdsSchema = z
  .array(idSchema, { error: 'Liste de membres invalide' })
  .max(GROUP_MAX_MEMBERS - 1, 'Trop de membres');

/**
 * Date de dissolution d'un groupe éphémère ou d'un lien tempo (ISO 8601) ;
 * `null` : il dure. Sa plage (15 minutes à 30 jours) est vérifiée par le
 * service, à l'heure du serveur.
 */
export const expiresAtSchema = z.iso
  .datetime({ offset: true, error: 'Date de fin invalide' })
  .transform((value) => new Date(value))
  .nullable();

/** Quelques mots sur le groupe ; vide, il n'y en a pas. */
const groupDescriptionSchema = z
  .string()
  .trim()
  .max(GROUP_DESCRIPTION_MAX_LENGTH, {
    error: `La description tient en ${GROUP_DESCRIPTION_MAX_LENGTH} caractères`,
  })
  .transform((text) => text || null)
  .nullable();

/**
 * La présentation d'un groupe : quelques mots, ou un vocal déjà envoyé
 * (`POST /attachments`) — l'un ou l'autre ; aucun des deux : pas de présentation.
 */
const groupPresentationFields = {
  description: groupDescriptionSchema.default(null),
  voiceAttachmentId: idSchema.nullable().default(null),
};

const isOneOrTheOther = (presentation: {
  description: string | null;
  voiceAttachmentId: string | null;
}) => !(presentation.description && presentation.voiceAttachmentId);

const ONE_OR_THE_OTHER = {
  error: 'Présentez le groupe par écrit ou de vive voix, pas les deux',
};

export const createGroupSchema = z
  .object({
    name: groupNameSchema,
    memberIds: createMemberIdsSchema,
    expiresAt: expiresAtSchema.default(null),
    ...groupPresentationFields,
  })
  .refine(isOneOrTheOther, ONE_OR_THE_OTHER);

export type CreateGroupInput = z.infer<typeof createGroupSchema>;

export const renameGroupSchema = z.object({ name: groupNameSchema });

export type RenameGroupInput = z.infer<typeof renameGroupSchema>;

/** Nouvelle présentation du groupe, qui remplace l'ancienne ; les deux à `null` : la supprimer. */
export const groupDescriptionUpdateSchema = z
  .object(groupPresentationFields)
  .refine(isOneOrTheOther, ONE_OR_THE_OTHER);

export type GroupDescriptionInput = z.infer<
  typeof groupDescriptionUpdateSchema
>;

/** Amis à inviter dans un groupe : ils y entreront en acceptant. */
export const inviteToGroupSchema = z.object({ memberIds: inviteeIdsSchema });

export type InviteToGroupInput = z.infer<typeof inviteToGroupSchema>;

/** Écrire, envoyer des vocaux, lancer un appel : chaque action, permise ou non. */
const permissionsSchema = z.object(
  {
    write: z.boolean(),
    voice: z.boolean(),
    call: z.boolean(),
  },
  { error: 'Autorisations invalides' },
);

export const groupPermissionsSchema = permissionsSchema;

export type GroupPermissionsInput = z.infer<typeof groupPermissionsSchema>;

/** Visibilité d'un groupe : privé (sur invitation) ou public (trouvable). */
export const groupVisibilitySchema = z.object({
  visibility: z.enum(['private', 'public'], {
    error: 'Choisissez « privé » ou « public »',
  }),
});

export type GroupVisibilityInput = z.infer<typeof groupVisibilitySchema>;

/** Verrouiller (`true`) ou déverrouiller le groupe. */
export const groupLockSchema = z.object({
  locked: z.boolean({ error: 'Indiquez s’il faut verrouiller le groupe' }),
});

export type GroupLockInput = z.infer<typeof groupLockSchema>;

/**
 * Sourdine du groupe, pour soi : une durée toute faite (calculée à l'heure du
 * serveur), ou `null` pour réactiver les notifications.
 */
export const groupMuteSchema = z.object({
  duration: z
    .enum(MUTE_DURATION_IDS, {
      error: 'Choisissez 8 heures, 1 semaine ou toujours',
    })
    .nullable(),
});

export type GroupMuteInput = z.infer<typeof groupMuteSchema>;

/** Nouvelle date de dissolution du groupe, ou `null` pour le garder. */
export const groupLifetimeSchema = z.object({ expiresAt: expiresAtSchema });

/**
 * Mot joint à une demande : une ligne, espaces superflus retirés ; vide, aucun.
 * Ignoré quand on accepte une demande déjà reçue (on accepte la sienne).
 */
const friendNoteSchema = z
  .string({ error: 'Message invalide' })
  .trim()
  .transform((text) => text.replace(/\s+/g, ' '))
  .pipe(
    z.string().max(FRIEND_NOTE_MAX_LENGTH, {
      error: `Le message tient en ${FRIEND_NOTE_MAX_LENGTH} caractères`,
    }),
  )
  .transform((text) => text || null);

/**
 * Demande d'ami. `expiresAt` : amis tempo jusqu'à cette date ; absent, pour de bon.
 * Un mot, écrit (`message`) ou vocal (`voiceAttachmentId`, déjà envoyé), l'un
 * ou l'autre, facultatif. Les deux à la fois sont refusés.
 */
export const addFriendSchema = z
  .object({
    expiresAt: expiresAtSchema.default(null),
    message: friendNoteSchema.nullable().default(null),
    voiceAttachmentId: idSchema.nullable().default(null),
  })
  .strict()
  .refine((input) => !(input.message && input.voiceAttachmentId), {
    error: 'Écrivez votre message ou enregistrez-le, pas les deux',
  })
  .default({ expiresAt: null, message: null, voiceAttachmentId: null });

export type AddFriendInput = z.infer<typeof addFriendSchema>;

export type GroupLifetimeInput = z.infer<typeof groupLifetimeSchema>;

/** Rôle d'un membre, ou ses restrictions personnelles (au moins l'un des deux). */
export const updateGroupMemberSchema = z
  .object({
    role: z.enum(['admin', 'member']).optional(),
    permissions: permissionsSchema.optional(),
  })
  .refine((input) => input.role !== undefined || input.permissions, {
    error: 'Rien à modifier',
  });

export type UpdateGroupMemberInput = z.infer<typeof updateGroupMemberSchema>;

/** Le propriétaire qui part désigne son successeur. */
export const leaveGroupSchema = z
  .object({ successorId: idSchema.optional() })
  // Requête sans corps : un simple membre n'a personne à désigner.
  .default({});

export type LeaveGroupInput = z.infer<typeof leaveGroupSchema>;

/**
 * Le propriétaire supprime son groupe en en recopiant le nom : la
 * correspondance est vérifiée par `GroupsService.delete`.
 */
export const deleteGroupSchema = z.object({
  confirmName: z
    .string({ error: 'Saisissez le nom du groupe pour confirmer' })
    // Marge pour les espaces en trop, retirés à la comparaison.
    .max(GROUP_NAME_MAX_LENGTH * 2, 'Nom de groupe trop long'),
});

export type DeleteGroupInput = z.infer<typeof deleteGroupSchema>;

/** Sujet d'un appel prévu : une ligne, espaces superflus retirés ; vide : aucun. */
const callTitleSchema = z
  .string({ error: 'Sujet invalide' })
  .trim()
  .transform((title) => title.replace(/\s+/g, ' '))
  .pipe(z.string().max(CALL_TITLE_MAX_LENGTH, 'Sujet trop long'))
  .transform((title) => title || null);

/**
 * Détails d'un appel prévu : quelques lignes (jamais plus d'une ligne vide à
 * la suite), espaces superflus retirés ; vide : aucun.
 */
const callDescriptionSchema = z
  .string({ error: 'Détails invalides' })
  .transform((text) =>
    text
      .replace(/\r\n?/g, '\n')
      .replace(/[^\S\n]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim(),
  )
  .pipe(z.string().max(CALL_DESCRIPTION_MAX_LENGTH, 'Détails trop longs'))
  .transform((text) => text || null);

/**
 * Un appel de groupe prévu : son heure (ISO 8601), et de quoi lui donner du
 * contexte — un sujet, puis des détails écrits (`description`) ou de vive
 * voix (`voiceAttachmentId`, un vocal déjà envoyé), l'un ou l'autre.
 * `keepVoice` : en modifiant l'appel, garder ses détails vocaux actuels.
 * Sa plage (une minute à un an) est vérifiée par `GroupsService`, à l'heure
 * du serveur.
 */
export const scheduleCallSchema = z
  .object({
    at: z.iso
      .datetime({ offset: true, error: 'Heure d’appel invalide' })
      .transform((value) => new Date(value)),
    title: callTitleSchema.nullish().transform((title) => title ?? null),
    description: callDescriptionSchema
      .nullish()
      .transform((text) => text ?? null),
    voiceAttachmentId: idSchema.nullish().transform((id) => id ?? null),
    keepVoice: z.boolean().default(false),
  })
  .refine(
    ({ description, voiceAttachmentId, keepVoice }) =>
      [description !== null, voiceAttachmentId !== null, keepVoice].filter(
        Boolean,
      ).length <= 1,
    { error: 'Donnez les détails par écrit ou de vive voix, pas les deux' },
  );

export type ScheduleCallInput = z.infer<typeof scheduleCallSchema>;
