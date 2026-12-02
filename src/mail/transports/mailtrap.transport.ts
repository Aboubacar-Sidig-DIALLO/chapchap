import { MailtrapClient } from 'mailtrap';
import type { MailAddress, MailMessage, MailTransport } from '../mail.types';

interface MailtrapOptions {
  token: string;
  /** Boîte de test (Email Sandbox) : les emails y sont capturés, jamais remis. */
  sandboxId?: number;
}

/** Envoi par l'API de Mailtrap (Email Sending, ou Email Sandbox avec `sandboxId`). */
export function mailtrapTransport({
  token,
  sandboxId,
}: MailtrapOptions): MailTransport {
  const client = new MailtrapClient(
    sandboxId ? { token, sandbox: true, sandboxId } : { token },
  );

  return {
    name: sandboxId ? 'mailtrap-sandbox' : 'mailtrap',
    async send(message: MailMessage, from: MailAddress) {
      await client.send({
        from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        html: message.html,
        category: message.category,
      });
    },
  };
}
