import { createTransport } from 'nodemailer';
import type { MailAddress, MailMessage, MailTransport } from '../mail.types';

interface SmtpOptions {
  host: string;
  port: number;
  /** TLS dès la connexion (port 465) ; sinon STARTTLS, exigé. */
  secure: boolean;
  user?: string;
  password?: string;
}

function formatAddress({ email, name }: MailAddress) {
  return name ? { address: email, name } : email;
}

/** Envoi par un serveur SMTP quelconque : changer de fournisseur = changer d'hôte. */
export function smtpTransport({
  host,
  port,
  secure,
  user,
  password,
}: SmtpOptions): MailTransport {
  const transporter = createTransport({
    host,
    port,
    secure,
    // Jamais d'identifiants en clair : sans TLS direct, STARTTLS est obligatoire.
    requireTLS: !secure,
    auth: user ? { user, pass: password } : undefined,
  });

  return {
    name: 'smtp',
    async send(message: MailMessage, from: MailAddress) {
      await transporter.sendMail({
        from: formatAddress(from),
        to: formatAddress(message.to),
        subject: message.subject,
        text: message.text,
        html: message.html,
      });
    },
  };
}
