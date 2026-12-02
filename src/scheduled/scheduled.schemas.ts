import { z } from 'zod';
import { MAX_ATTACHMENTS_PER_MESSAGE } from '../attachments/attachments.constants';
import { MAX_MENTIONS_PER_MESSAGE } from '../chat/mentions';
import { MAX_MESSAGE_LENGTH } from '../chat/message-draft';
import {
  MAX_SCHEDULE_DELAY_MS,
  MIN_SCHEDULE_DELAY_MS,
  SCHEDULE_CLOCK_TOLERANCE_MS,
} from './scheduled.constants';

/** Même forme que les ids de message générés par le client. */
export const scheduledIdSchema = z.string().regex(/^[\w-]{1,64}$/);

/**
 * Demande d'envoi programmé. La forme est vérifiée ici ; les règles du
 * message lui-même (vue unique, pièces jointes, droits) sont celles d'un
 * envoi immédiat, appliquées ensuite par la passerelle.
 */
export const scheduleMessageSchema = z
  .object({
    id: scheduledIdSchema,
    // Borne grossière avant nettoyage des espaces ; la limite exacte vient ensuite.
    content: z
      .string()
      .max(MAX_MESSAGE_LENGTH * 2)
      .default(''),
    attachmentIds: z
      .array(z.string())
      .max(MAX_ATTACHMENTS_PER_MESSAGE)
      .default([]),
    viewOnce: z.boolean().default(false),
    important: z.boolean().default(false),
    replyTo: z
      .object({ messageId: z.string(), atMs: z.number().optional() })
      .strict()
      .optional(),
    mentions: z.array(z.string()).max(MAX_MENTIONS_PER_MESSAGE).default([]),
    scheduledAt: z.iso.datetime({ offset: true }).transform(Date.parse),
  })
  .strict();

export type ScheduleMessageInput = z.infer<typeof scheduleMessageSchema>;

/**
 * L'heure choisie est-elle dans la fenêtre permise (entre une minute et sept
 * jours) ? Renvoie la raison du refus, ou `null`.
 */
export function scheduleTimeError(
  scheduledAt: number,
  now = Date.now(),
): string | null {
  const delay = scheduledAt - now;
  if (delay < MIN_SCHEDULE_DELAY_MS - SCHEDULE_CLOCK_TOLERANCE_MS) {
    return 'Choisissez une heure au moins une minute plus tard';
  }
  if (delay > MAX_SCHEDULE_DELAY_MS + SCHEDULE_CLOCK_TOLERANCE_MS) {
    return 'Choisissez une heure dans les 7 prochains jours';
  }
  return null;
}
