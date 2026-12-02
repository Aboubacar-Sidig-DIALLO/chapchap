import { createHmac } from 'node:crypto';
import { prisma } from '../database/prisma';
import type { Prisma } from '../generated/prisma/client';
import {
  decideMailQuota,
  type MailQuotaLimits,
  type QuotaDecision,
  type WindowStats,
} from './mail-quota.policy';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/**
 * Verrou PostgreSQL des réservations d'envoi : une à la fois, pour que deux
 * demandes simultanées ne passent pas toutes deux sous un plafond. Quelques
 * milliers d'emails par jour au plus : l'attente est imperceptible.
 */
const QUOTA_LOCK_KEY = 74_521_903;

/** Qui demande l'envoi : le destinataire, et l'adresse IP de la requête. */
export interface QuotaSubject {
  recipient: string;
  ip: string | null;
}

/**
 * Plafonds d'envoi d'emails, tenus en base (partagés entre instances,
 * conservés au redémarrage). Ni adresse ni IP en clair : leurs empreintes,
 * liées au secret du serveur. Les envois de plus de 24 h sont effacés.
 */
export function createMailQuota(limits: MailQuotaLimits, secret: string) {
  const fingerprint = (value: string) =>
    createHmac('sha256', secret).update(value).digest('hex');

  async function windowStats(
    tx: Prisma.TransactionClient,
    where: Prisma.EmailSendWhereInput,
    since: Date,
  ): Promise<WindowStats> {
    const result = await tx.emailSend.aggregate({
      where: { ...where, createdAt: { gte: since } },
      _count: { _all: true },
      _min: { createdAt: true },
    });
    return { count: result._count._all, oldest: result._min.createdAt };
  }

  return {
    /**
     * Réserve un envoi s'il passe sous tous les plafonds (et le compte
     * aussitôt) ; sinon, dit combien de temps attendre.
     */
    reserve({ recipient, ip }: QuotaSubject): Promise<QuotaDecision> {
      const recipientHash = fingerprint(recipient.trim().toLowerCase());
      const ipHash = ip ? fingerprint(ip) : null;

      return prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${QUOTA_LOCK_KEY})`;
        const now = new Date();
        const hourAgo = new Date(now.getTime() - HOUR_MS);
        const dayAgo = new Date(now.getTime() - DAY_MS);
        await tx.emailSend.deleteMany({ where: { createdAt: { lt: dayAgo } } });

        const [recipientSends, ipHour, ipDay, globalHour, globalDay] =
          await Promise.all([
            tx.emailSend.findMany({
              where: { recipientHash, createdAt: { gte: dayAgo } },
              select: { createdAt: true },
              orderBy: { createdAt: 'asc' },
            }),
            ipHash ? windowStats(tx, { ipHash }, hourAgo) : null,
            ipHash ? windowStats(tx, { ipHash }, dayAgo) : null,
            windowStats(tx, {}, hourAgo),
            windowStats(tx, {}, dayAgo),
          ]);

        const decision = decideMailQuota(
          {
            recipient: recipientSends.map((send) => send.createdAt),
            ipHour,
            ipDay,
            globalHour,
            globalDay,
          },
          limits,
          now,
        );
        if (decision.allowed) {
          await tx.emailSend.create({
            data: { recipientHash, ipHash, createdAt: now },
          });
        }
        return decision;
      });
    },
  };
}
