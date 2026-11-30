import { z } from 'zod';
import { MAX_MESSAGE_LENGTH } from '../chat/message-draft';
import { idSchema } from '../social/social.schemas';
import { BROADCAST_MAX_RECIPIENTS } from './broadcast.constants';

/** Qui reçoit l'annonce, et sous quel id (le même pour un nouvel essai). */
const broadcastTargetSchema = z.object({
  /** Fixé par le client : un renvoi (réponse perdue) ne le fait pas partir deux fois. */
  id: idSchema,
  friendIds: z
    .array(idSchema, { error: 'Choisissez au moins un ami' })
    .min(1, 'Choisissez au moins un ami')
    .max(
      BROADCAST_MAX_RECIPIENTS,
      `${BROADCAST_MAX_RECIPIENTS} amis au plus à la fois`,
    )
    .transform((ids) => [...new Set(ids)]),
});

/** Un vocal déjà envoyé (`POST /attachments`), à faire partir chez plusieurs amis. */
export const voiceBroadcastSchema = broadcastTargetSchema.extend({
  attachmentId: idSchema,
});

export type VoiceBroadcastInput = z.infer<typeof voiceBroadcastSchema>;

/** Un message écrit, à faire partir chez plusieurs amis. */
export const textBroadcastSchema = broadcastTargetSchema.extend({
  content: z
    .string({ error: 'Écrivez votre message' })
    .trim()
    .min(1, 'Écrivez votre message')
    .max(MAX_MESSAGE_LENGTH, 'Message trop long'),
});

export type TextBroadcastInput = z.infer<typeof textBroadcastSchema>;
