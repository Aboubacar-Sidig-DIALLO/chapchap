const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Plafonds d'envoi. Seuls les plafonds globaux se règlent (`mail.config.ts`). */
export interface MailQuotaLimits {
  /**
   * Attente imposée avant l'email suivant à une même adresse, selon le
   * nombre d'emails qu'elle a déjà reçus en 24 h : de plus en plus longue.
   */
  recipientBackoffSeconds: readonly number[];
  recipientPerDay: number;
  ipPerHour: number;
  ipPerDay: number;
  globalPerHour: number;
  globalPerDay: number;
}

export const DEFAULT_QUOTA_LIMITS: Omit<
  MailQuotaLimits,
  'globalPerHour' | 'globalPerDay'
> = {
  recipientBackoffSeconds: [30, 60, 120, 300, 900],
  recipientPerDay: 8,
  ipPerHour: 10,
  ipPerDay: 30,
};

/** Envois récents dans une fenêtre : leur nombre, et le plus ancien. */
export interface WindowStats {
  count: number;
  oldest: Date | null;
}

/** Ce qui a été envoyé ces dernières 24 h, vu depuis cette demande. */
export interface SendHistory {
  /** Envois à ce destinataire, du plus ancien au plus récent. */
  recipient: Date[];
  /** `null` : adresse IP inconnue (appel interne). */
  ipHour: WindowStats | null;
  ipDay: WindowStats | null;
  globalHour: WindowStats;
  globalDay: WindowStats;
}

/** Qui bloque l'envoi : utile aux journaux, jamais montré tel quel. */
export type QuotaReason = 'recipient' | 'ip' | 'global';

export type QuotaDecision =
  | {
      allowed: true;
      /** Secondes avant qu'un nouvel email à ce destinataire soit possible. */
      nextIn: number;
    }
  | { allowed: false; reason: QuotaReason; retryIn: number };

const seconds = (ms: number) => Math.max(1, Math.ceil(ms / 1000));

/** Une fenêtre pleine se libère quand son plus ancien envoi en sort. */
function windowWait(
  stats: WindowStats | null,
  limit: number,
  windowMs: number,
  now: Date,
): number {
  if (!stats || stats.count < limit) return 0;
  const oldest = stats.oldest?.getTime() ?? now.getTime();
  return seconds(oldest + windowMs - now.getTime());
}

function recipientWait(sent: Date[], limits: MailQuotaLimits, now: Date) {
  if (sent.length === 0) return 0;
  if (sent.length >= limits.recipientPerDay) {
    return seconds(sent[0].getTime() + DAY_MS - now.getTime());
  }
  const backoff = limits.recipientBackoffSeconds;
  const wait = backoff[Math.min(sent.length - 1, backoff.length - 1)] * 1000;
  const elapsed = now.getTime() - sent[sent.length - 1].getTime();
  return elapsed < wait ? seconds(wait - elapsed) : 0;
}

/** Ce qu'il faudrait attendre maintenant, et à cause de qui (0 : rien). */
function waitFor(
  history: SendHistory,
  limits: MailQuotaLimits,
  now: Date,
): { wait: number; reason: QuotaReason } {
  const waits: [number, QuotaReason][] = [
    [
      windowWait(history.globalHour, limits.globalPerHour, HOUR_MS, now),
      'global',
    ],
    [windowWait(history.globalDay, limits.globalPerDay, DAY_MS, now), 'global'],
    [windowWait(history.ipHour, limits.ipPerHour, HOUR_MS, now), 'ip'],
    [windowWait(history.ipDay, limits.ipPerDay, DAY_MS, now), 'ip'],
    [recipientWait(history.recipient, limits, now), 'recipient'],
  ];
  const [wait, reason] = waits.reduce((longest, entry) =>
    entry[0] > longest[0] ? entry : longest,
  );
  return { wait, reason };
}

function withSend(stats: WindowStats | null, now: Date): WindowStats | null {
  return stats && { count: stats.count + 1, oldest: stats.oldest ?? now };
}

/**
 * Peut-on envoyer un email maintenant ? Chaque plafond est vérifié : le
 * destinataire (attente progressive, plafond quotidien), l'adresse IP de la
 * demande, et le total de l'application — garde-fou du budget, quoi qu'il
 * arrive. Si oui, dit aussi combien de temps attendre avant le suivant.
 */
export function decideMailQuota(
  history: SendHistory,
  limits: MailQuotaLimits,
  now: Date,
): QuotaDecision {
  const blocked = waitFor(history, limits, now);
  if (blocked.wait > 0) {
    return { allowed: false, reason: blocked.reason, retryIn: blocked.wait };
  }
  // L'envoi compté, que faudra-t-il attendre pour ce destinataire ?
  const after: SendHistory = {
    recipient: [...history.recipient, now],
    ipHour: withSend(history.ipHour, now),
    ipDay: withSend(history.ipDay, now),
    globalHour: withSend(history.globalHour, now)!,
    globalDay: withSend(history.globalDay, now)!,
  };
  return { allowed: true, nextIn: waitFor(after, limits, now).wait };
}
