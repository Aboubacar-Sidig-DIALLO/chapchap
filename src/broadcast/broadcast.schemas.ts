import { z } from 'zod';
import { idSchema } from '../social/social.schemas';
import { BROADCAST_MAX_RECIPIENTS } from './broadcast.constants';

/** Un vocal déjà envoyé (`POST /attachments`), à faire partir chez plusieurs amis. */
export const voiceBroadcastSchema = z.object({
  /** Fixé par le client : un renvoi (réponse perdue) ne le fait pas partir deux fois. */
  id: idSchema,
  attachmentId: idSchema,
  friendIds: z
    .array(idSchema, { error: 'Choisissez au moins un ami' })
    .min(1, 'Choisissez au moins un ami')
    .max(
      BROADCAST_MAX_RECIPIENTS,
      `${BROADCAST_MAX_RECIPIENTS} amis au plus à la fois`,
    )
    .transform((ids) => [...new Set(ids)]),
});

export type VoiceBroadcastInput = z.infer<typeof voiceBroadcastSchema>;
