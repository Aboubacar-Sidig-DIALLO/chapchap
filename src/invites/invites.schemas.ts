import { z } from 'zod';
import { expiresAtSchema, idSchema } from '../social/social.schemas';
import { INVITE_TOKEN_PATTERN } from './invites.constants';

/** Validation des entrées de l'API des invitations. */

export const inviteTokenSchema = z
  .string()
  .regex(INVITE_TOKEN_PATTERN, 'Lien d’invitation invalide');

const inviteTargetSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('friend') }),
  z.object({ type: z.literal('group'), groupId: idSchema }),
]);

export const createInviteSchema = z
  .object({
    target: inviteTargetSchema,
    /** Remplace l'invitation encore valable par une nouvelle (l'ancien lien cesse de marcher). */
    renew: z.boolean().default(false),
    /** Invitation d'ami : amis tempo jusqu'à cette date ; `null` : amis pour de bon. */
    friendshipExpiresAt: expiresAtSchema.default(null),
  })
  .refine(
    ({ target, friendshipExpiresAt }) =>
      target.type === 'friend' || friendshipExpiresAt === null,
    {
      error: 'Seule une invitation d’ami peut avoir une date de fin',
      path: ['friendshipExpiresAt'],
    },
  );

export type CreateInviteInput = z.infer<typeof createInviteSchema>;

/** Le mot vocal de ses invitations vers `target` : un vocal déjà envoyé (`POST /attachments`), ou `null` pour le retirer. */
export const inviteVoiceSchema = z.object({
  target: inviteTargetSchema,
  attachmentId: idSchema.nullable(),
});

export type InviteVoiceInput = z.infer<typeof inviteVoiceSchema>;
