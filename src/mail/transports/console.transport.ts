import { Logger } from '@nestjs/common';
import type { MailMessage, MailTransport } from '../mail.types';

/**
 * Développement sans fournisseur : rien ne part, l'email (code de
 * vérification compris) est écrit dans les journaux du serveur.
 */
export function consoleTransport(): MailTransport {
  const logger = new Logger('Mail');
  return {
    name: 'console',
    send(message: MailMessage) {
      logger.log(
        `\n→ ${message.to.email}\nObjet : ${message.subject}\n\n${message.text}\n`,
      );
      return Promise.resolve();
    },
  };
}
