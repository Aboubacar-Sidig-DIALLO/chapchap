import type { MailMessage } from '../mail.types';
import { APP_NAME, escapeHtml, renderLayout } from './layout';

const NOT_YOU =
  "Vous n'êtes pas à l'origine de cette demande ? Ignorez cet email : rien ne change sans ce code.";

/** Code à 6 chiffres qui prouve que l'adresse est bien la sienne. */
export function verificationCodeEmail({
  email,
  code,
  expiresInMinutes,
}: {
  email: string;
  code: string;
  expiresInMinutes: number;
}): MailMessage {
  const title = 'Votre code de vérification';
  const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
  return {
    to: { email },
    subject: `${spaced} — votre code ${APP_NAME}`,
    category: 'Vérification de l’adresse',
    text: [
      `Votre code de vérification ${APP_NAME} : ${code}`,
      '',
      `Saisissez-le dans l'application pour confirmer votre adresse. Il expire dans ${expiresInMinutes} minutes.`,
      '',
      NOT_YOU,
    ].join('\n'),
    html: renderLayout({
      preheader: `Votre code : ${code}. Il expire dans ${expiresInMinutes} minutes.`,
      title,
      body: `Saisissez ce code dans l'application pour confirmer votre adresse :
        <div style="margin:20px 0 8px;font-size:34px;font-weight:700;letter-spacing:8px;color:#18181b;font-family:'SF Mono',Menlo,Consolas,monospace">${escapeHtml(code)}</div>
        <span style="font-size:13px;color:#71717a">Il expire dans ${expiresInMinutes} minutes. Ne le communiquez à personne.</span>`,
      footnote: escapeHtml(NOT_YOU),
    }),
  };
}

/**
 * Connexion depuis un appareil inconnu : le mot de passe était juste, ce
 * code prouve que c'est bien le titulaire. S'il n'y est pour rien, quelqu'un
 * connaît son mot de passe : on le lui dit franchement.
 */
export function signInCodeEmail({
  email,
  name,
  code,
  device,
  location,
  expiresInMinutes,
}: {
  email: string;
  name: string;
  code: string;
  device: string;
  location: string | null;
  expiresInMinutes: number;
}): MailMessage {
  const title = 'Votre code de connexion';
  const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
  const from = location ? `${device} · ${location}` : device;
  const warning =
    "Ce n'est pas vous ? Quelqu'un connaît votre mot de passe : ne communiquez pas ce code, et changez votre mot de passe depuis votre profil.";

  return {
    to: { email, name },
    subject: `${spaced} — votre code de connexion ${APP_NAME}`,
    category: 'Connexion depuis un nouvel appareil',
    text: [
      `Bonjour ${name},`,
      '',
      `Une connexion à votre compte est en cours depuis un appareil inconnu : ${from}.`,
      `Votre code : ${code} (valable ${expiresInMinutes} minutes).`,
      '',
      warning,
    ].join('\n'),
    html: renderLayout({
      preheader: `Votre code : ${code}. Connexion depuis ${from}.`,
      title,
      body: `Bonjour ${escapeHtml(name)},<br><br>
        Une connexion à votre compte est en cours depuis un appareil inconnu&nbsp;:
        <div style="margin:14px 0;padding:12px 16px;background:#f4f4f5;border-radius:16px;color:#18181b"><strong>${escapeHtml(from)}</strong></div>
        Saisissez ce code pour la confirmer&nbsp;:
        <div style="margin:16px 0 8px;font-size:34px;font-weight:700;letter-spacing:8px;color:#18181b;font-family:'SF Mono',Menlo,Consolas,monospace">${escapeHtml(code)}</div>
        <span style="font-size:13px;color:#71717a">Il expire dans ${expiresInMinutes} minutes. Ne le communiquez à personne.</span>`,
      footnote: `<strong>${escapeHtml(warning)}</strong>`,
    }),
  };
}

/**
 * Connexion par email seul depuis un appareil de confiance, mais un autre
 * navigateur ou une autre ville que lors de sa mise en confiance : peut-être
 * un cookie volé.
 */
