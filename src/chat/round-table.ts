import type { Attachment } from '../attachments/attachment.types';
import type { ChatUser, RoundTable, RoundTableAnswer } from './chat.types';

/**
 * Tour de table vocal (groupes) : un membre pose une question au groupe —
 * écrite ou dite d'un vocal (« Ta meilleure nouvelle de la semaine ? ») —,
 * chacun y répond d'un vocal ou par écrit (2 minutes au plus pour un vocal), et
 * l'on ne découvre les réponses des autres qu'après avoir répondu soi-même —
 * l'auteur de la question compris. Comme le reste, tout disparaît avec le
 * message, une heure après avoir été vu.
 *
 * Les fichiers des réponses ne figurent jamais dans le message diffusé : le
 * serveur les garde à part, et ne les ajoute qu'à la vue de qui a répondu
 * (`roundTableFor`).
 */

/** Une question écrite tient en une ligne. */
export const ROUND_TABLE_QUESTION_MAX_LENGTH = 120;

/**
 * Un vocal de tour de table (question ou réponse) tient en 2 minutes : on
 * fait le tour de tout le monde, chacun garde le rythme.
 */
export const ROUND_TABLE_VOICE_MAX_MS = 2 * 60 * 1000;

/** `null` si le vocal tient dans la durée d'un tour de table ; sinon, l'erreur à afficher. */
export function voiceLengthError(voice: Attachment): string | null {
  return (voice.voice?.durationMs ?? 0) > ROUND_TABLE_VOICE_MAX_MS
    ? 'Un vocal de tour de table dure 2 minutes au plus'
    : null;
}

/** Un tour de table demandé à l'envoi, et sa question écrite (`null` : le vocal suffit). */
export interface RoundTableRequest {
  question: string | null;
}

export type RoundTableParsing =
  | { ok: true; roundTable: RoundTableRequest | null }
  | { ok: false; error: string };

/**
 * Ce que le client demande : rien (message ordinaire), `true`, ou
 * `{ question }`. La question est nettoyée (espaces, longueur).
 */
export function parseRoundTableRequest(raw: unknown): RoundTableParsing {
  if (raw === undefined || raw === null || raw === false) {
    return { ok: true, roundTable: null };
  }
  if (raw === true) return { ok: true, roundTable: { question: null } };
  if (typeof raw !== 'object') {
    return { ok: false, error: 'Tour de table invalide' };
  }

  const { question } = raw as Record<string, unknown>;
  if (
    question !== undefined &&
    question !== null &&
    typeof question !== 'string'
  ) {
    return { ok: false, error: 'Tour de table invalide' };
  }
  const text = (question ?? '').replace(/\s+/g, ' ').trim();
  if (text.length > ROUND_TABLE_QUESTION_MAX_LENGTH) {
    return {
      ok: false,
      error: `La question tient en ${ROUND_TABLE_QUESTION_MAX_LENGTH} caractères au plus`,
    };
  }
  return { ok: true, roundTable: { question: text || null } };
}

/** Une réponse écrite tient en quelques phrases. */
export const ROUND_TABLE_ANSWER_MAX_LENGTH = 500;

/** Le contenu d'une réponse, gardé par le serveur : un vocal, ou un texte. */
export type RoundTableReply = { voice: Attachment } | { text: string };

export type ReplyParsing =
  { ok: true; reply: RoundTableReply } | { ok: false; error: string };

/**
 * La réponse proposée par le client : un vocal déjà envoyé
 * (`attachmentId`), ou un texte — l'un ou l'autre, jamais les deux.
 */
export function parseRoundTableReply(
  payload: { attachmentId?: unknown; text?: unknown },
  resolve: (ids: unknown[]) => Attachment[] | null,
): ReplyParsing {
  const { attachmentId, text } = payload;
  if ((attachmentId === undefined) === (text === undefined)) {
    return { ok: false, error: 'Répondez d’un vocal ou par écrit' };
  }

  if (text !== undefined) {
    const content = typeof text === 'string' ? text.trim() : '';
    if (!content) return { ok: false, error: 'Votre réponse est vide' };
    if (content.length > ROUND_TABLE_ANSWER_MAX_LENGTH) {
      return {
        ok: false,
        error: `Une réponse tient en ${ROUND_TABLE_ANSWER_MAX_LENGTH} caractères au plus`,
      };
    }
    return { ok: true, reply: { text: content } };
  }

  const [voice] =
    typeof attachmentId === 'string' ? (resolve([attachmentId]) ?? []) : [];
  if (!voice?.voice) {
    return { ok: false, error: 'Vocal introuvable ou expiré' };
  }
  const tooLong = voiceLengthError(voice);
  if (tooLong) return { ok: false, error: tooLong };
  return { ok: true, reply: { voice } };
}

export function hasAnswered(roundTable: RoundTable, userId: string): boolean {
  return roundTable.answers.some((answer) => answer.user.id === userId);
}

/** La réponse telle que tous la voient : qui, quand, son genre — jamais son contenu. */
export function toAnswer(
  user: ChatUser,
  reply: RoundTableReply,
  answeredAt: string,
): RoundTableAnswer {
  if ('text' in reply) return { user, answeredAt, kind: 'text' };
  return {
    user,
    answeredAt,
    kind: 'voice',
    durationMs: reply.voice.voice?.durationMs ?? 0,
    waveform: reply.voice.voice?.waveform ?? [],
  };
}

/**
 * Le tour de table tel que le voit `viewerId` : le contenu des réponses
 * (`replies`, par auteur) seulement s'il a répondu lui-même.
 */
export function roundTableFor(
  roundTable: RoundTable,
  viewerId: string,
  replies: ReadonlyMap<string, RoundTableReply> | undefined,
): RoundTable {
  if (!replies || !hasAnswered(roundTable, viewerId)) return roundTable;
  return {
    ...roundTable,
    answers: roundTable.answers.map((answer) => {
      const reply = replies.get(answer.user.id);
      return reply ? { ...answer, ...reply } : answer;
    }),
  };
}
