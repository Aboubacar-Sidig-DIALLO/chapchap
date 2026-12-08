import type { FeatureDoc } from '../feature-catalog.types';

/**
 * Annuaire des fonctionnalités — domaine « Compte & connexion ».
 */
export const accountFeatures: FeatureDoc[] = [
  // ───────────────────────────────────────────────────────────────────────
  {
    slug: 'inscription-verification-email',
    title: 'Inscription et vérification de l’email par code',
    category: 'account',
    summary:
      'Créer un compte avec un nom (ou pseudo), une adresse email et un mot de passe, puis confirmer l’adresse avec un code à 6 chiffres reçu par email.',
    status: 'stable',
    since: '2026-12-02',
    audience: ['visitor'],
    tags: [
      'inscription',
      'compte',
      'OTP',
      'code',
      'email',
      'vérification',
      'mot de passe',
      'sign-up',
    ],
    functional: {
      overview: [
        'Un visiteur crée son compte depuis la page `/inscription` en renseignant trois champs **obligatoires** : un nom complet ou un pseudo, une adresse email et un mot de passe. Le compte est créé aussitôt, mais **aucune session n’est ouverte** tant que l’adresse n’a pas été prouvée.',
        'Un code à 6 chiffres est envoyé à l’adresse saisie. Le saisir sur la même page (le même navigateur) vérifie l’adresse et ouvre la session : l’utilisateur arrive alors sur l’accueil, ou sur la page d’où il venait (une invitation par exemple).',
        'Pour ne pas révéler quelles adresses ont déjà un compte, l’inscription répond **exactement de la même façon** que l’adresse soit libre ou non : seul le titulaire d’une adresse déjà inscrite reçoit un email l’avertissant de la tentative, avec un lien vers la connexion.',
      ],
      rules: [
        'Le nom est nettoyé (espaces superflus retirés) ; vide, il est refusé (`NAME_REQUIRED`) ; au-delà de 32 caractères, il est refusé (`NAME_TOO_LONG`).',
        'Le mot de passe doit compter entre 12 et 128 caractères, et ne doit pas figurer dans une fuite de données connue (vérification **Have I Been Pwned**).',
        'L’adresse est mise en minuscules et sans espaces avant tout traitement.',
        'Le code compte 6 chiffres, vaut 10 minutes, et accepte 5 essais : au cinquième code faux, la demande est annulée et il faut recommencer.',
        'Le code n’est valable que depuis le navigateur qui a fait la demande : il est lié à un cookie signé et httpOnly, `sign_in_code`.',
        'Un nouveau code peut être redemandé (« Renvoyer le code ») ; l’ancien cesse alors de valoir. L’attente avant un renvoi s’allonge à chaque envoi (voir `limitation-envoi-emails`).',
        'Le compte naît sans photo de profil : elle s’ajoute ensuite depuis le profil, jamais par une adresse d’image fournie à l’inscription.',
        'Un compte dont l’adresse n’est pas vérifiée ne peut jamais avoir de session : à toute tentative de connexion (mot de passe, appareil de confiance, clé d’accès), un code est d’abord envoyé.',
      ],
      scenarios: [
        {
          title: 'Créer son compte',
          steps: [
            'Le visiteur ouvre `/inscription` et saisit son pseudo, son adresse et un mot de passe (il peut en générer un robuste).',
            'Il valide : le formulaire laisse place à l’étape « Dernière étape : confirmez votre adresse avec le code envoyé à … ».',
            'Il saisit le code reçu par email ; le champ passe à « Vérifié ».',
            'La session s’ouvre et il est redirigé vers l’accueil (ou vers l’invitation qu’il était venu accepter).',
          ],
        },
        {
          title: 'Inscription avec une adresse déjà utilisée',
          steps: [
            'Le visiteur saisit une adresse qui a déjà un compte.',
            'L’interface affiche la même étape du code que pour une adresse libre.',
            'Aucun code n’arrive : le titulaire de l’adresse reçoit à la place un email l’avertissant qu’on a tenté de créer un compte avec son adresse, avec un lien vers la connexion.',
          ],
        },
      ],
      edgeCases: [
        'Le visiteur ferme l’onglet avant de saisir le code : le compte existe, non vérifié. À la première connexion par mot de passe, un code de vérification (`verify-email`) lui est envoyé et ouvre la session.',
        'Le code saisi depuis un autre navigateur que celui de l’inscription est refusé comme expiré (`SIGN_IN_CODE_EXPIRED`) : le cookie de la demande manque.',
        'Deux envois simultanés du bon code : un seul ouvre une session (consommation atomique de la demande).',
        'Plafond d’envoi atteint : la demande existe quand même, sans email ; l’étape le dit franchement et affiche le décompte avant de pouvoir redemander le code.',
        'Compte suspendu entre-temps : l’ouverture de la session est refusée par le plugin Admin (`BANNED_USER`).',
      ],
    },
    technical: {
      overview: [
        'L’inscription passe par la route `/sign-up/email` de Better Auth, configurée avec `requireEmailVerification: true` : Better Auth crée le compte sans session. Un hook `after` du plugin maison `signInCode` (`src/auth/sign-in-code/`) ouvre ensuite une **demande de code** (purpose `sign-up`).',
        'Une demande est une ligne de la table `verification` (identifiant préfixé par `sign-in-code:`) dont la valeur JSON contient l’empreinte HMAC du code, le nombre d’essais, la raison, l’état d’envoi et la date de renvoi possible. Son identifiant voyage dans le cookie signé `sign_in_code`. La vérification de lien de Better Auth (`/send-verification-email`, `/verify-email`) est désactivée.',
      ],
      endpoints: [
        {
          method: 'POST',
          path: '/api/auth/sign-up/email',
          description:
            'Route Better Auth : crée le compte (nom, email, mot de passe). Le hook `signInCode` ouvre la demande de code, ou une demande leurre si l’adresse est prise.',
        },
        {
          method: 'GET',
          path: '/api/auth/sign-in-code/status',
          description:
            'État de la demande en cours : `isSent` (le code est-il parti) et `resendIn` (secondes avant de pouvoir en redemander un).',
        },
        {
          method: 'POST',
          path: '/api/auth/sign-in-code/verify',
          description:
            'Vérifie le code (`{ code }`) ; juste, marque l’adresse vérifiée, crée la session et pose son cookie.',
        },
        {
          method: 'POST',
          path: '/api/auth/sign-in-code/resend',
          description:
            'Nouveau code pour la même demande si les plafonds le permettent ; sinon l’ancien reste valable et la réponse dit quand réessayer.',
        },
      ],
      socketEvents: [],
      models: ['User', 'Account', 'Session', 'Verification', 'EmailSend'],
      routes: ['/inscription'],
      constants: [
        {
          name: 'SIGN_IN_CODE_LENGTH',
          value: '6',
          description: 'Nombre de chiffres du code.',
        },
        {
          name: 'SIGN_IN_CODE_TTL_SECONDS',
          value: '600 (10 minutes)',
          description: 'Durée de vie d’une demande de code.',
        },
        {
          name: 'SIGN_IN_CODE_MAX_ATTEMPTS',
          value: '5',
          description: 'Essais avant annulation de la demande.',
        },
        {
          name: 'SIGN_IN_CODE_COOKIE',
          value: 'sign_in_code',
          description:
            'Cookie signé, httpOnly, qui relie le navigateur à sa demande.',
        },
        {
          name: 'MAX_NAME_LENGTH',
          value: '32',
          description:
            'Longueur maximale du nom ou pseudo (même valeur côté front).',
        },
        {
          name: 'MIN_PASSWORD_LENGTH / MAX_PASSWORD_LENGTH',
          value: '12 / 128',
          description: 'Bornes de longueur du mot de passe.',
        },
        {
          name: 'AUTH_RATE_LIMIT_PER_MINUTE',
          value: '5',
          description:
            'Tentatives d’inscription autorisées par adresse IP et par minute sur `/sign-up/email`.',
        },
      ],
      security: [
        'Réponse identique que l’adresse soit libre ou prise : une adresse prise ouvre une **demande leurre** (`userId: null`) qui n’accepte aucun code, comptée dans les plafonds d’envoi comme une vraie.',
        'Le code n’est jamais stocké en clair : HMAC-SHA256 lié au secret du serveur et à l’identifiant de la demande, comparé en temps constant (`timingSafeEqual`).',
        'Chaque écriture de la demande compare la valeur lue (verrou optimiste) : deux essais simultanés ne comptent pas pour un, un code ne sert pas deux fois.',
        'Mots de passe hachés par Better Auth (scrypt) et contrôlés contre les fuites connues par k-anonymat (seul le début de l’empreinte SHA-1 quitte le serveur).',
        'Routes protégées par `formCsrfMiddleware`, `trustedOrigins` limité à l’origine du front, et limitation de débit : `/sign-in-code/verify` 10 par minute, `/sign-in-code/resend` 3 par minute, `/sign-in-code/status` 30 par minute.',
      ],
    },
    implementation: {
      overview: [
        'Le parcours du code est mutualisé dans `src/auth/sign-in-code/challenge.ts` : ouverture d’une demande (`startChallenge`), lecture depuis le cookie (`currentChallenge`), vérification avec décompte des essais (`checkCode`). Il sert aussi à la connexion depuis un nouvel appareil et au mot de passe oublié.',
        'Côté front, `useSignUpForm` vérifie la forme de la saisie avant d’appeler le serveur, puis bascule sur `EmailCodeStep` ; le champ `CodeInput` envoie le code dès le dernier chiffre et affiche « Vérifié » avant que la session soit relue.',
      ],
      flow: [
        'Le front normalise le nom et l’email, vérifie le mot de passe (`passwordProblem`) puis appelle `authClient.signUp.email`.',
        'Le hook `databaseHooks.user.create.before` de `auth.ts` normalise le nom et force `image: null`.',
        'Better Auth crée le compte non vérifié, sans session. Le hook `after` de `signInCode` sur `/sign-up/email` relit le compte créé : non vérifié, il appelle `startChallenge` (purpose `sign-up`) ; sinon (adresse déjà prise), il ouvre une demande leurre et envoie `existingAccountSignUpEmail` au titulaire.',
        '`startChallenge` tire le code (`randomInt`), passe l’email par `mailer.sendWithinQuota`, enregistre la demande dans `verification` et pose le cookie signé.',
        'Le front affiche `EmailCodeStep`, qui lit `/sign-in-code/status` pour savoir si le code est parti et quand le redemander.',
        'Au dernier chiffre, `/sign-in-code/verify` : `checkCode`, puis `signInChallengeStore.consume`, `emailVerified: true`, `createSession` et `setSessionCookie`.',
        'Après une pause de 900 ms (« Vérifié »), `refreshSession` relit la session ; `AuthPage` voit l’utilisateur et redirige vers `suite` ou l’accueil.',
      ],
      decisions: [
        {
          choice: 'Un code à saisir plutôt qu’un lien de vérification.',
          reason:
            'Le code se saisit sans quitter la page ni changer de navigateur, et le même mécanisme sert à la connexion et au mot de passe oublié. Les routes de lien de Better Auth sont désactivées pour ne pas laisser une seconde porte ouverte.',
        },
        {
          choice: 'Aucune session avant la vérification de l’adresse.',
          reason:
            'Ainsi aucune session n’existe jamais pour une adresse non prouvée, et l’inscription peut répondre de la même façon que l’adresse soit prise ou non.',
        },
        {
          choice: 'Demande leurre pour une adresse déjà inscrite.',
          reason:
            'Elle se comporte exactement comme une vraie (cookie, plafonds, statut), si bien que l’interface ne trahit pas l’existence du compte ; le vrai titulaire est prévenu par email.',
        },
        {
          choice: 'Empreinte HMAC liée au secret et à la demande.',
          reason:
            'Avec 10⁶ codes possibles, un simple hachage se retrouverait par force brute en cas de fuite de la base ; le HMAC avec le secret du serveur l’empêche.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/auth/auth.ts',
          role: 'Configuration Better Auth : `requireEmailVerification`, bornes du mot de passe, normalisation du nom, Have I Been Pwned.',
        },
        {
          repo: 'backend',
          path: 'src/auth/sign-in-code/sign-in-code.plugin.ts',
          role: 'Hooks sur l’inscription et la connexion, et routes `status`, `verify`, `resend`.',
        },
        {
          repo: 'backend',
          path: 'src/auth/sign-in-code/challenge.ts',
          role: 'Ouverture, lecture et vérification d’une demande de code, choix de l’email.',
        },
        {
          repo: 'backend',
          path: 'src/auth/sign-in-code/sign-in-challenge-store.ts',
          role: 'Demandes rangées dans la table `verification`, avec verrou optimiste.',
        },
        {
          repo: 'backend',
          path: 'src/auth/sign-in-code/sign-in-code.ts',
          role: 'Tirage du code, empreinte HMAC et comparaison en temps constant.',
        },
        {
          repo: 'backend',
          path: 'src/mail/templates/auth-emails.ts',
          role: 'Emails `verificationCodeEmail` et `existingAccountSignUpEmail`.',
        },
        {
          repo: 'frontend',
          path: 'src/features/auth/hooks/use-sign-up-form.ts',
          role: 'État et envoi du formulaire d’inscription.',
        },
        {
          repo: 'frontend',
          path: 'src/features/auth/components/email-code-step.tsx',
          role: 'Étape du code : texte selon la raison, renvoi, décompte, plafond atteint.',
        },
        {
          repo: 'frontend',
          path: 'src/features/auth/hooks/use-sign-in-code.ts',
          role: 'Statut, vérification et renvoi du code côté client.',
        },
      ],
    },
    related: [
      'connexion-appareil-de-confiance',
      'limitation-envoi-emails',
      'mot-de-passe-oublie',
      'mot-de-passe-du-compte',
    ],
  },

  // ───────────────────────────────────────────────────────────────────────
  {
    slug: 'connexion-appareil-de-confiance',
    title: 'Connexion et appareils de confiance',
    category: 'account',
    summary:
      'Se reconnecter avec sa seule adresse email sur un appareil de confiance ; ailleurs, email et mot de passe puis code reçu par email, avec alerte en cas de connexion inhabituelle.',
    status: 'stable',
    since: '2026-12-01',
    audience: ['visitor', 'user'],
    tags: [
      'connexion',
      'appareil de confiance',
      'se souvenir de cet appareil',
      'OTP',
      'email seul',
      'alerte',
      'connexion inhabituelle',
    ],
    functional: {
      overview: [
        'Aucun appareil n’est de confiance par défaut. Sur un appareil inconnu, l’utilisateur saisit son adresse et son mot de passe, puis un **code à 6 chiffres** reçu par email : le mot de passe juste ne suffit donc pas à un inconnu. Il peut alors cocher **« Se souvenir de cet appareil »** (désactivé par défaut).',
        'Sur un appareil de confiance, **l’adresse seule suffit** : ni mot de passe, ni code. Cette confiance dure 30 jours sans usage au plus, et 90 jours au total : il faut ensuite de nouveau le mot de passe.',
        'Si une connexion par email seul vient d’un autre navigateur ou d’une autre ville que lors de la mise en confiance (cookie copié ?), le titulaire reçoit une **alerte par email** avec un lien vers ses appareils de confiance. Le titulaire voit et oublie ses appareils de confiance depuis son profil, et n’importe qui peut faire oublier l’appareil qu’il a sous les yeux depuis la page de connexion (« Ce n’est pas votre appareil ? »).',
      ],
      rules: [
        'La page de connexion demande d’abord au serveur si ce navigateur est de confiance pour au moins un compte : si oui, elle propose l’email seul ; sinon, elle demande d’emblée le mot de passe.',
        'Email seul sur un appareil qui n’est pas de confiance pour cette adresse : la réponse est la même que l’adresse existe ou non (`DEVICE_NOT_RECOGNIZED`), et le formulaire demande alors le mot de passe.',
        'Mot de passe juste depuis un appareil qui n’est pas de confiance pour ce compte : la session n’est pas ouverte, un code est envoyé (`SIGN_IN_CODE_REQUIRED`) et c’est sa saisie qui ouvre la session.',
        'Mot de passe faux : erreur habituelle (`INVALID_EMAIL_OR_PASSWORD`), sans distinguer adresse inconnue et mot de passe faux ; aucun code ne part.',
        '« Se souvenir de cet appareil » n’est appliqué qu’une fois le code juste saisi ; la confiance dure 30 jours d’inactivité au plus (échéance glissante, repoussée au plus une fois par jour) et 90 jours au total (échéance absolue).',
        'Un administrateur se connecte toujours avec son mot de passe : l’email seul lui est refusé (`PASSWORD_REQUIRED`) et son appareil n’est jamais mis en confiance.',
        'Un même navigateur peut être de confiance pour plusieurs comptes (ordinateur familial).',
        'Changer son mot de passe retire la confiance à tous les autres appareils du compte ; réinitialiser son mot de passe la retire à tous.',
      ],
      scenarios: [
        {
          title: 'Première connexion sur un nouvel ordinateur',
          steps: [
            'L’utilisateur ouvre `/connexion` : l’appareil est inconnu, email et mot de passe sont demandés.',
            'Il active « Se souvenir de cet appareil » et valide.',
            'L’étape du code s’affiche (« Nouvel appareil : pour vérifier que c’est bien vous… ») ; il saisit le code reçu.',
            'La session s’ouvre et l’ordinateur devient un appareil de confiance.',
          ],
        },
        {
          title: 'Retour sur un appareil de confiance',
          steps: [
            'L’utilisateur ouvre `/connexion` : seul le champ email est proposé.',
            'Il saisit son adresse et valide : la session s’ouvre aussitôt.',
          ],
        },
        {
          title: 'Appareil partagé',
          steps: [
            'Sur la page de connexion d’un appareil de confiance, un autre utilisateur touche « Ce n’est pas votre appareil ? » et confirme.',
            'Le navigateur cesse d’être de confiance pour tous les comptes : le mot de passe y sera demandé.',
          ],
        },
      ],
      edgeCases: [
        'Adresse pas (ou plus) vérifiée, par exemple changée depuis la mise en confiance : même sur un appareil de confiance, la session est retirée et un code de vérification part (`EMAIL_NOT_VERIFIED`).',
        'Saisie d’une autre adresse sur un appareil de confiance : le formulaire revient à l’email seul ; s’il n’est pas de confiance pour cette adresse, le mot de passe est demandé (« Cet appareil n’est pas de confiance pour ce compte »).',
        'Le serveur ne répond pas à la question « appareil de confiance ? » : l’email seul est proposé, et le serveur réclamera de lui-même le mot de passe.',
        'Cookie d’appareil fabriqué ou modifié : ignoré (cookie signé), et de toute façon sans valeur sans sa ligne en base.',
        'Session « en tant que » ouverte par un administrateur : elle ne met jamais l’appareil en confiance et ne peut pas gérer les appareils de confiance (`KNOWN_DEVICES_NOT_ALLOWED`).',
      ],
    },
    technical: {
      overview: [
        'Trois plugins Better Auth coopèrent. `signInCode` intercepte `/sign-in/email` après Better Auth : si l’appareil n’est pas de confiance pour ce compte, il supprime la session tout juste ouverte (comme le plugin 2FA) et ouvre une demande de code `new-device`, en retenant l’option de confiance. `knownDevices` gère le jeton d’appareil et ses routes. `emailOnly` expose la connexion par email seul.',
        'Un appareil de confiance est une ligne `known_device` (`userId`, empreinte SHA-256 du jeton, navigateur, ville, dates). Le jeton aléatoire (32 octets) est remis au navigateur dans le cookie signé httpOnly `known_device` ; la session garde l’empreinte (`deviceTokenHash`) pour qu’une déconnexion à distance oublie aussi l’appareil.',
        'L’option « Se souvenir de cet appareil » est transmise par l’en-tête `x-trust-device: 1` lors de l’appel à `/sign-in/email`.',
      ],
      endpoints: [
        {
          method: 'POST',
          path: '/api/auth/sign-in/email',
          description:
            'Route Better Auth (email + mot de passe). Depuis un appareil qui n’est pas de confiance : session retirée, code envoyé, erreur `SIGN_IN_CODE_REQUIRED`.',
        },
        {
          method: 'POST',
          path: '/api/auth/sign-in/email-only',
          description:
            'Connexion par email seul, acceptée uniquement depuis un appareil de confiance actif du compte ; alerte par email si la connexion est inhabituelle.',
        },
        {
          method: 'POST',
          path: '/api/auth/sign-in-code/verify',
          description:
            'Code juste : ouvre la session et, si demandé, met l’appareil en confiance (`trustThisDevice`).',
        },
        {
          method: 'GET',
          path: '/api/auth/known-device/status',
          description:
            '`isKnown` (de confiance pour au moins un compte, sans dire lequel) et `isTrusted` (pour le compte connecté).',
        },
        {
          method: 'GET',
          path: '/api/auth/known-device/list',
          description:
            'Appareils de confiance du compte, le plus récemment utilisé d’abord, avec `isCurrent` ; jamais l’empreinte du jeton.',
        },
        {
          method: 'POST',
          path: '/api/auth/known-device/forget-one',
          description:
            'Oublie un appareil de confiance du compte (`{ id }`) ; la session reste ouverte.',
        },
        {
          method: 'POST',
          path: '/api/auth/known-device/clear',
          description:
            '« Ce n’est pas mon appareil », sans session : ce navigateur est oublié pour tous les comptes et son cookie effacé.',
        },
      ],
      socketEvents: [],
      models: ['KnownDevice', 'Session', 'User', 'Verification', 'EmailSend'],
      routes: ['/connexion', '/profil'],
      constants: [
        {
          name: 'KNOWN_DEVICE_COOKIE',
          value: 'known_device',
          description: 'Cookie signé httpOnly portant le jeton d’appareil.',
        },
        {
          name: 'TRUST_DEVICE_HEADER',
          value: 'x-trust-device',
          description:
            'En-tête (valeur `1`) qui demande « Se souvenir de cet appareil ».',
        },
        {
          name: 'KNOWN_DEVICE_IDLE_SECONDS',
          value: '2 592 000 (30 jours)',
          description:
            'Inactivité au-delà de laquelle l’appareil n’est plus reconnu.',
        },
        {
          name: 'KNOWN_DEVICE_MAX_AGE_SECONDS',
          value: '7 776 000 (90 jours)',
          description:
            'Échéance absolue de la confiance, que l’usage ne repousse pas.',
        },
        {
          name: 'KNOWN_DEVICE_TOUCH_INTERVAL_SECONDS',
          value: '86 400 (24 heures)',
          description:
            'Une visite ne repousse l’échéance glissante qu’une fois par jour.',
        },
        {
          name: 'KNOWN_DEVICE_TOKEN_BYTES',
          value: '32',
          description: 'Octets aléatoires du jeton d’appareil.',
        },
        {
          name: 'AUTH_RATE_LIMIT_PER_MINUTE',
          value: '5',
          description:
            'Tentatives par adresse IP et par minute sur `/sign-in/email` et `/sign-in/email-only`.',
        },
        {
          name: 'GEO_CITY_HEADER',
          value: 'non défini par défaut (ex. `cf-ipcity`)',
          description:
            'En-tête d’un proxy de confiance donnant la ville ; sans lui, aucune ville n’est connue ni comparée.',
        },
      ],
      security: [
        'Seule l’empreinte SHA-256 du jeton est en base : une fuite ne permet pas de se faire passer pour l’appareil. Le cookie est signé avec le secret de Better Auth.',
        'Échéance absolue de 90 jours : un cookie volé ne vaut jamais indéfiniment ; seul le mot de passe renouvelle la confiance.',
        '`/sign-in/email-only` répond `DEVICE_NOT_RECOGNIZED` que l’adresse existe ou non : essayer des adresses en série n’apprend rien.',
        'Alerte de connexion inhabituelle (`isUnusualSignIn`) : autre navigateur que lors de la mise en confiance, ou autre ville quand les deux sont connues ; l’email passe par les plafonds d’envoi.',
        'Administrateurs exclus de la connexion par email seul ; sessions « en tant que » jamais mises en confiance.',
        'Les adresses IP utilisées pour la limitation de débit viennent de l’en-tête `x-client-ip`, toujours réécrit par le serveur (`setClientIp`), jamais fourni par le navigateur.',
      ],
    },
    implementation: {
      overview: [
        'L’ordre des plugins dans `auth.ts` compte : `signInCode` passe avant `knownDevices`, si bien qu’une connexion interrompue pour demander le code ne rend aucun appareil de confiance (la session a déjà été retirée quand `knownDevices` regarde).',
        'Toute lecture ou écriture de `known_device` passe par `knownDeviceStore`, qui filtre les appareils actifs (ni inactifs depuis 30 jours, ni échus) et efface au passage ceux qui ne le sont plus.',
      ],
      flow: [
        'Le front appelle `/known-device/status` (`useKnownDevice`) et affiche l’email seul (`known`) ou l’email et le mot de passe (`new`).',
        'Email seul : `/sign-in/email-only` lit le cookie, cherche un appareil actif pour ce compte, refuse les administrateurs, crée la session, appelle `knownDeviceStore.touch`, puis compare l’origine avec celle de la mise en confiance et envoie `newSignInAlertEmail` si elle diffère.',
        'Mot de passe : Better Auth vérifie et ouvre une session ; le hook `after` de `signInCode` appelle `isTrustedHere`. Pas de confiance : `withdrawNewSession` supprime session et cookie, `startChallenge` (purpose `new-device`, `trust` lu dans l’en-tête) envoie le code, puis l’erreur `SIGN_IN_CODE_REQUIRED` est levée.',
        'Le front reconnaît le code d’erreur (`SIGN_IN_CODE_PURPOSE_BY_ERROR`) et affiche `EmailCodeStep`.',
        '`/sign-in-code/verify` ouvre la session ; si `trust` et que le compte n’est pas administrateur, `trustThisDevice` écrit le cookie, fait un `upsert` dans `known_device` et relie la session à l’empreinte (`linkSession`).',
        'À chaque `/get-session`, un hook de `knownDevices` repousse l’échéance glissante de l’appareil (au plus une fois par jour) et renouvelle le cookie.',
      ],
      decisions: [
        {
          choice: 'La confiance est un choix explicite, désactivé par défaut.',
          reason:
            'Un appareil partagé ou public ne doit jamais devenir de confiance par effet de bord ; l’en-tête `x-trust-device` rend l’intention visible dans la requête.',
        },
        {
          choice:
            'Retirer la session ouverte par Better Auth plutôt que de réécrire la route de connexion.',
          reason:
            'On garde la vérification du mot de passe, la limitation de débit et les hooks de Better Auth, à la manière de son plugin 2FA.',
        },
        {
          choice:
            'Deux échéances : glissante (30 jours) et absolue (90 jours).',
          reason:
            'L’usage quotidien ne doit pas rendre un cookie volé éternel, et un appareil oublié dans un tiroir doit cesser d’ouvrir le compte.',
        },
        {
          choice:
            'Comparer navigateur et ville à ceux de la mise en confiance, et alerter sans bloquer.',
          reason:
            'Un cookie copié sur une autre machine se trahit par un autre navigateur ; une ville inconnue d’un côté ne prouve rien, d’où une alerte plutôt qu’un refus.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/auth/email-only.plugin.ts',
          role: 'Connexion par email seul depuis un appareil de confiance.',
        },
        {
          repo: 'backend',
          path: 'src/auth/known-devices/known-devices.plugin.ts',
          role: 'Mise en confiance, échéance glissante, routes `status`, `list`, `forget-one`, `forget`, `clear`.',
        },
        {
          repo: 'backend',
          path: 'src/auth/known-devices/known-device-store.ts',
          role: 'Seul accès à la table `known_device`.',
        },
        {
          repo: 'backend',
          path: 'src/auth/known-devices/unusual-sign-in.ts',
          role: 'Règle de détection d’une connexion inhabituelle.',
        },
        {
          repo: 'backend',
          path: 'src/auth/known-devices/sign-in-alert.ts',
          role: 'Envoi de l’alerte de connexion inhabituelle, sous plafond.',
        },
        {
          repo: 'backend',
          path: 'src/auth/sign-in-code/sign-in-code.plugin.ts',
          role: 'Interception de `/sign-in/email` et code exigé pour un appareil inconnu.',
        },
        {
          repo: 'frontend',
          path: 'src/features/auth/hooks/use-sign-in-form.ts',
          role: 'Choix email seul / mot de passe selon les réponses du serveur, option de confiance.',
        },
        {
          repo: 'frontend',
          path: 'src/features/auth/components/sign-in-methods.tsx',
          role: 'Question « appareil de confiance ? » et « Ce n’est pas votre appareil ? ».',
        },
        {
          repo: 'frontend',
          path: 'src/features/profile/components/trusted-devices.tsx',
          role: 'Section « Appareils de confiance » du profil.',
        },
      ],
    },
    related: [
      'inscription-verification-email',
      'deconnexion-propre',
      'appareils-connectes',
      'limitation-envoi-emails',
      'appareils-de-confiance-admin',
      'connexion-passkey',
      'connexion-qr-code',
    ],
  },

  // ───────────────────────────────────────────────────────────────────────
  {
    slug: 'mot-de-passe-oublie',
    title: 'Mot de passe oublié',
    category: 'account',
    summary:
      'Choisir un nouveau mot de passe après avoir saisi un code reçu par email, sans quitter la page de connexion ; tout ce qui était ouvert sur le compte est fermé.',
    status: 'stable',
    since: '2026-12-02',
    audience: ['visitor'],
    tags: [
      'mot de passe oublié',
      'réinitialisation',
      'code',
      'OTP',
      'email',
      'sécurité',
    ],
    functional: {
      overview: [
        'Depuis le formulaire de connexion, le lien « Mot de passe oublié ? » ouvre sur place un parcours en trois étapes : l’adresse, le code à 6 chiffres reçu par email, puis le nouveau mot de passe.',
        'Une fois le nouveau mot de passe enregistré, **toutes les sessions du compte sont fermées** et **tous ses appareils de confiance oubliés** : la personne qui a demandé la réinitialisation n’est peut-être pas le titulaire. Le titulaire est prévenu par email, puis la session s’ouvre sur le navigateur qui a mené le parcours.',
      ],
      rules: [
        'La réponse à la demande est toujours la même, que l’adresse ait un compte ou non : « Si cette adresse a un compte, un code … vient d’être envoyé ».',
        'Le code vaut 10 minutes, 5 essais, et seulement depuis le navigateur de la demande.',
        'Un code de réinitialisation n’ouvre jamais de session à lui seul, et un code de connexion ne permet pas de réinitialiser un mot de passe.',
        'Le nouveau mot de passe doit compter entre 12 et 128 caractères et ne pas figurer dans une fuite connue ; refusé, il peut être remplacé sans redemander de code.',
        'L’enregistrement ferme toutes les sessions (connexions temps réel comprises) et oublie tous les appareils de confiance du compte.',
        'L’adresse est marquée vérifiée (le code y est arrivé) et un email « mot de passe modifié » est envoyé au titulaire.',
        'Le navigateur du parcours reçoit une nouvelle session mais n’est **pas** mis en confiance.',
        'Un compte qui n’avait pas encore de mot de passe en obtient un par ce parcours.',
      ],
      scenarios: [
        {
          title: 'Réinitialiser son mot de passe',
          steps: [
            'Sur `/connexion`, l’utilisateur touche « Mot de passe oublié ? » ; son adresse est pré-remplie.',
            'Il demande le code, puis saisit le code reçu par email.',
            'Il choisit un nouveau mot de passe et valide.',
            'Ses autres appareils sont déconnectés, il reçoit un email de confirmation et arrive sur l’accueil, connecté.',
          ],
        },
      ],
      edgeCases: [
        'Adresse sans compte : demande leurre, comptée dans les plafonds d’envoi ; aucun code ne peut aboutir.',
        'Demande expirée ou trop d’essais en cours de parcours : le front revient à l’étape de l’adresse.',
        'Deux envois simultanés du nouveau mot de passe : un seul aboutit (consommation atomique).',
        'Compte suspendu : le mot de passe est changé, mais l’ouverture de la session est refusée par le plugin Admin (`BANNED_USER`).',
      ],
    },
    technical: {
      overview: [
        'Plugin Better Auth maison `passwordReset` (`src/auth/password-reset/`), qui réutilise les demandes de code de `sign-in-code/challenge.ts` avec le purpose `reset-password`. La réinitialisation par lien de Better Auth (`/request-password-reset`, `/reset-password`) est désactivée.',
        'L’état d’envoi et le renvoi du code passent par les routes communes `/sign-in-code/status` et `/sign-in-code/resend`. Une vérification réussie marque la demande `isVerified: true` sans la consommer ; c’est `complete` qui la consomme.',
      ],
      endpoints: [
        {
          method: 'POST',
          path: '/api/auth/password-reset/request',
          description:
            'Adresse (`{ email }`) : ouvre une demande `reset-password` (vraie ou leurre) ; répond toujours `{ ok: true }`.',
        },
        {
          method: 'POST',
          path: '/api/auth/password-reset/verify',
          description:
            'Code (`{ code }`) : marque la demande vérifiée, sans ouvrir de session.',
        },
        {
          method: 'POST',
          path: '/api/auth/password-reset/complete',
          description:
            'Nouveau mot de passe (`{ newPassword }`) : enregistre, ferme tout, prévient le titulaire et ouvre la session.',
        },
        {
          method: 'GET',
          path: '/api/auth/sign-in-code/status',
          description: 'État de l’envoi du code de la demande en cours.',
        },
        {
          method: 'POST',
          path: '/api/auth/sign-in-code/resend',
          description: 'Renvoi du code, sous les plafonds d’envoi.',
        },
      ],
      socketEvents: [
        {
          name: 'session:ended',
          direction: 'server-to-client',
          description:
            'Émis aux connexions de l’utilisateur quand toutes ses sessions sont fermées : les autres appareils quittent l’application.',
        },
      ],
      models: [
        'Verification',
        'Account',
        'Session',
        'KnownDevice',
        'User',
        'EmailSend',
      ],
      routes: ['/connexion'],
      constants: [
        {
          name: 'SIGN_IN_CODE_TTL_SECONDS',
          value: '600 (10 minutes)',
          description: 'Durée de vie de la demande.',
        },
        {
          name: 'SIGN_IN_CODE_MAX_ATTEMPTS',
          value: '5',
          description: 'Essais de code avant annulation.',
        },
        {
          name: 'AUTH_RATE_LIMIT_PER_MINUTE',
          value: '5',
          description:
            'Appels par adresse IP et par minute sur `/password-reset/complete`.',
        },
      ],
      security: [
        'Aucune adresse révélée : même réponse et même comptage dans les plafonds pour une adresse inconnue.',
        'Limitation de débit : `request` 3 par minute, `verify` 10 par minute, `complete` 5 par minute.',
        'La demande n’est acceptée que si son purpose est `reset-password` (`currentChallenge` avec `isReset`) : un code de connexion n’y sert pas.',
        'Mot de passe haché **avant** la consommation de la demande : un refus de Have I Been Pwned laisse en choisir un autre sans recommencer.',
        'L’email « mot de passe modifié » part hors plafonds (avertissement de sécurité), sans risque d’inondation : chacun suit un code reçu, lui-même plafonné, et saisi.',
      ],
    },
    implementation: {
      overview: [
        'Le front `PasswordResetFlow` remplace le formulaire de connexion sur place ; `usePasswordReset` enchaîne les trois étapes et réutilise `EmailCodeStep` avec une vérification différente (`verifyPasswordResetCode`).',
      ],
      flow: [
        '`request` normalise l’adresse, cherche le compte et appelle `startChallenge` (purpose `reset-password`, `message: null` si aucun compte).',
        '`verify` appelle `checkCode` puis remplace la demande avec `isVerified: true` (verrou optimiste).',
        '`complete` relit la demande, exige `userId` et `isVerified`, contrôle la longueur, hache le mot de passe, consomme la demande et efface le cookie.',
        '`savePassword` met à jour le compte `credential` ou le crée ; `closeEverything` supprime toutes les sessions, émet `signedOutEverywhere$`, oublie tous les appareils de confiance et efface le cookie d’appareil s’il ne sert plus.',
        'L’adresse est marquée vérifiée, `passwordChangedEmail` part en arrière-plan, puis une session est créée pour ce navigateur ; le front appelle `refreshSession`.',
      ],
      decisions: [
        {
          choice: 'Un code plutôt qu’un lien, et sur la même page.',
          reason:
            'Même parcours que la connexion, sans changer d’onglet ni de navigateur ; le lien de Better Auth est désactivé.',
        },
        {
          choice: 'Tout fermer après la réinitialisation.',
          reason:
            'Celui qui réinitialise n’est peut-être pas le titulaire, et un appareil de confiance se reconnecte par email seul : rien ne doit survivre au changement.',
        },
        {
          choice: 'Ouvrir la session sans mettre l’appareil en confiance.',
          reason:
            'Code et nouveau mot de passe valent la connexion d’un nouvel appareil, mais la confiance reste un choix explicite fait à la connexion.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/auth/password-reset/password-reset.plugin.ts',
          role: 'Routes `request`, `verify`, `complete` et fermeture de tout ce qui était ouvert.',
        },
        {
          repo: 'backend',
          path: 'src/auth/sign-in-code/challenge.ts',
          role: 'Demandes de code partagées avec la connexion.',
        },
        {
          repo: 'backend',
          path: 'src/mail/templates/auth-emails.ts',
          role: 'Emails `passwordResetCodeEmail` et `passwordChangedEmail`.',
        },
        {
          repo: 'frontend',
          path: 'src/features/auth/components/password-reset-flow.tsx',
          role: 'Les trois étapes à l’écran.',
        },
        {
          repo: 'frontend',
          path: 'src/features/auth/hooks/use-password-reset.ts',
          role: 'État et appels des trois étapes.',
        },
        {
          repo: 'frontend',
          path: 'src/features/auth/lib/password-reset-client.ts',
          role: 'Pendant client du plugin `passwordReset`.',
        },
      ],
    },
    related: [
      'connexion-appareil-de-confiance',
      'limitation-envoi-emails',
      'mot-de-passe-du-compte',
      'appareils-connectes',
    ],
  },

  // ───────────────────────────────────────────────────────────────────────
  {
    slug: 'connexion-passkey',
    title: 'Connexion par clé d’accès (passkey)',
    category: 'account',
    summary:
      'Se connecter avec son empreinte, son visage ou le code de son appareil, sans email ni mot de passe, grâce à une clé d’accès WebAuthn.',
    status: 'stable',
    since: '2026-11-30',
    audience: ['visitor', 'user'],
    tags: [
      'passkey',
      'clé d’accès',
      'WebAuthn',
      'empreinte',
      'Face ID',
      'sans mot de passe',
    ],
    functional: {
      overview: [
        'Une clé d’accès permet de se connecter d’un geste (empreinte, visage, code de l’appareil), sans rien taper. Elle est liée au domaine de l’application, ce qui la rend inutilisable sur un site imitateur.',
        'Tant que le compte n’a aucune clé, l’accueil propose d’en créer une ; la section « Clés d’accès » du profil permet d’en ajouter et d’en supprimer. Sur la page de connexion, le bouton de clé d’accès est toujours présent, et les clés de l’appareil s’invitent aussi dans les suggestions du champ email.',
      ],
      rules: [
        'Une clé est « découvrable » : l’appareil sait pour quel compte elle vaut, aucune adresse n’est à saisir.',
        'La vérification de l’utilisateur (empreinte, visage ou code) est exigée à chaque connexion.',
        'Une clé d’accès dispense du code envoyé à un nouvel appareil (elle prouve l’appareil), mais pas de la vérification d’une adresse non vérifiée : dans ce cas un code est envoyé et sa saisie ouvre la session.',
        'Les administrateurs n’utilisent pas de clé d’accès : la proposition ne leur est pas faite, et une connexion par clé d’un compte devenu administrateur est refusée (`PASSKEY_NOT_ALLOWED`).',
        'Une session « en tant que » ne peut pas ajouter de clé au compte.',
        'La proposition sur l’accueil peut être repoussée (« Plus tard ») : elle revient après 30 jours.',
        'Une nouvelle clé porte le nom de l’appareil qui l’a créée (« iPhone », « Chrome · Mac ») pour la reconnaître dans le profil.',
      ],
      scenarios: [
        {
          title: 'Créer une clé depuis l’accueil',
          steps: [
            'Connecté, l’utilisateur voit la carte « Créez une clé d’accès » sur l’accueil.',
            'Il touche « Créer » et valide avec son empreinte ou son visage.',
            'La carte disparaît ; la clé apparaît dans la section « Clés d’accès » du profil.',
          ],
        },
        {
          title: 'Se connecter avec sa clé',
          steps: [
            'Sur `/connexion`, l’utilisateur touche le bouton de clé d’accès (ou choisit sa clé dans les suggestions du champ email).',
            'Le système demande l’empreinte ou le visage.',
            'La session s’ouvre et l’accueil s’affiche.',
          ],
        },
      ],
      edgeCases: [
        'Navigateur sans WebAuthn, ou page hors contexte sécurisé : le bouton explique pourquoi la clé est indisponible (`PASSKEY_UNSUPPORTED`, `PASSKEY_INSECURE_CONTEXT`).',
        'Fenêtre du système fermée par l’utilisateur : rien n’est affiché, ce n’est pas une erreur.',
        'Clé supprimée côté serveur mais encore présente sur l’appareil : message `PASSKEY_NOT_FOUND`, invitant à se connecter autrement puis à en créer une nouvelle.',
        'Clé juste mais adresse du compte non vérifiée : l’étape du code s’affiche sans adresse connue (« l’adresse de votre compte »).',
        'Compte suspendu : refus `BANNED_USER`.',
      ],
    },
    technical: {
      overview: [
        'Plugin officiel `@better-auth/passkey`, configuré dans `src/auth/passkeys.ts` avec `residentKey: required` et `userVerification: required`. La partie relying party vaut le domaine du front (`PASSKEY_RP_ID`, par défaut le nom d’hôte de `CLIENT_ORIGIN`) et l’origine attendue est `CLIENT_ORIGIN`.',
        'Deux crochets `afterVerification` ajoutent les règles maison : à l’enregistrement, `assertOwnOrdinarySession` ; à l’authentification, refus si le compte de la clé est administrateur. Le hook `after` de `signInCode` sur `/passkey/verify-authentication` retire la session et envoie un code si l’adresse n’est pas vérifiée.',
      ],
      endpoints: [
        {
          method: 'GET',
          path: '/api/auth/passkey/generate-register-options',
          description: 'Options WebAuthn pour créer une clé (session requise).',
        },
        {
          method: 'POST',
          path: '/api/auth/passkey/verify-registration',
          description:
            'Enregistre la clé publique, après contrôle de la session (ni administrateur, ni « en tant que »).',
        },
        {
          method: 'GET',
          path: '/api/auth/passkey/generate-authenticate-options',
          description: 'Défi WebAuthn pour se connecter.',
        },
        {
          method: 'POST',
          path: '/api/auth/passkey/verify-authentication',
          description:
            'Vérifie la signature et ouvre la session ; adresse non vérifiée : code envoyé, erreur `EMAIL_NOT_VERIFIED`.',
        },
        {
          method: 'GET',
          path: '/api/auth/passkey/list-user-passkeys',
          description: 'Clés du compte connecté (profil, carte de l’accueil).',
        },
        {
          method: 'POST',
          path: '/api/auth/passkey/delete-passkey',
          description: 'Supprime une clé du compte.',
        },
      ],
      socketEvents: [],
      models: ['Passkey', 'Session', 'User'],
      routes: ['/connexion', '/', '/profil'],
      constants: [
        {
          name: 'PASSKEY_RP_ID',
          value: 'nom d’hôte de `CLIENT_ORIGIN` par défaut',
          description:
            'Domaine auquel les clés sont liées ; peut viser le domaine parent en production.',
        },
        {
          name: 'RP_NAME',
          value: 'Chat',
          description: 'Nom affiché par le système lors de la création.',
        },
        {
          name: 'SNOOZE_MS',
          value: '30 jours',
          description:
            'Délai avant que la proposition de l’accueil revienne après « Plus tard » (front, `localStorage`).',
        },
      ],
      security: [
        'La clé privée ne quitte jamais l’appareil : le serveur ne garde que la clé publique et un compteur de signatures (un retour en arrière trahirait une clé copiée).',
        'Liée au domaine (`rpID`) et à l’origine du front : insensible à l’hameçonnage.',
        'Seul un compte ordinaire, depuis sa propre session, ajoute une clé : un administrateur ne peut pas se ménager un accès durable via « en tant que ».',
        'Une adresse non vérifiée passe toujours par le code, quelle que soit la méthode de connexion.',
      ],
    },
    implementation: {
      overview: [
        'Côté front, `usePasskeySignIn` lance un seul appel par page : en remplissage automatique (`autoFill: true`) si le navigateur le permet, et au clic sur le bouton de `SignInAlternatives`. `PasskeyInvite` (accueil) et `PasskeySettings` (profil) créent les clés avec `addPasskey`.',
      ],
      flow: [
        'Le front vérifie la prise en charge (`isPasskeySupported`) et, si possible, propose les clés dans le champ email (`autoComplete="email webauthn"`).',
        '`authClient.signIn.passkey()` récupère le défi, sollicite l’authentificateur, puis appelle `/passkey/verify-authentication`.',
        'Le crochet `authentication.afterVerification` retrouve la clé par `credentialID` et refuse un compte administrateur.',
        'Better Auth ouvre la session ; si l’adresse n’est pas vérifiée, `signInCode` la retire et lance une demande `verify-email`.',
        'Le front affiche alors `EmailCodeStep` (`needsCode`), sinon la page redirige dès que la session est vue.',
      ],
      decisions: [
        {
          choice:
            'Clés découvrables et vérification de l’utilisateur obligatoires.',
          reason:
            'Rien à taper pour se connecter, et un appareil volé déverrouillé ne suffit pas sans empreinte, visage ou code.',
        },
        {
          choice: 'Pas de clé d’accès pour les administrateurs.',
          reason:
            'Un administrateur se connecte toujours avec son mot de passe, comme pour l’email seul et le QR code.',
        },
        {
          choice: 'Proposer la clé sur l’accueil plutôt qu’à l’inscription.',
          reason:
            'La création demande un geste système ; elle n’est déclenchée qu’au clic sur « Créer », et peut être repoussée 30 jours.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/auth/passkeys.ts',
          role: 'Configuration du plugin passkey et règles d’accès.',
        },
        {
          repo: 'backend',
          path: 'src/auth/session-guards.ts',
          role: '`assertOwnOrdinarySession` : ni administrateur, ni « en tant que ».',
        },
        {
          repo: 'backend',
          path: 'src/auth/sign-in-code/sign-in-code.plugin.ts',
          role: 'Code exigé après une clé d’accès si l’adresse n’est pas vérifiée.',
        },
        {
          repo: 'frontend',
          path: 'src/features/auth/hooks/use-passkey-sign-in.ts',
          role: 'Connexion par clé : remplissage automatique, bouton, erreurs.',
        },
        {
          repo: 'frontend',
          path: 'src/features/auth/components/passkey-invite.tsx',
          role: 'Proposition de création sur l’accueil.',
        },
        {
          repo: 'frontend',
          path: 'src/features/profile/components/passkey-settings.tsx',
          role: 'Liste, ajout et suppression des clés dans le profil.',
        },
        {
          repo: 'frontend',
          path: 'src/features/auth/lib/passkeys.ts',
          role: 'Prise en charge, annulation, nom de l’appareil.',
        },
      ],
    },
    related: [
      'connexion-appareil-de-confiance',
      'connexion-qr-code',
      'inscription-verification-email',
      'page-profil',
    ],
  },

  // ───────────────────────────────────────────────────────────────────────
  {
    slug: 'connexion-qr-code',
    title: 'Connexion d’un ordinateur par QR code',
    category: 'account',
    summary:
      'Se connecter sur un ordinateur en scannant, avec son téléphone déjà connecté, le QR code affiché sur la page de connexion, puis en confirmant « Oui, c’est moi ».',
    status: 'stable',
    since: '2026-11-30',
    audience: ['visitor', 'user'],
    tags: [
      'QR code',
      'connexion',
      'téléphone',
      'ordinateur',
      'sans mot de passe',
    ],
    functional: {
      overview: [
        'Sur grand écran, la page de connexion propose « QR code » : une fenêtre affiche un code renouvelé automatiquement. L’utilisateur le scanne avec l’appareil photo de son téléphone, où il est déjà connecté : la page `/connecter/[code]` s’ouvre et montre quel appareil demande à se connecter (« Chrome · Windows ») et sur quel compte.',
        'Il confirme explicitement (« Oui, c’est moi ») ou refuse. Confirmée, la session s’ouvre sur l’ordinateur. **Voir le QR code ne suffit pas** : seul l’ordinateur qui l’a affiché détient le secret qui permet de recevoir la session.',
      ],
      rules: [
        'Un QR code vaut 30 secondes ; l’ordinateur en demande un nouveau 3 secondes avant l’expiration, si bien qu’il ne « meurt » jamais à l’écran.',
        'Une fois scanné, le téléphone a 60 secondes pour confirmer ; la demande lui est réservée (un autre téléphone reçoit `QR_LOGIN_TAKEN`).',
        'Après confirmation ou refus, l’ordinateur a 15 secondes pour l’apprendre ; il interroge le serveur toutes les 1,5 seconde.',
        'Chaque demande est à usage unique : remise à l’ordinateur, refusée ou expirée, elle disparaît.',
        'Seul un compte ordinaire, depuis sa propre session, peut connecter un ordinateur ainsi : ni administrateur, ni session « en tant que » (`QR_LOGIN_NOT_ALLOWED`).',
        'Le compte est revérifié au moment de remettre la session : supprimé, devenu administrateur ou à l’adresse non vérifiée, la demande est traitée comme refusée.',
        'Sur mobile, le QR code n’est pas proposé (on y est déjà, sur le téléphone), et rien n’est demandé au serveur.',
      ],
      scenarios: [
        {
          title: 'Connecter son ordinateur',
          steps: [
            'Sur l’ordinateur, l’utilisateur ouvre `/connexion` et choisit « QR code ».',
            'Il scanne le code avec l’appareil photo de son téléphone : la page « Un ordinateur demande à ouvrir votre compte » s’ouvre, avec le nom de l’appareil et le compte.',
            'L’ordinateur affiche « Confirmez sur votre téléphone ».',
            'Il touche « Oui, c’est moi » : l’ordinateur affiche « C’est vous ! » et ouvre la session.',
          ],
        },
        {
          title: 'Refuser une demande suspecte',
          steps: [
            'Le téléphone affiche une demande que l’utilisateur n’attendait pas.',
            'Il touche « Non, ce n’est pas moi » : rien n’est ouvert, l’ordinateur affiche « Connexion refusée » et propose un nouveau code.',
          ],
        },
      ],
      edgeCases: [
        'Téléphone non connecté : la page `/connecter/[code]` renvoie vers la connexion, puis y ramène.',
        'Code expiré ou déjà utilisé : « Ce code a expiré ou a déjà servi », il faut en afficher un nouveau sur l’ordinateur.',
        'Onglet de l’ordinateur masqué : plus aucune requête ; au retour, un code neuf.',
        'Rouvrir la page de confirmation sur le même compte ne change rien (le code reste réservé à ce compte).',
        'Trop de demandes en cours sur le serveur (plus de 10 000) : `QR_LOGIN_BUSY`.',
        'Redémarrage du serveur : les demandes en cours, gardées en mémoire, sont perdues ; l’ordinateur en redemande une.',
      ],
    },
    technical: {
      overview: [
        'Plugin Better Auth maison `qrLogin` avec un magasin en mémoire (`QrLoginStore`) indexé par `code` (public, porté par le QR code) et par `secret` (connu de l’ordinateur seul). États : `pending`, `scanned`, `approved`, `denied`, chacun avec sa propre échéance.',
        'La session remise à l’ordinateur est une session Better Auth ordinaire (`createSession` + `setSessionCookie`) : hooks de session, suspension des comptes, cookie httpOnly et limitation de débit s’appliquent.',
      ],
      endpoints: [
        {
          method: 'POST',
          path: '/api/auth/qr-login/start',
          description:
            'L’ordinateur demande un code (`{ replaces? }` abandonne le précédent) ; réponse `{ code, secret, expiresAt }`.',
        },
        {
          method: 'POST',
          path: '/api/auth/qr-login/poll',
          description:
            'L’ordinateur interroge avec son `secret` : `pending`, `scanned`, `denied`, `expired`, ou `signed-in` avec cookie de session posé.',
        },
        {
          method: 'POST',
          path: '/api/auth/qr-login/scan',
          description:
            'Le téléphone connecté ouvre le code ; réponse : nom de l’appareil demandeur et échéance.',
        },
        {
          method: 'POST',
          path: '/api/auth/qr-login/confirm',
          description: 'Le téléphone confirme ou refuse (`{ code, approve }`).',
        },
      ],
      socketEvents: [],
      models: ['Session', 'User'],
      routes: ['/connexion', '/connecter/[code]'],
      constants: [
        {
          name: 'QR_LOGIN_TTL_MS',
          value: '30 000 (30 s)',
          description: 'Durée de validité d’un QR code non scanné.',
        },
        {
          name: 'QR_LOGIN_CONFIRM_MS',
          value: '60 000 (60 s)',
          description: 'Temps laissé au téléphone pour confirmer.',
        },
        {
          name: 'QR_LOGIN_SETTLE_MS',
          value: '15 000 (15 s)',
          description: 'Temps laissé à l’ordinateur pour apprendre l’issue.',
        },
        {
          name: 'QR_LOGIN_TOKEN_BYTES',
          value: '32',
          description:
            'Aléa du code et du secret (256 bits, 43 caractères base64url).',
        },
        {
          name: 'QR_LOGIN_MAX_PENDING',
          value: '10 000',
          description: 'Demandes simultanées au plus, pour borner la mémoire.',
        },
        {
          name: 'QR_LOGIN_POLL_MS',
          value: '1 500',
          description: 'Rythme d’interrogation de l’ordinateur (front).',
        },
        {
          name: 'QR_LOGIN_RENEW_BEFORE_MS',
          value: '3 000',
          description: 'Avance du renouvellement du QR code (front).',
        },
      ],
      security: [
        'Séparation code / secret : voir ou photographier le QR code ne permet pas d’ouvrir la session confirmée.',
        'Confirmation explicite sur le téléphone, avec une mise en garde : ne confirmer que devant son propre écran, personne ne doit demander de scanner.',
        'Limitation de débit : `start` 10 par minute, `poll` 60 par minute, `scan` et `confirm` 20 par minute ; forme des jetons validée par `QR_LOGIN_TOKEN_PATTERN`.',
        'La page `/connecter/[code]` n’est jamais indexée et n’envoie pas d’en-tête `Referer` (`referrer: no-referrer`) : le code ne fuit pas.',
        'Le téléphone ayant déjà une session (donc une adresse vérifiée), l’ordinateur n’a pas besoin du code envoyé par email ; l’adresse est néanmoins revérifiée au moment du `poll`.',
      ],
    },
    implementation: {
      overview: [
        'Côté ordinateur, `useQrLogin` enchaîne `start` puis `poll` toutes les 1,5 seconde et renouvelle le code avant son expiration ; le secret ne quitte jamais l’onglet. Le panneau `QrLoginPanel` affiche le QR code sur fond clair (même en thème sombre, pour les appareils photo) et un voile selon l’état.',
        'Côté téléphone, `DeviceLoginPage` est protégée par `SessionGate`, appelle `scan` dès l’ouverture, affiche un compte à rebours et envoie la réponse.',
      ],
      flow: [
        'L’ordinateur appelle `/qr-login/start` ; le serveur crée une demande `pending` pour l’appareil décrit par son `User-Agent`.',
        'Le QR code encode `<origine>/connecter/<code>`.',
        'Le téléphone ouvre l’URL ; `/qr-login/scan` réserve la demande à son compte (`scanned`, 60 s).',
        'L’utilisateur confirme ; `/qr-login/confirm` passe la demande à `approved` (ou `denied`) pour 15 s.',
        'Au `poll` suivant, l’ordinateur reçoit l’issue une seule fois ; si `approved`, le serveur relit le compte, crée la session, pose le cookie et répond `signed-in`.',
        'Le client notifie `$sessionSignal` ; `AuthPage` voit la session et redirige.',
      ],
      decisions: [
        {
          choice: 'Interrogation périodique plutôt que temps réel.',
          reason:
            'L’ordinateur n’a pas de session et donc pas de connexion Socket.IO authentifiée ; une requête toutes les 1,5 s, page visible seulement, reste légère.',
        },
        {
          choice: 'Stockage en mémoire, à usage unique.',
          reason:
            'Les demandes ne vivent que quelques secondes ; un redémarrage les efface sans conséquence, et le plafond de 10 000 borne la mémoire face à une page publique.',
        },
        {
          choice: 'Confirmation explicite plutôt que connexion au scan.',
          reason:
            'C’est ce geste qui protège le compte contre un QR code présenté par un tiers (hameçonnage par QR code).',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/auth/qr-login/qr-login.plugin.ts',
          role: 'Routes `start`, `poll`, `scan`, `confirm`.',
        },
        {
          repo: 'backend',
          path: 'src/auth/qr-login/qr-login-store.ts',
          role: 'Machine à états en mémoire, par code et par secret.',
        },
        {
          repo: 'backend',
          path: 'src/auth/qr-login/qr-login.constants.ts',
          role: 'Délais, taille des jetons, plafond de demandes.',
        },
        {
          repo: 'backend',
          path: 'src/auth/device-label.ts',
          role: 'Nom lisible de l’appareil demandeur.',
        },
        {
          repo: 'frontend',
          path: 'src/features/auth/hooks/use-qr-login.ts',
          role: 'Demande, interrogation et renouvellement côté ordinateur.',
        },
        {
          repo: 'frontend',
          path: 'src/features/auth/components/qr-login-panel.tsx',
          role: 'QR code et voiles d’état sur l’ordinateur.',
        },
        {
          repo: 'frontend',
          path: 'src/features/auth/components/device-login-page.tsx',
          role: 'Page de confirmation sur le téléphone.',
        },
        {
          repo: 'frontend',
          path: 'src/app/connecter/[code]/page.tsx',
          role: 'Route Next.js, non indexée, sans `Referer`.',
        },
      ],
    },
    related: [
      'connexion-appareil-de-confiance',
      'connexion-passkey',
      'appareils-connectes',
    ],
  },

  // ───────────────────────────────────────────────────────────────────────
  {
    slug: 'appareils-connectes',
    title: 'Mes appareils connectés',
    category: 'account',
    summary:
      'Voir chaque appareil connecté au compte (« iPhone · Paris · il y a 2 min ») et en déconnecter un, ou tous les autres d’un coup, par exemple après la perte d’un téléphone.',
    status: 'stable',
    since: '2026-11-30',
    audience: ['user'],
    tags: [
      'appareils',
      'sessions',
      'déconnexion à distance',
      'téléphone perdu',
      'sécurité',
      'profil',
    ],
    functional: {
      overview: [
        'La section « Appareils connectés » du profil liste les sessions ouvertes du compte : type d’appareil, nom lisible (« iPhone », « Chrome · Windows »), ville approximative si connue, dernière activité, et pastilles « cet appareil », « en ligne » et « appareil de confiance ».',
        'L’utilisateur peut déconnecter un appareil, ou tous les autres d’un coup, après confirmation. L’appareil déconnecté cesse **aussitôt** de recevoir messages et notifications, et s’il était de confiance, il ne l’est plus : l’adresse email ne suffit plus pour y revenir.',
      ],
      rules: [
        'Un appareil correspond à une session encore valable ; les sessions « en tant que » ouvertes par un administrateur ne sont pas listées.',
        'L’ordre : cet appareil d’abord, puis ceux en ligne, puis du plus récent au plus ancien.',
        'Cet appareil ne se déconnecte pas depuis la liste (`DEVICE_IS_CURRENT`) : il faut utiliser « Se déconnecter ».',
        '« Déconnecter les autres appareils » laisse celui-ci connecté et retire la confiance à tous les autres appareils du compte, y compris ceux déjà déconnectés.',
        'Déconnecter un appareil supprime sa session, ferme ses connexions temps réel, arrête ses notifications push et lui retire la confiance.',
        'Seul le titulaire, depuis sa propre session, déconnecte ses appareils (`DEVICES_NOT_ALLOWED` pour une session « en tant que »).',
        'La liste se rafraîchit toutes les 30 secondes tant que la page est visible ; jamais d’adresse IP affichée.',
      ],
      scenarios: [
        {
          title: 'Téléphone perdu',
          steps: [
            'Depuis son ordinateur, l’utilisateur ouvre son profil, section « Appareils connectés ».',
            'Il touche « Déconnecter » sur la ligne « iPhone » et confirme.',
            'La ligne disparaît ; sur le téléphone, l’application revient aussitôt à la page de connexion et le mot de passe y sera demandé.',
          ],
        },
      ],
      edgeCases: [
        'L’appareil visé est déjà déconnecté (expiré, déconnecté ailleurs) : la réponse est un succès, le résultat étant le même.',
        'Identifiant d’une session d’un autre compte : ignoré, on ne cherche que parmi ses propres sessions.',
        'Appareil hors ligne au moment de la déconnexion : à son retour, la reconnexion temps réel est refusée (`UNAUTHORIZED`) et la page renvoie vers la connexion.',
        'Échec du serveur : la ligne effacée par anticipation réapparaît (liste relue) et l’erreur est affichée.',
      ],
    },
    technical: {
      overview: [
        'Plugin Better Auth maison `devices`. Chaque session porte des champs ajoutés : `lastActiveAt`, `location` (ville donnée par un proxy de confiance via `GEO_CITY_HEADER`) et `deviceTokenHash`, renseignés à la création par `sessionHooks` et non modifiables par le client.',
        '`sessionActivity` (en mémoire) suit les connexions Socket.IO de chaque session : « en ligne », écriture de la dernière activité au plus une fois par minute, et fermeture immédiate des connexions d’une session supprimée. Le cache de session dans un cookie est désactivé (`cookieCache: { enabled: false }`) : une session supprimée cesse de valoir à la requête suivante.',
      ],
      endpoints: [
        {
          method: 'GET',
          path: '/api/auth/devices/list',
          description:
            'Sessions valables du compte, sous forme de `DeviceView` (jamais de jeton ni d’IP).',
        },
        {
          method: 'POST',
          path: '/api/auth/devices/revoke',
          description:
            'Déconnecte une autre session du compte (`{ id }`) et oublie l’appareil de confiance associé.',
        },
        {
          method: 'POST',
          path: '/api/auth/devices/revoke-others',
          description:
            'Déconnecte toutes les autres sessions et ne garde que ce navigateur comme appareil de confiance ; renvoie `{ count }`.',
        },
      ],
      socketEvents: [
        {
          name: 'session:ended',
          direction: 'server-to-client',
          description:
            'Envoyé à chaque connexion d’une session supprimée juste avant sa fermeture ; le front relit la session et quitte vers la connexion.',
        },
      ],
      models: ['Session', 'KnownDevice', 'PushSubscription'],
      routes: ['/profil'],
      constants: [
        {
          name: 'WRITE_EVERY_MS',
          value: '60 000 (1 minute)',
          description:
            'Écriture de `lastActiveAt` au plus une fois par minute et par session.',
        },
        {
          name: 'REFRESH_MS',
          value: '30 000 (30 s)',
          description: 'Rafraîchissement de la liste côté front.',
        },
        {
          name: 'GEO_CITY_HEADER',
          value: 'non défini par défaut (ex. `cf-ipcity`)',
          description: 'En-tête du proxy donnant la ville de la session.',
        },
      ],
      security: [
        'Le client ne manipule que des identifiants de session ; les jetons ne quittent jamais le serveur, et la cible est cherchée parmi les sessions du compte.',
        'Les sessions « en tant que » ne peuvent ni lister comme siennes ni déconnecter les appareils du titulaire.',
        'Limitation de débit : `revoke` et `revoke-others` à 20 par minute.',
        'Les abonnements push sont liés à la session (suppression en cascade) : un appareil déconnecté ne reçoit plus de notification.',
      ],
    },
    implementation: {
      overview: [
        'La suppression passe toujours par `internalAdapter.deleteSession`, une session à la fois : le hook `delete.after` de `sessionHooks` appelle `sessionActivity.end`, qui émet `session:ended` puis ferme chaque socket de cette session.',
        'Côté front, `useConnectedDevices` efface la ligne par anticipation et relit la liste en cas d’échec ; `SessionEndedListener` relit la session à l’annonce `session:ended` ou à un refus `UNAUTHORIZED`, et `SessionGate` renvoie alors vers la connexion.',
      ],
      flow: [
        'À la création d’une session, `sessionHooks.create.before` note `lastActiveAt`, la ville et l’empreinte du jeton d’appareil de confiance du navigateur.',
        'À chaque connexion Socket.IO, `authenticateSocket` valide le cookie de session et appelle `sessionActivity.track`.',
        '`/devices/list` lit les sessions (`listSessions`), écarte les expirées et les « en tant que », et calcule `isOnline` et `isTrusted`.',
        '`/devices/revoke` vérifie la session du titulaire, refuse la session courante, supprime la cible et appelle `knownDeviceStore.forgetByHash`.',
        'Le hook de suppression ferme aussitôt les sockets de la session ; l’appareil perdu reçoit `session:ended`.',
      ],
      decisions: [
        {
          choice: 'Une session = un appareil.',
          reason:
            'Pas de nouvelle table : Better Auth fournit déjà le cycle de vie, il suffit d’ajouter des champs d’affichage.',
        },
        {
          choice: 'Désactiver le cache de session en cookie.',
          reason:
            'Une session déconnectée à distance doit cesser de valoir aussitôt, pas 5 minutes plus tard.',
        },
        {
          choice: 'Retirer la confiance à l’appareil déconnecté.',
          reason:
            'Sinon un téléphone perdu, appareil de confiance, se reconnecterait avec la seule adresse email.',
        },
        {
          choice:
            'Ville fournie par un proxy de confiance, jamais l’adresse IP.',
          reason:
            'Assez pour reconnaître un appareil, sans géolocaliser soi-même ni exposer l’IP.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/auth/devices/devices.plugin.ts',
          role: 'Routes `list`, `revoke`, `revoke-others`.',
        },
        {
          repo: 'backend',
          path: 'src/auth/devices/session-hooks.ts',
          role: 'Champs notés à la création de session, fermeture à la suppression.',
        },
        {
          repo: 'backend',
          path: 'src/auth/session-activity.ts',
          role: 'Suivi en mémoire des connexions temps réel par session.',
        },
        {
          repo: 'backend',
          path: 'src/auth/socket-auth.ts',
          role: 'Authentification des sockets par le cookie de session.',
        },
        {
          repo: 'backend',
          path: 'src/auth/device-label.ts',
          role: 'Type et nom lisible de l’appareil à partir du `User-Agent`.',
        },
        {
          repo: 'frontend',
          path: 'src/features/profile/components/connected-devices.tsx',
          role: 'Section du profil, avec confirmations.',
        },
        {
          repo: 'frontend',
          path: 'src/features/profile/hooks/use-connected-devices.ts',
          role: 'Chargement, rafraîchissement et déconnexions optimistes.',
        },
        {
          repo: 'frontend',
          path: 'src/features/auth/components/session-ended-listener.tsx',
          role: 'Réaction à `session:ended` et aux refus de reconnexion.',
        },
      ],
    },
    related: [
      'deconnexion-propre',
      'connexion-appareil-de-confiance',
      'notifications-push',
      'connexion-en-tant-que',
    ],
  },

  // ───────────────────────────────────────────────────────────────────────
  {
    slug: 'limitation-envoi-emails',
    title: 'Limitation des envois d’emails',
    category: 'account',
    summary:
      'Plafonner les emails déclenchés par des visiteurs (codes, alertes) par destinataire, par adresse IP et pour toute l’application, pour empêcher l’envoi de milliers d’emails en peu de temps.',
    status: 'stable',
    since: '2026-12-02',
    audience: ['visitor', 'user', 'admin'],
    tags: [
      'rate limiting',
      'quota',
      'emails',
      'fraude',
      'anti-abus',
      'budget',
      'limitation de débit',
    ],
    functional: {
      overview: [
        'Les emails que n’importe quel visiteur peut déclencher (codes de connexion, d’inscription, de mot de passe oublié, alertes de connexion inhabituelle) passent par trois plafonds : par destinataire, par adresse IP, et pour toute l’application. Le but : qu’un attaquant ne puisse ni inonder une boîte, ni faire envoyer des milliers d’emails aux frais de l’application.',
        'Quand un plafond est atteint, la demande existe quand même : l’interface le dit franchement (« Beaucoup de codes ont été demandés récemment… ») et affiche un décompte jusqu’à ce qu’un nouveau code puisse partir. Le dernier code reçu reste valable.',
      ],
      rules: [
        'Par destinataire, l’attente avant l’email suivant s’allonge : 30 s après le 1er, 60 s après le 2e, 2 min après le 3e, 5 min après le 4e, puis 15 min.',
        'Au plus 8 emails par destinataire sur 24 heures glissantes.',
        'Au plus 10 emails par adresse IP et par heure, et 30 par jour.',
        'Pour toute l’application : 200 par heure et 1 000 par jour par défaut, réglables (`MAIL_HOURLY_LIMIT`, `MAIL_DAILY_LIMIT`).',
        'Le plus long des délais imposés l’emporte ; c’est lui que le front affiche.',
        'Une demande leurre (adresse sans compte) est comptée exactement comme une vraie.',
        'Le renvoi d’un code est en plus limité à 3 appels par minute et par adresse IP, et refusé si l’attente n’est pas écoulée (`SIGN_IN_CODE_RESEND_TOO_SOON`).',
        'Les tentatives d’inscription et de connexion sont limitées à 5 par minute et par adresse IP (limitation de débit de Better Auth).',
      ],
      scenarios: [
        {
          title: 'Redemander un code trop souvent',
          steps: [
            'L’utilisateur demande un code ; le champ affiche « Renvoyer dans 30 s ».',
            'Il redemande à la fin du décompte : le code part, la prochaine attente passe à 60 s, puis 2 min…',
            'Au-delà du plafond, « Renvoyer » ne fait partir aucun email : l’étape explique que les envois sont espacés, que le dernier code reste valable, et redémarre le décompte avec l’attente imposée par le serveur.',
          ],
        },
      ],
      edgeCases: [
        'Plafond global atteint (attaque probable) : plus aucun email déclenché par un visiteur ne part jusqu’à ce que la fenêtre se libère ; le serveur journalise une erreur au plus une fois par minute.',
        'Appel interne sans adresse IP : seuls les plafonds par destinataire et global s’appliquent.',
        'Plusieurs instances du serveur : les compteurs, en base, sont partagés et survivent aux redémarrages.',
        'Email « mot de passe modifié » : volontairement hors plafonds (avertissement de sécurité consécutif à un code déjà plafonné).',
      ],
    },
    technical: {
      overview: [
        'Le module `src/mail/` expose `mailer.sendWithinQuota`, seule porte des emails déclenchés par un visiteur. Il réserve l’envoi dans la table `email_send` (empreintes HMAC du destinataire et de l’IP, date), puis envoie en arrière-plan sans faire attendre la réponse.',
        'La décision est une fonction pure (`decideMailQuota`), testée à part, qui renvoie soit `allowed` avec le délai avant le prochain envoi au même destinataire (`nextIn`), soit un refus avec la raison et `retryIn`. Les demandes de code enregistrent `isSent` et `resendAt`, exposés au front par `/sign-in-code/status`.',
        'En complément, la limitation de débit HTTP de Better Auth est activée en développement comme en production, avec stockage en base (table `rate_limit`).',
      ],
      endpoints: [
        {
          method: 'GET',
          path: '/api/auth/sign-in-code/status',
          description: '`isSent` et `resendIn` de la demande en cours.',
        },
        {
          method: 'POST',
          path: '/api/auth/sign-in-code/resend',
          description:
            'Renvoi sous plafonds : `{ isSent, resendIn }` ; refusé, l’ancien code reste valable.',
        },
      ],
      socketEvents: [],
      models: ['EmailSend', 'RateLimit', 'Verification'],
      routes: ['/inscription', '/connexion'],
      constants: [
        {
          name: 'DEFAULT_QUOTA_LIMITS.recipientBackoffSeconds',
          value: '[30, 60, 120, 300, 900]',
          description:
            'Attente progressive entre deux emails au même destinataire.',
        },
        {
          name: 'DEFAULT_QUOTA_LIMITS.recipientPerDay',
          value: '8',
          description: 'Emails au plus par destinataire sur 24 h.',
        },
        {
          name: 'DEFAULT_QUOTA_LIMITS.ipPerHour / ipPerDay',
          value: '10 / 30',
          description: 'Emails au plus par adresse IP.',
        },
        {
          name: 'MAIL_HOURLY_LIMIT',
          value: '200 (défaut)',
          description: 'Plafond global horaire, variable d’environnement.',
        },
        {
          name: 'MAIL_DAILY_LIMIT',
          value: '1000 (défaut)',
          description: 'Plafond global quotidien, variable d’environnement.',
        },
        {
          name: 'QUOTA_LOCK_KEY',
          value: '74521903',
          description:
            'Clé du verrou PostgreSQL `pg_advisory_xact_lock` qui sérialise les réservations.',
        },
        {
          name: 'AUTH_RATE_LIMIT_PER_MINUTE',
          value: '5',
          description:
            'Limitation de débit par IP sur l’inscription, la connexion et les routes sensibles.',
        },
      ],
      security: [
        'Ni adresse email ni IP en clair dans `email_send` : des empreintes HMAC-SHA256 liées au secret du serveur ; les lignes de plus de 24 h sont effacées à chaque réservation.',
        'Réservation sous verrou consultatif PostgreSQL : deux demandes simultanées ne peuvent pas passer toutes deux sous un plafond.',
        'L’adresse IP vient de l’en-tête `x-client-ip`, réécrit par le serveur à partir de `req.ip`, jamais fourni par le client. Derrière un hébergeur, `TRUST_PROXY` (nombre de proxys de confiance) permet à Express de lire la vraie IP dans `X-Forwarded-For`.',
        'Un échec d’envoi est journalisé sans le contenu (qui peut porter un code) et jamais propagé : sa durée ne trahit pas l’existence d’un compte.',
      ],
    },
    implementation: {
      overview: [
        'Le choix du transport (`console` par défaut hors production, `mailtrap` ou `smtp`) et les plafonds globaux sont lus au démarrage par `loadMailConfig` ; une configuration incomplète arrête le serveur avec le nom de la variable en cause.',
      ],
      flow: [
        '`startChallenge` ou `resendSignInCode` appelle `dispatch`, qui appelle `mailer.sendWithinQuota(message, { recipient, ip })`.',
        '`quota.reserve` ouvre une transaction, prend le verrou consultatif, purge les envois de plus de 24 h et lit l’historique du destinataire, de l’IP et global.',
        '`decideMailQuota` calcule le plus long délai imposé ; si l’envoi est permis, une ligne `email_send` est créée.',
        'Autorisé : l’email part en arrière-plan ; la demande enregistre `isSent: true` et `resendAt` = maintenant + `nextIn`.',
        'Refusé : rien ne part (journalisation si la cause est globale) ; la demande garde son code et enregistre `resendAt` = maintenant + `retryIn`.',
        'Le front (`useSignInCode`) affiche le décompte reçu ; sur refus (`isSent: false`), il signale l’espacement et relance le champ avec la nouvelle attente.',
      ],
      decisions: [
        {
          choice:
            'Trois plafonds cumulés plutôt qu’une simple limite de débit HTTP.',
          reason:
            'La limite par IP seule ne protège pas une boîte visée depuis de nombreuses IP, la limite par destinataire seule ne protège pas le budget ; le plafond global borne la facture quoi qu’il arrive.',
        },
        {
          choice: 'Compteurs en base plutôt qu’en mémoire.',
          reason:
            'Partagés entre instances et conservés au redémarrage ; quelques milliers d’emails par jour au plus rendent le verrou imperceptible.',
        },
        {
          choice: 'Dire franchement que le code n’est pas parti.',
          reason:
            'Afficher « Envoyé » sans envoi pousserait l’utilisateur à réessayer en boucle ; le décompte vient du serveur, seule source de vérité.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/mail/mail-quota.policy.ts',
          role: 'Décision pure : plafonds, attente progressive, raison du refus.',
        },
        {
          repo: 'backend',
          path: 'src/mail/mail-quota.ts',
          role: 'Réservation transactionnelle dans `email_send`, empreintes HMAC.',
        },
        {
          repo: 'backend',
          path: 'src/mail/mailer.ts',
          role: '`sendWithinQuota`, envoi en arrière-plan, alerte de plafond global.',
        },
        {
          repo: 'backend',
          path: 'src/mail/mail.config.ts',
          role: 'Transport et plafonds globaux lus dans l’environnement.',
        },
        {
          repo: 'backend',
          path: 'src/auth/sign-in-code/challenge.ts',
          role: '`dispatch` : envoi sous plafonds et calcul de `resendAt`.',
        },
        {
          repo: 'backend',
          path: 'src/auth/client-ip.ts',
          role: 'Dépôt de l’IP du client dans `x-client-ip`.',
        },
        {
          repo: 'frontend',
          path: 'src/features/auth/hooks/use-sign-in-code.ts',
          role: 'Décompte et état « plafonné » côté client.',
        },
        {
          repo: 'frontend',
          path: 'src/features/auth/components/email-code-step.tsx',
          role: 'Messages d’espacement des envois.',
        },
      ],
    },
    related: [
      'inscription-verification-email',
      'connexion-appareil-de-confiance',
      'mot-de-passe-oublie',
    ],
  },

  // ───────────────────────────────────────────────────────────────────────
  {
    slug: 'deconnexion-propre',
    title: 'Déconnexion propre',
    category: 'account',
    summary:
      'Se déconnecter en choisissant de garder ou non cet appareil comme appareil de confiance, sans laisser aucune trace du compte à l’écran ni en mémoire.',
    status: 'stable',
    since: '2026-12-01',
    audience: ['user'],
    tags: [
      'déconnexion',
      'appareil de confiance',
      'appareil partagé',
      'sécurité',
      'vie privée',
    ],
    functional: {
      overview: [
        '« Se déconnecter » (accueil ou profil) ouvre une confirmation. Si l’appareil est de confiance pour le compte, un interrupteur **« garder cet appareil »** apparaît, **désactivé par défaut** : sans geste de l’utilisateur, l’appareil est oublié et le mot de passe y sera demandé.',
        'La déconnexion est « propre » : l’appareil cesse d’abord de recevoir les notifications du compte, la session est fermée, les vocaux non envoyés gardés sur l’appareil sont effacés, puis la page est entièrement rechargée sur une page de connexion vierge. Sur un appareil partagé, la personne suivante ne voit rien du compte précédent.',
      ],
      rules: [
        'La déconnexion demande une confirmation.',
        'L’interrupteur n’apparaît que si l’appareil est de confiance pour le compte ; sa valeur par défaut est « ne pas garder ».',
        'Sans « garder », le serveur oublie ce navigateur pour ce compte ; le cookie d’appareil est effacé s’il ne sert plus à aucun autre compte.',
        'Les notifications push de cet appareil sont désactivées avant la fermeture de la session.',
        'En cas d’échec (réseau), l’utilisateur reste connecté : jamais de déconnexion qui garderait l’appareil de confiance contre son avis.',
        'Après la déconnexion, retour à `/connexion` par un rechargement complet, et effacement des brouillons vocaux de l’appareil.',
        'Toute page réservée dont la session a disparu (fermée depuis un autre appareil) renvoie vers une page de connexion vierge, qui ramènera ensuite à la page d’origine.',
      ],
      scenarios: [
        {
          title: 'Se déconnecter d’un ordinateur partagé',
          steps: [
            'L’utilisateur touche « Se déconnecter ».',
            'La confirmation s’ouvre ; l’interrupteur pour garder l’appareil est désactivé.',
            'Il confirme : la page de connexion s’affiche, vide ; l’ordinateur n’est plus de confiance.',
          ],
        },
        {
          title: 'Se déconnecter de son propre téléphone',
          steps: [
            'L’utilisateur active l’interrupteur (« Votre adresse suffira pour revenir sur cet appareil »).',
            'Il confirme : la session se ferme, l’appareil reste de confiance ; au retour, l’adresse seule suffit.',
          ],
        },
      ],
      edgeCases: [
        'Appareil non de confiance : aucun interrupteur ; la déconnexion se fait par la même route d’oubli, sans effet sur la confiance.',
        'Navigateur de confiance pour deux comptes : oublier l’un laisse le cookie en place pour l’autre.',
        'Session fermée à distance pendant que l’application est ouverte : `session:ended` déclenche la relecture de la session et le retour à la connexion.',
      ],
    },
    technical: {
      overview: [
        'Deux routes selon le choix : `/sign-out` de Better Auth (garder l’appareil) ou `/known-device/forget` du plugin `knownDevices` (oublier ce navigateur pour le compte, supprimer la session et son cookie). La confiance est relue à chaque ouverture de la confirmation (`/known-device/status`).',
        'Côté front, `leaveToSignIn` quitte par `window.location.replace` plutôt que par une navigation de l’application, qui garderait en mémoire les pages visitées et leur état (`cacheComponents`).',
      ],
      endpoints: [
        {
          method: 'POST',
          path: '/api/auth/sign-out',
          description:
            'Route Better Auth : ferme la session, l’appareil reste de confiance.',
        },
        {
          method: 'POST',
          path: '/api/auth/known-device/forget',
          description:
            'Ferme la session et oublie ce navigateur pour le compte ; cookie d’appareil effacé s’il ne sert plus.',
        },
        {
          method: 'GET',
          path: '/api/auth/known-device/status',
          description:
            '`isTrusted` : l’interrupteur n’est montré que pour un appareil de confiance du compte.',
        },
      ],
      socketEvents: [
        {
          name: 'session:ended',
          direction: 'server-to-client',
          description:
            'Session supprimée : le front relit la session et quitte vers la connexion.',
        },
      ],
      models: ['Session', 'KnownDevice', 'PushSubscription'],
      routes: ['/', '/profil', '/connexion'],
      constants: [
        {
          name: 'NEXT_PARAM',
          value: 'suite',
          description:
            'Paramètre d’URL de la page où revenir après reconnexion (chemin interne vérifié par `safeNextPath`).',
        },
      ],
      security: [
        'Par défaut, la déconnexion oublie l’appareil : un appareil partagé ne reste jamais de confiance par oubli.',
        'Les routes de déconnexion sont protégées par `formCsrfMiddleware` et limitées à 30 appels par minute pour `/known-device/forget`.',
        'Rechargement complet et effacement des brouillons vocaux : aucune donnée du compte ne subsiste en mémoire dans l’onglet.',
        'Le paramètre `suite` n’accepte qu’un chemin interne, jamais une adresse externe (`//autre.site`, `/\\autre.site`) : la connexion ne sert pas de tremplin.',
      ],
    },
    implementation: {
      overview: [
        '`SignOutDialog` affiche la confirmation et l’interrupteur (`KeepDeviceChoice`, monté à l’ouverture pour relire la confiance) ; `signOut` orchestre la désactivation des notifications push, la fermeture de la session et le départ vers la connexion.',
      ],
      flow: [
        'À l’ouverture de la confirmation, `KeepDeviceChoice` appelle `getKnownDeviceStatus` et ne s’affiche que si `isTrusted`.',
        'Confirmé, `signOut({ keepDevice })` appelle d’abord `disablePush` (la session est encore là pour authentifier la désinscription).',
        '`keepDevice` : `authClient.signOut` (sans relecture de la session) ; sinon `signOutAndForgetDevice`, qui appelle `/known-device/forget`.',
        'Côté serveur, `/known-device/forget` lit le jeton, appelle `knownDeviceStore.forget`, efface le cookie s’il est inutilisé, supprime la session et son cookie.',
        'Sans erreur, `leaveToSignIn` efface les brouillons vocaux puis remplace la page par `/connexion`.',
      ],
      decisions: [
        {
          choice: 'Oublier l’appareil par défaut à la déconnexion.',
          reason:
            'Se déconnecter est souvent le geste de quelqu’un qui quitte un appareil qui n’est pas le sien ; garder la confiance doit être un choix conscient.',
        },
        {
          choice: 'Rechargement complet plutôt que navigation interne.',
          reason:
            'Next.js garde les pages visitées en mémoire ; sans rechargement, on retrouverait le formulaire tel qu’on l’avait laissé et les conversations du compte précédent.',
        },
        {
          choice: 'Rester connecté en cas d’échec.',
          reason:
            'Une déconnexion à moitié faite pourrait laisser l’appareil de confiance alors que l’utilisateur voulait l’oublier.',
        },
      ],
      files: [
        {
          repo: 'frontend',
          path: 'src/features/auth/components/sign-out-dialog.tsx',
          role: 'Confirmation et choix de garder l’appareil.',
        },
        {
          repo: 'frontend',
          path: 'src/features/auth/lib/sign-out.ts',
          role: 'Ordre : notifications push, session, départ.',
        },
        {
          repo: 'frontend',
          path: 'src/features/auth/lib/leave-to-sign-in.ts',
          role: 'Effacement des brouillons vocaux et rechargement vers la connexion.',
        },
        {
          repo: 'frontend',
          path: 'src/features/auth/components/session-gate.tsx',
          role: 'Renvoi vers la connexion quand la session a disparu.',
        },
        {
          repo: 'frontend',
          path: 'src/features/auth/lib/routes.ts',
          role: '`safeNextPath` : retour à la page d’origine, chemin interne seulement.',
        },
        {
          repo: 'backend',
          path: 'src/auth/known-devices/known-devices.plugin.ts',
          role: 'Route `/known-device/forget` (déconnexion avec oubli de l’appareil).',
        },
        {
          repo: 'backend',
          path: 'src/auth/known-devices/known-device-cookie.ts',
          role: 'Effacement du cookie d’appareil s’il ne sert plus.',
        },
      ],
    },
    related: [
      'connexion-appareil-de-confiance',
      'appareils-connectes',
      'notifications-push',
      'brouillon-vocal',
    ],
  },

  // ───────────────────────────────────────────────────────────────────────
  {
    slug: 'mot-de-passe-du-compte',
    title: 'Mot de passe du compte',
    category: 'account',
    summary:
      'Changer son mot de passe depuis le profil (les autres appareils sont déconnectés et perdent leur confiance), ou en créer un pour un ancien compte qui n’en avait pas.',
    status: 'stable',
    since: '2026-12-01',
    audience: ['user'],
    tags: [
      'mot de passe',
      'changer',
      'profil',
      'sécurité',
      'Have I Been Pwned',
      'fuite',
    ],
    functional: {
      overview: [
        'La section « Mot de passe » du profil permet de changer son mot de passe en saisissant l’actuel. Les autres appareils sont alors déconnectés et perdent leur confiance : une session ouverte avec l’ancien mot de passe ne survit pas.',
        'Les comptes créés avant que le mot de passe soit obligatoire n’en ont pas : ils en définissent un premier depuis le profil, sans ancien mot de passe. Tant qu’ils n’en ont pas, les actions sensibles (changer d’adresse, supprimer le compte) le leur demandent d’abord (`PASSWORD_SETUP_REQUIRED`).',
      ],
      rules: [
        'Longueur entre 12 et 128 caractères ; un mot de passe figurant dans une fuite connue est refusé.',
        'Le changement exige le mot de passe actuel ; il ferme toutes les autres sessions et ouvre une nouvelle session pour cet appareil.',
        'Changer de mot de passe retire la confiance à tous les appareils du compte, sauf celui d’où l’on agit.',
        'Le premier mot de passe n’est possible que si le compte n’en a pas (`PASSWORD_ALREADY_SET` sinon), depuis une session relue en base (middleware « sensible » de Better Auth).',
        'Une session « en tant que » ne peut ni changer ni créer le mot de passe du compte (`PASSWORD_NOT_ALLOWED`).',
        'Changement et création limités à 5 tentatives par minute et par adresse IP.',
      ],
      scenarios: [
        {
          title: 'Changer son mot de passe',
          steps: [
            'Dans son profil, l’utilisateur saisit son mot de passe actuel et le nouveau.',
            'Il valide : ses autres appareils sont déconnectés et ne sont plus de confiance ; il reste connecté ici.',
          ],
        },
      ],
      edgeCases: [
        'Mot de passe actuel faux : erreur, rien ne change.',
        'Nouveau mot de passe divulgué dans une fuite : « Ce mot de passe figure dans une fuite de données connue ».',
        'Mot de passe oublié : passer par le parcours « Mot de passe oublié ? » de la page de connexion.',
      ],
    },
    technical: {
      overview: [
        'Le changement passe par la route `/change-password` de Better Auth, appelée avec `revokeOtherSessions: true`. Le plugin maison `passwords` ajoute le statut et la création du premier mot de passe, et bloque les sessions « en tant que » ; `knownDevices` retire la confiance aux autres appareils après le changement.',
      ],
      endpoints: [
        {
          method: 'GET',
          path: '/api/auth/password/status',
          description: '`{ hasPassword }` pour le compte connecté.',
        },
        {
          method: 'POST',
          path: '/api/auth/password/set',
          description:
            'Premier mot de passe (`{ newPassword }`) d’un compte qui n’en a pas.',
        },
        {
          method: 'POST',
          path: '/api/auth/change-password',
          description:
            'Route Better Auth : change le mot de passe avec l’actuel ; avec `revokeOtherSessions`, ferme les autres sessions.',
        },
      ],
      socketEvents: [],
      models: ['Account', 'Session', 'KnownDevice'],
      routes: ['/profil'],
      constants: [
        {
          name: 'MIN_PASSWORD_LENGTH / MAX_PASSWORD_LENGTH',
          value: '12 / 128',
          description: 'Bornes de longueur, identiques côté front.',
        },
        {
          name: 'AUTH_RATE_LIMIT_PER_MINUTE',
          value: '5',
          description:
            'Tentatives par IP et par minute sur `/password/set` et `/change-password`.',
        },
      ],
      security: [
        'Hachage scrypt par Better Auth ; contrôle Have I Been Pwned par k-anonymat sur `/change-password` et `/password/set`.',
        'Sessions « en tant que » refusées par un hook `before` sur `/change-password` et dans `/password/set`.',
        '`/password/set` relit la session en base, sans cache (`sensitiveSessionMiddleware`).',
        'Après changement, `knownDeviceStore.forgetAllExcept` ne laisse de confiance qu’à ce navigateur.',
      ],
    },
    implementation: {
      overview: [
        'Le profil lit `/password/status` (`usePasswordStatus`) pour afficher soit le formulaire de changement (`PasswordForm`), soit celui du premier mot de passe (`SetPasswordForm`).',
      ],
      flow: [
        '`PasswordForm` appelle `authClient.changePassword` avec `revokeOtherSessions: true`.',
        'Better Auth vérifie l’actuel, enregistre le nouveau, supprime les sessions et en ouvre une nouvelle.',
        'Le hook `after` de `knownDevices` sur `/change-password` appelle `forgetAllExcept` avec le jeton de ce navigateur.',
        'Premier mot de passe : `/password/set` vérifie l’absence de mot de passe, hache et met à jour (ou crée) le compte `credential`.',
      ],
      decisions: [
        {
          choice: 'Toujours révoquer les autres sessions au changement.',
          reason:
            'Un changement de mot de passe suit souvent un doute sur sa compromission ; c’est la seule option proposée par le front.',
        },
        {
          choice: 'Une route dédiée au premier mot de passe.',
          reason:
            'La route de Better Auth exige l’actuel ; les anciens comptes n’en ont pas, et leur adresse visible dans le profil ne prouverait rien.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/auth/passwords.plugin.ts',
          role: 'Statut, premier mot de passe, blocage des sessions « en tant que ».',
        },
        {
          repo: 'backend',
          path: 'src/auth/known-devices/known-devices.plugin.ts',
          role: 'Retrait de la confiance aux autres appareils après changement.',
        },
        {
          repo: 'frontend',
          path: 'src/features/profile/components/password-settings.tsx',
          role: 'Section « Mot de passe » du profil.',
        },
        {
          repo: 'frontend',
          path: 'src/features/profile/components/password-form.tsx',
          role: 'Changement avec révocation des autres sessions.',
        },
        {
          repo: 'frontend',
          path: 'src/features/profile/components/set-password-form.tsx',
          role: 'Création du premier mot de passe.',
        },
        {
          repo: 'frontend',
          path: 'src/features/auth/lib/password.ts',
          role: 'Règles de longueur et générateur de mot de passe.',
        },
      ],
    },
    related: [
      'mot-de-passe-oublie',
      'connexion-appareil-de-confiance',
      'changement-email-suppression-compte',
      'page-profil',
    ],
  },

  // ───────────────────────────────────────────────────────────────────────
  {
    slug: 'changement-email-suppression-compte',
    title: 'Changement d’adresse et suppression du compte',
    category: 'account',
    summary:
      'Changer l’adresse email du compte ou supprimer définitivement le compte depuis le profil, deux actions confirmées par le mot de passe qui ferment toutes les sessions.',
    status: 'stable',
    since: '2026-11-26',
    audience: ['user'],
    tags: [
      'adresse email',
      'changer d’email',
      'suppression',
      'supprimer le compte',
      'profil',
      'sécurité',
    ],
    functional: {
      overview: [
        'Depuis le profil, l’utilisateur peut remplacer son adresse email ou supprimer son compte. Les deux actions demandent son **mot de passe** : une session laissée ouverte ne suffit pas.',
        'Changer d’adresse déconnecte tous les appareils : on se reconnecte avec la nouvelle adresse, qui sera vérifiée par code à la prochaine connexion. Supprimer le compte efface tout ce qui s’y rattache (sessions, amis, groupes) et prévient ses proches en temps réel.',
      ],
      rules: [
        'La nouvelle adresse doit être valide, différente de l’actuelle (`EMAIL_UNCHANGED`) et libre (`ACCOUNT_EXISTS`).',
        'Le mot de passe est exigé ; un compte sans mot de passe doit d’abord en créer un (`PASSWORD_SETUP_REQUIRED`).',
        'Après changement d’adresse, l’adresse est marquée non vérifiée et toutes les sessions sont fermées, sur tous les appareils.',
        'La première connexion suivante envoie un code à la nouvelle adresse (`verify-email`) avant d’ouvrir la session, même depuis un appareil de confiance.',
        'Après suppression, l’utilisateur arrive sur `/inscription` ; après changement d’adresse, sur `/connexion` avec la nouvelle adresse pré-remplie.',
        'Les vocaux non envoyés gardés sur l’appareil sont effacés.',
        'Changement et suppression limités à 5 tentatives par minute et par adresse IP.',
      ],
      scenarios: [
        {
          title: 'Changer d’adresse',
          steps: [
            'Dans le profil, l’utilisateur saisit sa nouvelle adresse et confirme avec son mot de passe.',
            'Tous ses appareils sont déconnectés ; il arrive sur `/connexion`, nouvelle adresse pré-remplie.',
            'Il se connecte et saisit le code reçu à la nouvelle adresse.',
          ],
        },
      ],
      edgeCases: [
        'Mot de passe faux : `INVALID_PASSWORD`, rien ne change.',
        'Les autres onglets et appareils reçoivent `session:ended` et reviennent à la connexion.',
        'La route `/delete-user` de Better Auth n’est pas utilisée : elle exigerait en plus une session de moins d’un jour, alors que le mot de passe protège déjà.',
      ],
    },
    technical: {
      overview: [
        'Routes du plugin maison `emailOnly`. La route `/change-email` de Better Auth n’est pas utilisée : pour ne pas révéler les adresses existantes, elle répond « succès » sans rien faire quand l’adresse est prise, alors qu’ici l’erreur doit être dite.',
        'La fermeture des sessions émet `accountEvents.signedOutEverywhere$`, écouté par les passerelles temps réel et le service push ; la suppression passe par `databaseHooks.user.delete` (`user-delete-hooks.ts`).',
      ],
      endpoints: [
        {
          method: 'POST',
          path: '/api/auth/change-email/email-only',
          description:
            'Nouvelle adresse (`{ newEmail, password }`) ; ferme toutes les sessions.',
        },
        {
          method: 'POST',
          path: '/api/auth/delete-account/email-only',
          description:
            'Suppression du compte (`{ password }`) et de tout ce qui s’y rattache.',
        },
      ],
      socketEvents: [
        {
          name: 'session:ended',
          direction: 'server-to-client',
          description:
            'Toutes les sessions sont fermées : chaque appareil connecté relit sa session et quitte vers la connexion.',
        },
      ],
      models: ['User', 'Session', 'Account'],
      routes: ['/profil', '/connexion', '/inscription'],
      constants: [
        {
          name: 'AUTH_RATE_LIMIT_PER_MINUTE',
          value: '5',
          description:
            'Tentatives par IP et par minute sur `/change-email/email-only` et `/delete-account/email-only`.',
        },
      ],
      security: [
        'Confirmation par le mot de passe (`assertConfirmed`) pour les deux actions.',
        'Aucune session ne survit à un changement d’adresse : la nouvelle adresse doit être prouvée par code.',
        'Protection CSRF (`formCsrfMiddleware`) et session requise (`sessionMiddleware`).',
      ],
    },
    implementation: {
      overview: [
        'Côté front, les deux actions passent par `endSessionsThenGo`, qui ignore l’annonce `session:ended` destinée à cet onglet (pour éviter une redirection concurrente), efface les brouillons vocaux puis recharge entièrement la page sur la destination.',
      ],
      flow: [
        'Le profil appelle `authClient.changeEmail` ou `authClient.deleteAccount` via `endSessionsThenGo`.',
        'Le serveur vérifie le mot de passe (`findPasswordHash`, `password.verify`).',
        'Changement : `updateUser` avec `emailVerified: false`, puis `signOutEverywhere` (suppression des sessions, cookie effacé, `signedOutEverywhere$`).',
        'Suppression : `deleteUser` ; les sessions disparaissent en cascade et `userDeleteHooks` ferme les connexions et prévient les proches.',
        'Succès : rechargement sur `/connexion?email=…` ou `/inscription`.',
      ],
      decisions: [
        {
          choice:
            'Routes maison plutôt que `/change-email` et `/delete-user` de Better Auth.',
          reason:
            'L’une masque l’erreur d’adresse prise, l’autre exige une session de moins d’un jour ; le mot de passe suffit comme preuve.',
        },
        {
          choice: 'Fermer toutes les sessions au changement d’adresse.',
          reason:
            'Ainsi aucune session n’existe jamais pour une adresse non vérifiée.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/auth/email-only.plugin.ts',
          role: 'Routes de changement d’adresse et de suppression du compte.',
        },
        {
          repo: 'backend',
          path: 'src/auth/user-delete-hooks.ts',
          role: 'Effets de la suppression : connexions fermées, proches prévenus.',
        },
        {
          repo: 'backend',
          path: 'src/auth/account-events.ts',
          role: 'Événements `signedOutEverywhere$`, `deleted$`, `updated$`.',
        },
        {
          repo: 'frontend',
          path: 'src/features/profile/components/email-field.tsx',
          role: 'Champ adresse du profil et confirmation par mot de passe.',
        },
        {
          repo: 'frontend',
          path: 'src/features/profile/components/delete-account-dialog.tsx',
          role: 'Confirmation de suppression du compte.',
        },
        {
          repo: 'frontend',
          path: 'src/features/auth/lib/session-signal.ts',
          role: '`endSessionsThenGo` : action, effacement local et rechargement.',
        },
      ],
    },
    related: [
      'mot-de-passe-du-compte',
      'inscription-verification-email',
      'appareils-connectes',
      'page-profil',
    ],
  },
];
