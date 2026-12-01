import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { APIError } from 'better-auth/api';
import { admin } from 'better-auth/plugins/admin';
import { haveIBeenPwned } from 'better-auth/plugins/haveibeenpwned';
import { CLIENT_ORIGIN } from '../config';
import { prisma } from '../database/prisma';
import { accountEvents } from './account-events';
import { adminAfterHook, adminBeforeHook } from './admin-hooks';
import {
  AUTH_ERROR,
  AUTH_RATE_LIMIT_PER_MINUTE,
  IMPERSONATION_SESSION_SECONDS,
  MAX_NAME_LENGTH,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  SESSION_EXPIRES_IN_SECONDS,
  SESSION_UPDATE_AGE_SECONDS,
} from './auth.constants';
import { CLIENT_IP_HEADER } from './client-ip';
import { emailOnly } from './email-only.plugin';
import { passkeys } from './passkeys';
import { passwords, SET_PASSWORD_PATH } from './passwords.plugin';
import { devices } from './devices/devices.plugin';
import { knownDevices } from './known-devices/known-devices.plugin';
import { sessionHooks } from './devices/session-hooks';
import { qrLogin } from './qr-login/qr-login.plugin';
import { userDeleteHooks } from './user-delete-hooks';

/** Nom affiché : espaces superflus retirés, ni vide ni trop long. */
function normalizeName(name: unknown): string {
  const normalized =
    typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : '';

  if (!normalized) {
    throw new APIError('BAD_REQUEST', {
      code: AUTH_ERROR.NAME_REQUIRED,
      message: 'Un nom ou un pseudo est requis',
    });
  }
  if (normalized.length > MAX_NAME_LENGTH) {
    throw new APIError('BAD_REQUEST', {
      code: AUTH_ERROR.NAME_TOO_LONG,
      message: `Le nom ne doit pas dépasser ${MAX_NAME_LENGTH} caractères`,
    });
  }
  return normalized;
}

/** Champs du compte qui ne regardent que lui : leurs amis n'en savent rien. */
const PREFERENCE_FIELDS = new Set(['reviewBeforeSend']);

/**
 * La mise à jour ne touche que des préférences. Dans le doute (corps absent
 * ou inattendu), non : mieux vaut prévenir les amis une fois de trop.
 */
function isPreferencesOnly(body: unknown) {
  if (typeof body !== 'object' || body === null) return false;
  const keys = Object.keys(body);
  return keys.length > 0 && keys.every((key) => PREFERENCE_FIELDS.has(key));
}

/**
 * Authentification :
 * - inscription : nom (ou pseudo), email et mot de passe → compte créé,
 *   session ouverte aussitôt (`/sign-up/email`) ;
 * - connexion avec email et mot de passe (`/sign-in/email`), sur tout
 *   appareil : il devient alors un appareil de confiance du compte ;
 * - connexion par email seul, depuis un appareil de confiance seulement
 *   (`./email-only.plugin.ts`, `./known-devices/`) ;
 * - clé d'accès ou QR code, en complément.
 *
 * Administrateurs : toujours email et mot de passe. Ils gèrent les comptes
 * avec le plugin Admin de Better Auth (`/api/auth/admin/*`) ; le premier se
 * nomme avec `pnpm admin:grant <email>`. Règles d'accès : `./admin-hooks.ts`.
 *
 * Variables d'environnement lues par Better Auth : `BETTER_AUTH_SECRET`
 * (signature des cookies) et `BETTER_AUTH_URL` (URL publique de cette API).
 */