export function newSignInAlertEmail({
  email,
  name,
  device,
  location,
  at,
  manageUrl,
}: {
  email: string;
  name: string;
  device: string;
  location: string | null;
  at: Date;
  manageUrl: string;
}): MailMessage {
  const when = new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: 'Europe/Paris',
  }).format(at);
  const where = location ? ` · ${location}` : '';
  const title = 'Nouvelle connexion à votre compte';
  const advice =
    "Si ce n'est pas vous, oubliez tous vos appareils de confiance et changez votre mot de passe depuis votre profil.";

  return {
    to: { email, name },
    subject: `${title} ${APP_NAME}`,
    category: 'Alerte de connexion',
    text: [
      `Bonjour ${name},`,
      '',
      `Votre compte vient d'être ouvert par votre adresse seule, depuis : ${device}${where}, le ${when}.`,
      '',
      "C'est vous ? Il n'y a rien à faire.",
      advice,
      '',
      manageUrl,
    ].join('\n'),
    html: renderLayout({
      preheader: `${device}${where}, le ${when}`,
      title,
      body: `Bonjour ${escapeHtml(name)},<br><br>
        Votre compte vient d'être ouvert par votre adresse seule, depuis&nbsp;:
        <div style="margin:14px 0;padding:14px 16px;background:#f4f4f5;border-radius:16px;color:#18181b">
          <strong>${escapeHtml(device)}</strong>${escapeHtml(where)}<br>
          <span style="font-size:13px;color:#71717a">le ${escapeHtml(when)}</span>
        </div>
        C'est vous&nbsp;? Il n'y a rien à faire.<br>${escapeHtml(advice)}`,
      action: { label: 'Gérer mes appareils', url: manageUrl },
      footnote: `Cet email de sécurité est envoyé à chaque connexion inhabituelle à votre compte ${escapeHtml(APP_NAME)}.`,
    }),
  };
}

/**
 * Quelqu'un a voulu créer un compte avec une adresse déjà inscrite. La page
 * d'inscription n'en dit rien (elle ne révèle pas quelles adresses ont un
 * compte) : seul le titulaire de l'adresse l'apprend, ici.
 */
export function existingAccountSignUpEmail({
  email,
  name,
  signInUrl,
}: {
  email: string;
  name: string;
  signInUrl: string;
}): MailMessage {
  const title = 'Vous avez déjà un compte';
  return {
    to: { email, name },
    subject: `${title} ${APP_NAME}`,
    category: 'Inscription en double',
    text: [
      `Bonjour ${name},`,
      '',
      `Quelqu'un (sans doute vous) a voulu créer un compte ${APP_NAME} avec cette adresse, qui en a déjà un. Connectez-vous simplement :`,
      signInUrl,
      '',
      "Ce n'était pas vous ? Ignorez cet email : votre compte n'a pas changé.",
    ].join('\n'),
    html: renderLayout({
      preheader: 'Connectez-vous avec votre compte existant.',
      title,
      body: `Bonjour ${escapeHtml(name)},<br><br>
        Quelqu'un (sans doute vous) a voulu créer un compte ${escapeHtml(APP_NAME)} avec cette adresse, qui en a déjà un. Connectez-vous simplement.`,
      action: { label: 'Me connecter', url: signInUrl },
      footnote:
        "Ce n'était pas vous ? Ignorez cet email : votre compte n'a pas changé.",
    }),
  };
}

/**
 * Mot de passe oublié : le code qui permet d'en choisir un nouveau. Il ne
 * dit rien de plus que l'adresse saisie : s'il n'y est pour rien, le
 * titulaire n'a qu'à l'ignorer, son mot de passe ne change pas.
 */
