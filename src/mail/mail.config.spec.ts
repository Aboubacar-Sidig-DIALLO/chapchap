import { loadMailConfig } from './mail.config';

describe('configuration de l’envoi d’emails', () => {
  it('écrit les emails dans les journaux par défaut, en développement', () => {
    expect(loadMailConfig({ NODE_ENV: 'development' })).toMatchObject({
      MAIL_TRANSPORT: 'console',
    });
  });

  it('exige un fournisseur choisi explicitement en production', () => {
    expect(() => loadMailConfig({ NODE_ENV: 'production' })).toThrow(
      /Configuration email invalide/,
    );
  });

  it('lit Mailtrap, et refuse un jeton vide', () => {
    expect(
      loadMailConfig({
        MAIL_TRANSPORT: 'mailtrap',
        MAIL_FROM_EMAIL: 'hello@demomailtrap.co',
        MAILTRAP_TOKEN: 'abc',
      }),
    ).toMatchObject({ MAIL_TRANSPORT: 'mailtrap', MAILTRAP_TOKEN: 'abc' });
    expect(() =>
      loadMailConfig({
        MAIL_TRANSPORT: 'mailtrap',
        MAIL_FROM_EMAIL: 'hello@demomailtrap.co',
        MAILTRAP_TOKEN: '',
      }),
    ).toThrow(/MAILTRAP_TOKEN/);
  });

  it('lit un serveur SMTP quelconque, STARTTLS par défaut', () => {
    expect(
      loadMailConfig({
        MAIL_TRANSPORT: 'smtp',
        MAIL_FROM_EMAIL: 'no-reply@exemple.fr',
        SMTP_HOST: 'smtp.exemple.fr',
      }),
    ).toMatchObject({ SMTP_PORT: 587, SMTP_SECURE: false });
  });
});
