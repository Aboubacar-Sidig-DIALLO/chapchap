import { MAX_ATTACHMENTS_PER_MESSAGE } from '../attachments/attachments.constants';
import type { Attachment } from '../attachments/attachment.types';
import {
  parseRoundTableRequest,
  type RoundTableRequest,
  voiceLengthError,
} from './round-table';

export const MAX_MESSAGE_LENGTH = 2000;

/** Ce que le client propose d'envoyer, tel quel (rien n'est encore vérifié). */
export interface RawMessageDraft {
  content?: unknown;
  attachmentIds?: unknown;
  viewOnce?: unknown;
  important?: unknown;
  together?: unknown;
  roundTable?: unknown;
}

/** Un message prêt à partir : texte nettoyé, pièces jointes résolues. */
export interface MessageDraft {
  content: string;
  attachments: Attachment[];
  viewOnce: boolean;
  /** Marqué important (un texte ou un vocal). */
  important: boolean;
  /** Vocal à écouter ensemble : scellé jusqu’à ce que son auteur le lance pour tous. */
  together: boolean;
  /** Tour de table : le vocal est une question posée au groupe (`null` : message ordinaire). */
  roundTable: RoundTableRequest | null;
}

export type DraftParsing =
  ({ ok: true } & MessageDraft) | { ok: false; error: string };

/**
 * Les règles d'un message, communes à l'envoi immédiat et à l'envoi
 * programmé : longueur, vue unique (un texte ou des pièces jointes), « important »
 * (un texte ou un vocal, jamais à vue unique), écoute ensemble (un vocal seul,
 * jamais à vue unique), nombre et existence des pièces jointes, et jamais de
 * message vide.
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
  const important = raw.important === true;
  const together = raw.together === true;

  if (content.length > MAX_MESSAGE_LENGTH) {
    return { ok: false, error: 'Message trop long' };
  }
  // Un texte ou des pièces jointes, jamais les deux : ils ne s'ouvrent pas de la même façon.
  if (viewOnce && Boolean(content) === attachmentIds.length > 0) {
    return {
      ok: false,
      error:
        'Un message à vue unique contient un texte ou des pièces jointes, pas les deux',
    };
  }
  if (attachmentIds.length > MAX_ATTACHMENTS_PER_MESSAGE) {
    return { ok: false, error: 'Trop de pièces jointes' };
  }

  const attachments = resolve(attachmentIds);
  if (!attachments) {
    return { ok: false, error: 'Pièce jointe introuvable ou expirée' };
  }
  const round = parseRoundTableRequest(raw.roundTable);
  if (!round.ok) return round;
  const { roundTable } = round;
  // Un tour de table peut ne tenir qu'en sa question écrite.
  if (!content && attachments.length === 0 && !roundTable?.question) {
    return { ok: false, error: 'Message vide' };
  }
  if (
    important &&
    (viewOnce || (!content && !attachments.some((item) => item.voice)))
  ) {
    return {
      ok: false,
      error:
        'Seuls un texte ou un vocal (hors vue unique) peuvent être marqués importants',
    };
  }
  const isSingleVoice =
    !content && attachments.length === 1 && Boolean(attachments[0].voice);
  if (together && (viewOnce || !isSingleVoice)) {
    return {
      ok: false,
      error: 'Seul un vocal, seul et sans vue unique, s’écoute ensemble',
    };
  }
  // La question d'un tour de table : écrite (`roundTable.question`) ou dite
  // (un vocal seul) — l'une ou l'autre, jamais d'autre texte ni d'autre option.
  if (roundTable) {
    const isWritten = roundTable.question !== null && attachments.length === 0;
    const isSpoken = roundTable.question === null && isSingleVoice;
    if (
      viewOnce ||
      together ||
      important ||
      content ||
      !(isWritten || isSpoken)
    ) {
      return {
        ok: false,
        error:
          'Un tour de table se lance d’une question, écrite ou dite, sans autre option',
      };
    }
    const tooLong = isSpoken ? voiceLengthError(attachments[0]) : null;
    if (tooLong) return { ok: false, error: tooLong };
  }
  return {
    ok: true,
    content,
    attachments,
    viewOnce,
    important,
    together,
    roundTable,
  };
}
