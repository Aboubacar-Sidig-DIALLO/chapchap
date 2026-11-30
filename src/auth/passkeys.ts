import { passkey } from '@better-auth/passkey';
import { APIError } from 'better-auth/api';
import { CLIENT_ORIGIN } from '../config';
import { AUTH_ERROR } from './auth.constants';
import { isAdmin } from './roles';
import { assertOwnOrdinarySession } from './session-guards';

/** Nom affiché par le système (« Enregistrer une clé d'accès pour Chat ? »). */
const RP_NAME = 'Chat';

/**
 * Domaine auquel les clés sont liées : celui du front, où le navigateur les
 * crée et les présente. En production, `PASSKEY_RP_ID` peut viser le domaine
 * parent (`exemple.fr` pour `app.exemple.fr`). Une clé ne fonctionne que sur
 * ce domaine : c'est ce qui la rend insensible à l'hameçonnage.
 */
const RP_ID = process.env.PASSKEY_RP_ID ?? new URL(CLIENT_ORIGIN).hostname;

const NOT_ALLOWED = {
  code: AUTH_ERROR.PASSKEY_NOT_ALLOWED,
  message: 'Les clés d’accès ne sont pas disponibles pour ce compte',
};

/**
 * Clés d'accès (plugin `@better-auth/passkey`) : se connecter avec son
 * empreinte, son visage ou le code de son appareil, sans email ni mot de
 * passe. La clé privée ne quitte jamais l'appareil ; le serveur ne garde que
 * la clé publique.
 *
 * - Clé « découvrable » (`residentKey: required`) : l'appareil sait pour quel
 *   compte elle vaut, il n'y a donc rien à taper pour se connecter.
 * - Vérification de l'utilisateur exigée (`userVerification: required`) :
 *   empreinte, visage ou code de l'appareil, à chaque connexion.
 * - Comme pour la connexion par QR code : un administrateur garde son mot de
 *   passe, et une session « en tant que » ne peut pas ajouter de clé.
 */
export const passkeys = () =>
  passkey({
    rpID: RP_ID,
    rpName: RP_NAME,
    origin: CLIENT_ORIGIN,
    authenticatorSelection: {
      residentKey: 'required',
      userVerification: 'required',
    },
    registration: {
      // Vérifiée par l'appareil, la clé n'est enregistrée que pour son vrai titulaire.
      afterVerification: ({ ctx }) => {
        assertOwnOrdinarySession(ctx, NOT_ALLOWED);
      },
    },
    authentication: {
      // Avant l'ouverture de la session : un compte devenu administrateur ne s'en sert plus.
      afterVerification: async ({ ctx, clientData }) => {
        const key = await ctx.context.adapter.findOne<{ userId: string }>({
          model: 'passkey',
          where: [{ field: 'credentialID', value: clientData.id }],
        });
        const user =
          key && (await ctx.context.internalAdapter.findUserById(key.userId));
        if (isAdmin(user)) throw new APIError('FORBIDDEN', NOT_ALLOWED);
      },
    },
  });
