import { z } from 'zod';
import { idSchema } from '../../social/social.schemas';
import { MAX_CALL_INVITEES } from './call-invitees.constants';

/**
 * Lancer un appel à plusieurs amis d’un coup, sans conversation ni groupe :
 * au moins deux, au plus la capacité d’invités d’un appel élargi.
 */
export const startAdhocCallSchema = z
  .object({
    friendIds: z
      .array(idSchema)
      .min(2, 'Choisissez au moins deux amis')
      .max(MAX_CALL_INVITEES, `Au plus ${MAX_CALL_INVITEES} amis à la fois`),
  })
  .strict();

export type StartAdhocCallInput = z.infer<typeof startAdhocCallSchema>;