export function passwordResetCodeEmail({
  email,
  name,
  code,
  device,
  location,
  expiresInMinutes,
}: {
  email: string;
  name: string;
  code: string;
  device: string;
  location: string | null;
  expiresInMinutes: number;
}): MailMessage {
  const title = 'Réinitialiser votre mot de passe';
  const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
  const from = location ? `${device} · ${location}` : device;
  const notYou =
    "Vous n'avez rien demandé ? Ignorez cet email : votre mot de passe ne change pas sans ce code. Ne le communiquez à personne, pas même à quelqu'un qui se dirait de l'équipe.";

  return {
    to: { email, name },
    subject: `${spaced} — réinitialisation du mot de passe ${APP_NAME}`,
    category: 'Mot de passe oublié',
    text: [
      `Bonjour ${name},`,
      '',
      `Un nouveau mot de passe a été demandé pour votre compte, depuis : ${from}.`,
      `Votre code : ${code} (valable ${expiresInMinutes} minutes).`,
      '',
      notYou,
    ].join('\n'),
    html: renderLayout({
      preheader: `Votre code : ${code}. Il expire dans ${expiresInMinutes} minutes.`,
      title,
      body: `Bonjour ${escapeHtml(name)},<br><br>
        Un nouveau mot de passe a été demandé pour votre compte, depuis&nbsp;:
        <div style="margin:14px 0;padding:12px 16px;background:#f4f4f5;border-radius:16px;color:#18181b"><strong>${escapeHtml(from)}</strong></div>
        Saisissez ce code dans l'application pour en choisir un nouveau&nbsp;:
        <div style="margin:16px 0 8px;font-size:34px;font-weight:700;letter-spacing:8px;color:#18181b;font-family:'SF Mono',Menlo,Consolas,monospace">${escapeHtml(code)}</div>
        <span style="font-size:13px;color:#71717a">Il expire dans ${expiresInMinutes} minutes.</span>`,
      footnote: `<strong>${escapeHtml(notYou)}</strong>`,
    }),
  };
}

/**
 * Le mot de passe vient d'être changé par « Mot de passe oublié » : toutes
 * les sessions ont été fermées, et les appareils de confiance oubliés. Si ce
 * n'est pas lui, le titulaire doit le savoir tout de suite.
 */
export function passwordChangedEmail({
  email,
  name,
  device,
  location,
  at,
  resetUrl,
}: {
  email: string;
  name: string;
  device: string;
  location: string | null;
  at: Date;
  resetUrl: string;
}): MailMessage {
  const when = new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: 'Europe/Paris',
  }).format(at);
  const where = location ? ` · ${location}` : '';
  const title = 'Votre mot de passe a été changé';
  const advice =
    "Ce n'est pas vous ? Quelqu'un a accès à votre boîte mail : sécurisez-la d'abord, puis choisissez un nouveau mot de passe avec « Mot de passe oublié ».";

  return {
    to: { email, name },
    subject: `${title} — ${APP_NAME}`,
    category: 'Mot de passe changé',
    text: [
      `Bonjour ${name},`,
      '',
      `Le mot de passe de votre compte a été changé depuis : ${device}${where}, le ${when}.`,
      'Par sécurité, vos autres appareils ont été déconnectés et ne sont plus de confiance.',
      '',
      advice,
      resetUrl,
    ].join('\n'),
    html: renderLayout({
      preheader: `${device}${where}, le ${when}`,
      title,
      body: `Bonjour ${escapeHtml(name)},<br><br>
        Le mot de passe de votre compte a été changé depuis&nbsp;:
        <div style="margin:14px 0;padding:14px 16px;background:#f4f4f5;border-radius:16px;color:#18181b">
          <strong>${escapeHtml(device)}</strong>${escapeHtml(where)}<br>
          <span style="font-size:13px;color:#71717a">le ${escapeHtml(when)}</span>
        </div>
        Par sécurité, vos autres appareils ont été déconnectés et ne sont plus de confiance.<br><br>${escapeHtml(advice)}`,
      action: { label: 'Choisir un nouveau mot de passe', url: resetUrl },
      footnote: `Cet email de sécurité est envoyé à chaque changement du mot de passe de votre compte ${escapeHtml(APP_NAME)}.`,
    }),
  };
}
