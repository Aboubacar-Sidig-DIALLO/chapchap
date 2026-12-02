import { z } from 'zod';

/**
 * Configuration de l'envoi d'emails, lue dans l'environnement (`.env`) :
 *
 * - `MAIL_TRANSPORT=mailtrap` : API d'envoi de Mailtrap (`MAILTRAP_TOKEN`,
 *   et `MAILTRAP_SANDBOX_ID` pour envoyer dans une boîte de test) ;
 * - `MAIL_TRANSPORT=smtp` : n'importe quel serveur SMTP (Mailtrap, Brevo,
 *   Postmark, Amazon SES, Gmail…) ;
 * - `MAIL_TRANSPORT=console` (par défaut hors production) : rien ne part,
 *   l'email est écrit dans les journaux du serveur.
 *
 * Une configuration incomplète arrête le démarrage, avec le nom de la
 * variable en cause : mieux vaut cela qu'un code de vérification qui
 * n'arrive jamais.
 */
const sender = {
  MAIL_FROM_EMAIL: z.email(),
  MAIL_FROM_NAME: z.string().trim().min(1).default('Chat'),
  /**
   * Plafonds de toute l'application, garde-fou du budget : au-delà, plus
   * aucun email ne part jusqu'à ce que la fenêtre se libère (`mail-quota.ts`).
   */
  MAIL_HOURLY_LIMIT: z.coerce.number().int().positive().default(200),
  MAIL_DAILY_LIMIT: z.coerce.number().int().positive().default(1000),
};

const mailEnvSchema = z.discriminatedUnion('MAIL_TRANSPORT', [
  z.object({ MAIL_TRANSPORT: z.literal('console'), ...sender }),
  z.object({
    MAIL_TRANSPORT: z.literal('mailtrap'),
    ...sender,
    MAILTRAP_TOKEN: z.string().trim().min(1),
    MAILTRAP_SANDBOX_ID: z.coerce.number().int().positive().optional(),
  }),
  z.object({
    MAIL_TRANSPORT: z.literal('smtp'),
    ...sender,
    SMTP_HOST: z.string().trim().min(1),
    SMTP_PORT: z.coerce.number().int().positive().default(587),
    /** `true` pour le port 465 (TLS direct) ; sinon STARTTLS est exigé. */
    SMTP_SECURE: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    SMTP_USER: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),
  }),
]);

export type MailConfig = z.infer<typeof mailEnvSchema>;

/** Variables vides (`FOO=""`) traitées comme absentes. */
function definedOnly(env: NodeJS.ProcessEnv) {
  return Object.fromEntries(
    Object.entries(env).filter(
      ([, value]) => value !== undefined && value !== '',
    ),
  );
}

export function loadMailConfig(env = process.env): MailConfig {
  const values = definedOnly(env);
  const isProduction = env.NODE_ENV === 'production';
  const parsed = mailEnvSchema.safeParse({
    // En production, un fournisseur doit être choisi explicitement.
    MAIL_TRANSPORT: isProduction ? undefined : 'console',
    MAIL_FROM_EMAIL: isProduction ? undefined : 'no-reply@localhost.test',
    ...values,
  });
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map(
        (issue) =>
          `${issue.path.join('.') || 'MAIL_TRANSPORT'} : ${issue.message}`,
      )
      .join(' ; ');
    throw new Error(`Configuration email invalide — ${problems}`);
  }
  return parsed.data;
}