export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: 'postgresql' }),
  // Seul le front a le droit d'appeler l'API d'authentification (protection CSRF).
  trustedOrigins: [CLIENT_ORIGIN],

  // Actif aussi en développement (par défaut : production seulement). Les
  // routes à mot de passe sont freinées contre les essais en série.
  rateLimit: {
    enabled: true,
    customRules: {
      '/sign-in/email': { window: 60, max: AUTH_RATE_LIMIT_PER_MINUTE },
      '/sign-up/email': { window: 60, max: AUTH_RATE_LIMIT_PER_MINUTE },
    },
  },

  // IP du client déposée par le serveur lui-même (`./client-ip.ts`), jamais
  // un en-tête fourni par le navigateur.
  advanced: { ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] } },

  // Le compte créé, la session s'ouvre aussitôt (`autoSignIn`). Mots de
  // passe hachés par Better Auth (scrypt), jamais gardés ni renvoyés en clair.
  emailAndPassword: {
    enabled: true,
    autoSignIn: true,
    minPasswordLength: MIN_PASSWORD_LENGTH,
    maxPasswordLength: MAX_PASSWORD_LENGTH,
    revokeSessionsOnPasswordReset: true,
  },

  session: {
    expiresIn: SESSION_EXPIRES_IN_SECONDS,
    updateAge: SESSION_UPDATE_AGE_SECONDS,
    // Pas de cache de session dans un cookie : chaque requête relit la session
    // en base, si bien qu'une session fermée (changement d'email, suppression
    // du compte) l'est aussitôt sur tous les appareils, pas 5 minutes plus tard.
    cookieCache: { enabled: false },
    // Pour « Mes appareils connectés » : ni l'un ni l'autre ne vient du client.
    additionalFields: {
      lastActiveAt: { type: 'date', required: false, input: false },
      location: { type: 'string', required: false, input: false },
    },
  },

  user: {
    // Préférences de l'utilisateur : renvoyées avec sa session (aucune requête
    // en plus), modifiables par lui seul (`updateUser`), jamais montrées à ses amis.
    additionalFields: {
      reviewBeforeSend: {
        type: 'boolean',
        required: false,
        defaultValue: false,
        input: true,
      },
    },
  },

  databaseHooks: {
    // Une session = un appareil connecté (voir le plugin `devices`).
    session: sessionHooks,
    user: {
      create: {
        before: (user) =>
          Promise.resolve({
            data: { ...user, name: normalizeName(user.name) },
          }),
      },
      update: {
        before: (user) =>
          Promise.resolve(
            user.name === undefined
              ? { data: user }
              : { data: { ...user, name: normalizeName(user.name) } },
          ),
        // Nom ou adresse modifiés : les listes de ses amis se mettent à jour en
        // direct. Une simple préférence ne les concerne pas.
        after: (user, context) => {
          if (!isPreferencesOnly(context?.body)) {
            accountEvents.updated$.next({ userId: user.id });
          }
          return Promise.resolve();
        },
      },
      // Par l'utilisateur ou par un administrateur : voir `user-delete-hooks.ts`.
      delete: userDeleteHooks,
    },
  },

  hooks: {
    before: adminBeforeHook,
    after: adminAfterHook,
  },

  plugins: [
    emailOnly(),
    // Mot de passe du compte : statut, premier mot de passe (`passwords.plugin.ts`).
    passwords(),
    // Refuse un mot de passe déjà divulgué dans une fuite connue ; seul le
    // début de son empreinte SHA-1 quitte le serveur (k-anonymat).
    haveIBeenPwned({
      paths: [
        '/sign-up/email',
        '/change-password',
        SET_PASSWORD_PATH,
        '/admin/create-user',
        '/admin/set-user-password',
      ],
      customPasswordCompromisedMessage:
        'Ce mot de passe figure dans une fuite de données connue',
    }),
    // Connexion d'un ordinateur par QR code, confirmée sur le téléphone (`qr-login/`).
    qrLogin(),
    // Clés d'accès : empreinte ou visage, sans email ni mot de passe (`passkeys.ts`).
    passkeys(),
    // Mes appareils connectés : la liste de ses sessions, et « Déconnecter » (`devices/`).
    devices(),
    // Appareils de confiance : connectés une fois avec le mot de passe, ils se
    // reconnectent par email seul (`known-devices/`).
    knownDevices(),
    admin({
      defaultRole: 'user',
      adminRoles: ['admin'],
      impersonationSessionDuration: IMPERSONATION_SESSION_SECONDS,
      bannedUserMessage: 'Ce compte a été suspendu',
    }),
  ],
});

export type Auth = typeof auth;
