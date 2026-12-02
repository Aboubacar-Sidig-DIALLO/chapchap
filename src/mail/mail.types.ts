/** Un destinataire ou un expéditeur. */
export interface MailAddress {
  email: string;
  name?: string;
}

/** Un email prêt à partir : toujours une version texte, et sa version HTML. */
export interface MailMessage {
  to: MailAddress;
  subject: string;
  text: string;
  html: string;
  /** Regroupe les envois dans les statistiques du fournisseur (« Vérification »). */
  category?: string;
}

/**
 * Un moyen d'envoyer des emails (API Mailtrap, serveur SMTP, console…). Le
 * reste de l'application ne connaît que cette interface : changer de
 * fournisseur ne touche qu'à la configuration (`mail.config.ts`).
 */
export interface MailTransport {
  /** Nom affiché dans les journaux (« mailtrap », « smtp »). */
  readonly name: string;
  send(message: MailMessage, from: MailAddress): Promise<void>;
}
