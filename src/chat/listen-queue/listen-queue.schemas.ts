import { z } from 'zod';

/** Validation des entrées de la file d'écoute. */

const idSchema = z.string().min(1).max(64);

/** L'ami ou le groupe, tel que le voit l'utilisateur. */
const conversationRefSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('direct'), userId: idSchema }),
  z.object({ type: z.literal('group'), groupId: idSchema }),
]);

/** Où en est l'écoute d'un vocal ; `percent: 100` : écouté jusqu'au bout. */
export const voiceListenSchema = z.object({
  conversation: conversationRefSchema,
  messageId: idSchema,
  percent: z.number().int().min(0).max(100),
});

export type VoiceListenInput = z.infer<typeof voiceListenSchema>;
