/**
 * Sourdine d'un groupe, sans accès à la base — les mêmes règles côté client
 * (`chat-nextjs/src/features/social/lib/group-mute.ts`).
 *
 * Le mode calme fait taire toute l'application ; la sourdine, un seul groupe
 * trop bavard. Ses messages arrivent toujours (et se comptent), mais sans
 * notification, sans annonce ni sonnerie. Ce qui vous concerne en personne
 * passe quand même : une mention, une invitation à rejoindre l'appel, l'appel
 * prévu qui sonne à son heure.
 */

import type { GroupMute } from './social.types';

const HOUR_MS = 60 * 60 * 1000;

/** Les durées proposées ; `forever` : jusqu'à ce que le membre la lève. */
export const MUTE_DURATIONS = {
  '8h': 8 * HOUR_MS,
  '1w': 7 * 24 * HOUR_MS,
  forever: null,
} as const satisfies Record<string, number | null>;

export type MuteDuration = keyof typeof MUTE_DURATIONS;

/** Les durées acceptées par l'API (validation). */
export const MUTE_DURATION_IDS = Object.keys(MUTE_DURATIONS) as [
  MuteDuration,
  ...MuteDuration[],
];

/** La sourdine telle qu'elle est enregistrée pour un membre. */
export interface StoredMute {
  muted: boolean;
  /** Fin de la sourdine ; `null` : pour toujours. */
  mutedUntil: Date | null;
}

/** La sourdine à enregistrer pour cette durée, choisie à `now` ; `null` : la lever. */
export function muteFor(
  duration: MuteDuration | null,
  now = new Date(),
): StoredMute {
  if (duration === null) return { muted: false, mutedUntil: null };
  const length = MUTE_DURATIONS[duration];
  return {
    muted: true,
    mutedUntil: length === null ? null : new Date(now.getTime() + length),
  };
}

/** Le groupe est-il en sourdine à `now` ? Une sourdine échue ne compte plus. */
export function isMutedAt(mute: StoredMute, now = new Date()): boolean {
  return mute.muted && (mute.mutedUntil === null || mute.mutedUntil > now);
}

/** La sourdine telle que le membre la voit ; `null` si elle est levée ou échue. */
export function toGroupMute(
  mute: StoredMute,
  now = new Date(),
): GroupMute | null {
  if (!isMutedAt(mute, now)) return null;
  return { until: mute.mutedUntil?.toISOString() ?? null };
}
