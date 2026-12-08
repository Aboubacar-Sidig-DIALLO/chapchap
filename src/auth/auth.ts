import { betterAuth, type GenericEndpointContext } from 'better-auth';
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
import {
  DISABLED_EMAIL_LINK_PATHS,
  signInCode,
} from './sign-in-code/sign-in-code.plugin';
import { passkeys } from './passkeys';
import {
  DISABLED_RESET_LINK_PATHS,
  PASSWORD_RESET_COMPLETE_PATH,
  passwordReset,
} from './password-reset/password-reset.plugin';
import { passwords, SET_PASSWORD_PATH } from './passwords.plugin';
import { devices } from './devices/devices.plugin';
import { knownDevices } from './known-devices/known-devices.plugin';
import { sessionHooks } from './devices/session-hooks';
import { impersonationReadOnly } from './impersonation-read-only.plugin';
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

/**
 * `image` (la photo de profil) n'est jamais une adresse fournie par le client :
 * une image hébergée ailleurs révélerait l'IP de ses amis à ce site, à chaque
 * affichage. Elle s'envoie comme fichier, vérifié et stocké par l'API
 * (`src/profile/`), qui seule écrit ce champ.
 */
function rejectImageInput(image: unknown) {
  if (image === undefined) return;
  throw new APIError('BAD_REQUEST', {
    code: AUTH_ERROR.IMAGE_NOT_EDITABLE,
    message: 'La photo de profil se change depuis votre profil',
  });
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
 * Un administrateur change l'adresse d'un compte : la nouvelle n'est pas
 * vérifiée, elle le sera par code à la prochaine connexion. (Le formulaire
 * renvoie toujours l'adresse : seule une adresse différente compte.)
 */
async function isAdminEmailChange(
  data: { email?: unknown },
  context: GenericEndpointContext | null | undefined,
): Promise<boolean> {
  if (context?.path !== '/admin/update-user') return false;
  if (typeof data.email !== 'string') return false;
  const { userId } = (context.body ?? {}) as { userId?: unknown };
  if (typeof userId !== 'string') return false;
  const current = await context.context.internalAdapter.findUserById(userId);
  return current !== null && current.email !== data.email.toLowerCase();
}

/**
 * Authentification :
 * - inscription : nom (ou pseudo), email et mot de passe → compte créé, puis
 *   code envoyé par email, qui vérifie l'adresse et ouvre la session
 *   (`./sign-in-code/`) ;
 * - connexion avec email et mot de passe (`/sign-in/email`) : depuis un
 *   appareil qui n'est pas de confiance pour ce compte, un code est ensuite
 *   envoyé par email, et la session ne s'ouvre qu'une fois saisi. L'appareil
 *   ne devient de confiance que si on le demande (« Se souvenir de cet appareil ») ;
 * - connexion par email seul, depuis un appareil de confiance seulement
 *   (`./email-only.plugin.ts`, `./known-devices/`) ;
 * - clé d'accès ou QR code, en complément ;
 * - mot de passe oublié : code par email, puis nouveau mot de passe
 *   (`./password-reset/`).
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
  // Routes de Better Auth inutilisées ici, qui ouvriraient d'autres portes.
  disabledPaths: [...DISABLED_EMAIL_LINK_PATHS, ...DISABLED_RESET_LINK_PATHS],

  // Actif aussi en développement (par défaut : production seulement). Les
  // routes à mot de passe sont freinées contre les essais en série.
  rateLimit: {
    enabled: true,
    // En base (table `rate_limit`) : partagée entre instances du serveur, et
    // qu'un redémarrage ne remet pas à zéro.
    storage: 'database',
    customRules: {
      '/sign-in/email': { window: 60, max: AUTH_RATE_LIMIT_PER_MINUTE },
      '/sign-up/email': { window: 60, max: AUTH_RATE_LIMIT_PER_MINUTE },
    },
  },

  // IP du client déposée par le serveur lui-même (`./client-ip.ts`), jamais
  // un en-tête fourni par le navigateur.
  advanced: { ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] } },

  // Mots de passe hachés par Better Auth (scrypt), jamais gardés ni renvoyés
  // en clair. Pas de session avant que l'adresse soit vérifiée : l'inscription
  // répond alors de la même façon que l'adresse ait déjà un compte ou non.
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    minPasswordLength: MIN_PASSWORD_LENGTH,
    maxPasswordLength: MAX_PASSWORD_LENGTH,
    // Mot de passe oublié : par code, avec son propre plugin (`password-reset/`).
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
      // Appareil de confiance d'où la session a été ouverte (`./known-devices/`).
      deviceTokenHash: { type: 'string', required: false, input: false },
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
        // Un compte naît sans photo : il en ajoute une depuis son profil.
        before: (user) =>
          Promise.resolve({
            data: { ...user, name: normalizeName(user.name), image: null },
          }),
      },
      update: {
        before: async (user, context) => {
          rejectImageInput(user.image);
          const data =
            user.name === undefined
              ? user
              : { ...user, name: normalizeName(user.name) };
          return {
            data: (await isAdminEmailChange(data, context))
              ? { ...data, emailVerified: false }
              : data,
          };
        },
        // Nom ou adresse modifiés : les listes de ses amis se mettent à jour en
        // direct. Une simple préférence ne les concerne pas.
        after: async (user, context) => {
          // Adresse changée par un administrateur, donc pas vérifiée : aucune
          // session ne doit lui survivre (comme pour `/change-email/email-only`).
          if (context?.path === '/admin/update-user' && !user.emailVerified) {
            await context.context.internalAdapter.deleteUserSessions(user.id);
            accountEvents.signedOutEverywhere$.next({ userId: user.id });
          }
          if (!isPreferencesOnly(context?.body)) {
            accountEvents.updated$.next({ userId: user.id });
          }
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
    // Session « en tant que » : rien ne s'écrit au nom de la personne
    // (`impersonation-read-only.plugin.ts`).
    impersonationReadOnly(),
    // Code envoyé par email avant toute session sur un appareil inconnu,
    // et pour vérifier l'adresse (`./sign-in-code/`). Avant `knownDevices` :
    // une connexion interrompue ne rend aucun appareil de confiance.
    signInCode(),
    emailOnly(),
    // Mot de passe du compte : statut, premier mot de passe (`passwords.plugin.ts`).
    passwords(),
    // « Mot de passe oublié ? » : code par email, puis nouveau mot de passe ;
    // tout est fermé derrière (sessions, appareils de confiance).
    passwordReset(),
    // Refuse un mot de passe déjà divulgué dans une fuite connue ; seul le
    // début de son empreinte SHA-1 quitte le serveur (k-anonymat).
    haveIBeenPwned({
      paths: [
        '/sign-up/email',
        '/change-password',
        SET_PASSWORD_PATH,
        PASSWORD_RESET_COMPLETE_PATH,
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
    // Appareils de confiance, sur demande : connectés une fois avec le mot de
    // passe, ils se reconnectent par email seul (`known-devices/`).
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
