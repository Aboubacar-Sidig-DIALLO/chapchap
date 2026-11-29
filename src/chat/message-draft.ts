import { MAX_ATTACHMENTS_PER_MESSAGE } from '../attachments/attachments.constants';
import type { Attachment } from '../attachments/attachment.types';

export const MAX_MESSAGE_LENGTH = 2000;

/** Ce que le client propose d'envoyer, tel quel (rien n'est encore vérifié). */
export interface RawMessageDraft {
  content?: unknown;
  attachmentIds?: unknown;
  viewOnce?: unknown;
}

/** Un message prêt à partir : texte nettoyé, pièces jointes résolues. */
export interface MessageDraft {
  content: string;
  attachments: Attachment[];
  viewOnce: boolean;
}

export type DraftParsing =
  ({ ok: true } & MessageDraft) | { ok: false; error: string };

/**
 * Les règles d'un message, communes à l'envoi immédiat et à l'envoi
 * programmé : longueur, vue unique (pièces jointes seules), nombre et
 * existence des pièces jointes, et jamais de message vide.
 */
export function parseMessageDraft(
  raw: RawMessageDraft,
  resolve: (ids: unknown[]) => Attachment[] | null,
): DraftParsing {
  const content = typeof raw.content === 'string' ? raw.content.trim() : '';
  const attachmentIds = Array.isArray(raw.attachmentIds)
    ? (raw.attachmentIds as unknown[])
    : [];
  const viewOnce = raw.viewOnce === true;

  if (content.length > MAX_MESSAGE_LENGTH) {
    return { ok: false, error: 'Message trop long' };
  }
  if (viewOnce && (content || attachmentIds.length === 0)) {
    return {
      ok: false,
      error: 'Un message à vue unique ne contient que des pièces jointes',
    };
  }
  if (attachmentIds.length > MAX_ATTACHMENTS_PER_MESSAGE) {
    return { ok: false, error: 'Trop de pièces jointes' };
  }

  const attachments = resolve(attachmentIds);
  if (!attachments) {
    return { ok: false, error: 'Pièce jointe introuvable ou expirée' };
  }
  if (!content && attachments.length === 0) {
    return { ok: false, error: 'Message vide' };
  }
  return { ok: true, content, attachments, viewOnce };
}
