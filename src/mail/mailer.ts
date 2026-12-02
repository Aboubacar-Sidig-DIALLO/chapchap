import { Logger } from '@nestjs/common';
import { loadMailConfig, type MailConfig } from './mail.config';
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
};
