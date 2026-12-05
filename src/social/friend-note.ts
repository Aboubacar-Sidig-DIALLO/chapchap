import type { StoredVoice } from './group-voices.service';
import type { FriendNote } from './social.types';

/** Colonnes vidées : la demande n'a plus de mot (acceptée, ou remplacée par une amitié). */
export const CLEARED_FRIEND_NOTE = {
  message: null,
  messageVoice: null,
  messageVoiceMs: null,
  messageVoiceWaveform: [] as number[],
};

/** Ce qu'on enregistre pour le mot d'une nouvelle demande. Le texte et le vocal ne cohabitent pas. */
export function friendNoteColumns(
  message: string | null,
  voice: StoredVoice | null,
) {
  return {
    message: voice ? null : message,
    messageVoice: voice?.file ?? null,
    messageVoiceMs: voice?.durationMs ?? null,
    messageVoiceWaveform: voice?.waveform ?? [],
  };
}

/** Le mot tel que la base le garde. Un texte gagne sur un vocal orphelin : jamais les deux. */
export function friendNoteView(row: {
  message: string | null;
  messageVoice: string | null;
  messageVoiceMs: number | null;
  messageVoiceWaveform: number[];
}): FriendNote {
  if (row.message) return { message: row.message, voice: null };
  if (!row.messageVoice || row.messageVoiceMs === null) {
    return { message: null, voice: null };
  }
  return {
    message: null,
    voice: {
      url: `/friend-notes/${row.messageVoice}`,
      durationMs: row.messageVoiceMs,
      waveform: row.messageVoiceWaveform,
    },
  };
}
