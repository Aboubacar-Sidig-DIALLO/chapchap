import { Logger } from '@nestjs/common';
import { loadMailConfig, type MailConfig } from './mail.config';
import { createMailQuota, type QuotaSubject } from './mail-quota';
import { DEFAULT_QUOTA_LIMITS, type QuotaDecision } from './mail-quota.policy';
import type { MailAddress, MailMessage, MailTransport } from './mail.types';
import { consoleTransport } from './transports/console.transport';
import { mailtrapTransport } from './transports/mailtrap.transport';
import { smtpTransport } from './transports/smtp.transport';

/** Le transport choisi par la configuration : seul endroit qui les connaît tous. */
function createTransport(config: MailConfig): MailTransport {
  switch (config.MAIL_TRANSPORT) {
    case 'mailtrap':
      return mailtrapTransport({
        token: config.MAILTRAP_TOKEN,
        sandboxId: config.MAILTRAP_SANDBOX_ID,
      });
    case 'smtp':
      return smtpTransport({
        host: config.SMTP_HOST,
        port: config.SMTP_PORT,
        secure: config.SMTP_SECURE,
        user: config.SMTP_USER,
        password: config.SMTP_PASSWORD,
      });
    case 'console':
      return consoleTransport();
  }
}

const logger = new Logger('Mail');
// Lue au démarrage : une configuration incomplète l'arrête aussitôt.
const config = loadMailConfig();
const transport = createTransport(config);
const from: MailAddress = {
  email: config.MAIL_FROM_EMAIL,
  name: config.MAIL_FROM_NAME,
};
logger.log(`Emails envoyés par « ${transport.name} », de ${from.email}`);

const quota = createMailQuota(
  {
    ...DEFAULT_QUOTA_LIMITS,
    globalPerHour: config.MAIL_HOURLY_LIMIT,
    globalPerDay: config.MAIL_DAILY_LIMIT,
  },
  process.env.BETTER_AUTH_SECRET ?? 'mail-quota',
);

/** Plafond global atteint : à signaler, sans inonder les journaux (une fois par minute). */
let lastGlobalAlertAt = 0;
function reportBlocked(decision: Extract<QuotaDecision, { allowed: false }>) {
  if (decision.reason !== 'global') return;
  if (Date.now() - lastGlobalAlertAt < 60_000) return;
  lastGlobalAlertAt = Date.now();
  logger.error(
    `Plafond global d'emails atteint (MAIL_HOURLY_LIMIT / MAIL_DAILY_LIMIT) : envois suspendus ${decision.retryIn} s. Attaque probable, ou plafond à relever.`,
  );
}

/**
 * Envoi d'emails de l'application. Un échec est journalisé (sans le contenu,
 * qui peut porter un code), jamais propagé : il ne doit ni faire échouer la
 * requête en cours, ni trahir par sa durée l'existence d'un compte.
 */
export const mailer = {
  async send(message: MailMessage): Promise<void> {
    try {
      await transport.send(message, from);
    } catch (error) {
      logger.error(
        `Échec de l'envoi « ${message.category ?? message.subject} » (${transport.name})`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  },

  /** Envoie sans faire attendre la réponse HTTP. */
  sendInBackground(message: MailMessage): void {
    void mailer.send(message);
  },

  /**
   * Seule porte des emails déclenchés par un visiteur (codes, alertes) :
   * l'envoi n'a lieu que sous les plafonds (destinataire, adresse IP,
   * total de l'application), et part sans faire attendre la réponse.
   *
   * `message` nul : l'envoi est compté sans rien envoyer (demande leurre,
   * qui doit se comporter exactement comme une vraie).
   */
  async sendWithinQuota(
    message: MailMessage | null,
    subject: QuotaSubject,
  ): Promise<QuotaDecision> {
    const decision = await quota.reserve(subject);
    if (!decision.allowed) reportBlocked(decision);
    else if (message) mailer.sendInBackground(message);
    return decision;
  },
};
