import type { FeatureDoc } from '../feature-catalog.types';

/** Fiches du domaine « Administration & plateforme ». */
export const adminFeatures: FeatureDoc[] = [
  {
    slug: 'administration-comptes',
    title: 'Administration des comptes',
    category: 'admin',
    summary:
      'Un espace `/admin` où les administrateurs voient, cherchent, créent, modifient, suspendent ou suppriment les comptes de l’application.',
    status: 'stable',
    since: '2026-11-26',
    audience: ['admin'],
    tags: [
      'admin',
      'administration',
      'comptes',
      'rôles',
      'suspension',
      'ban',
      'sessions',
      'mot de passe',
      'statistiques',
      'admin:grant',
    ],
    functional: {
      overview: [
        'L’espace d’administration, à l’adresse `/admin`, est réservé aux comptes de rôle **admin**. Il s’ouvre sur quatre chiffres clés (utilisateurs, en ligne, administrateurs, suspendus) qui servent aussi de filtres, suivis d’une recherche, d’un tri et de la liste paginée des comptes.',
        'Chaque compte offre un menu d’actions, de la plus courante à la plus grave : modifier le nom ou l’adresse, voir ses sessions, ses appareils de confiance, nommer ou retirer administrateur, définir un nouveau mot de passe, se connecter en tant que lui, suspendre ou lever la suspension, supprimer. Le bouton **Ajouter** crée un compte avec son mot de passe.',
        'Le tout premier administrateur se nomme en ligne de commande, avec `pnpm admin:grant <email>` ; les suivants se nomment depuis l’interface.',
      ],
      rules: [
        'Seul un compte de rôle `admin` accède à l’espace ; un autre compte connecté voit « Accès réservé », un visiteur est renvoyé à la connexion. Le serveur refuse de toute façon chaque requête d’administration d’un autre rôle.',
        'Les chiffres clés comptent : tous les comptes, ceux qui ont l’application ouverte en ce moment, les administrateurs, et les suspensions **en cours** (une suspension échue ne compte plus). La carte « Utilisateurs » indique en plus les comptes créés ces 7 derniers jours (« +N cette semaine »). Toucher une carte filtre la liste.',
        'La recherche porte sur le nom et l’adresse email, sans tenir compte de la casse, 100 caractères au plus ; elle part 300 ms après la dernière frappe. Le tri propose « Plus récents » (par défaut), « Plus anciens » et « Nom (A → Z) ». Changer de recherche, de filtre ou de tri ramène à la page 1.',
        'La liste affiche 20 comptes par page (« 21–40 sur 134 »), avec pour chacun son rôle, et son état : suspendu (avec la date de fin et le motif au survol), en ligne, « Vu le … » ou « Jamais connecté ».',
        'Un compte se crée avec nom, adresse, rôle et mot de passe (12 à 128 caractères, absent des fuites connues). L’adresse n’étant pas vérifiée, un code lui sera envoyé à sa première connexion.',
        'Changer l’adresse d’un compte la rend non vérifiée et ferme aussitôt toutes ses sessions : il se reconnecte avec la nouvelle adresse, après l’avoir vérifiée par code.',
        'Un administrateur ne peut ni changer son propre rôle, ni se suspendre, ni supprimer son propre compte depuis l’administration, ni y redéfinir son mot de passe (il le change dans son profil). Ces actions ne lui sont pas proposées sur sa propre ligne, marquée « (vous) ».',
        'Nommer administrateur exige que le compte ait un mot de passe, et ferme ses sessions : il se reconnecte avec ce mot de passe, qu’il saisira désormais à chaque connexion (jamais d’adresse seule ni d’appareil de confiance pour un administrateur).',
        'Suspendre se fait pour 1 jour, 7 jours (choix par défaut), 30 jours ou définitivement, avec un motif facultatif de 200 caractères au plus. Les sessions du compte se ferment aussitôt sur tous ses appareils et plus aucune ne peut s’ouvrir (« Ce compte a été suspendu ») ; une suspension échue est levée à la connexion suivante.',
        'Définir un nouveau mot de passe ferme toutes les sessions du compte et lui retire tous ses appareils de confiance. Supprimer un compte est définitif : ses amis et ses groupes sont prévenus, ses connexions se ferment et sa photo est effacée.',
      ],
      scenarios: [
        {
          title: 'Suspendre un compte signalé',
          steps: [
            'L’administrateur ouvre `/admin` depuis le lien de la barre latérale ou de son profil.',
            'Il tape une partie du nom ou de l’adresse dans la recherche ; la liste se filtre.',
            'Dans le menu du compte, il choisit « Suspendre… », garde « 7 jours » et saisit le motif.',
            'La personne est aussitôt déconnectée de tous ses appareils ; la liste affiche « Suspendu jusqu’au … » et le chiffre « Suspendus » augmente.',
            'Plus tard, « Lever la suspension » lui permet de se reconnecter.',
          ],
        },
        {
          title: 'Nommer le premier administrateur',
          steps: [
            'La personne crée un compte ordinaire dans l’application.',
            'Sur le serveur, après `pnpm build`, on lance `pnpm admin:grant alice@example.com`.',
            'Le script affiche une seule fois un mot de passe généré et ferme les sessions du compte.',
            'Elle se connecte avec son adresse et ce mot de passe, puis le change dans son profil ; le lien « Administration » apparaît.',
          ],
        },
      ],
      edgeCases: [
        'Nommer administrateur un compte sans mot de passe est refusé : « Ce compte n’a pas encore de mot de passe : définissez-en un d’abord ».',
        'Créer un compte avec une adresse déjà prise est refusé (« Un compte existe déjà avec cette adresse. »), comme un mot de passe trop court ou présent dans une fuite connue.',
        'Le formulaire de modification n’envoie rien tant que ni le nom ni l’adresse n’ont changé ; renvoyer la même adresse ne ferme aucune session.',
        'Si la liste ne se charge pas, un message et un bouton « Réessayer » la remplacent ; si seuls les chiffres clés échouent, la liste reste utilisable sans eux.',
        'Une réponse de recherche arrivée après une nouvelle frappe est abandonnée : la liste affichée correspond toujours à la dernière recherche.',
        '`pnpm admin:grant` relancé sur un administrateur lui donne un nouveau mot de passe (oubli) ; sur une adresse inconnue, il s’arrête avec « Aucun compte avec l’adresse … ».',
      ],
    },
    technical: {
      overview: [
        "Deux API se partagent l’administration. La **lecture** (chiffres clés, liste recherchée et paginée avec la présence) passe par le contrôleur Nest `AdminController`, monté sur `/admin` et protégé par `@Roles(['admin'])`. Les **actions** passent par le plugin Admin de Better Auth, sous `/api/auth/admin/*`, appelé depuis le front avec `authClient.admin.*` ; il vérifie lui aussi le rôle.",
        'Des hooks Better Auth (`adminBeforeHook`, `adminAfterHook`, `databaseHooks.user`) ajoutent les règles propres à l’application : mot de passe obligatoire, interdiction de changer son propre rôle, fermeture des connexions temps réel, oubli des appareils de confiance, adresse modifiée rendue non vérifiée.',
      ],
      endpoints: [
        {
          method: 'GET',
          path: '/admin/stats',
          description:
            'Chiffres clés `AdminStats` : `users`, `online`, `admins`, `banned` (suspensions en cours), `newThisWeek`.',
        },
        {
          method: 'GET',
          path: '/admin/users',
          description:
            'Page de comptes `AdminUserPage` ; paramètres `search` (≤ 100 caractères), `filter` (`all`, `online`, `admins`, `banned`), `sort` (`newest`, `oldest`, `name`), `page` (1 à 10 000), validés par zod.',
        },
        {
          method: 'POST',
          path: '/api/auth/admin/create-user',
          description:
            'Crée un compte (nom, email, rôle, mot de passe obligatoire).',
        },
        {
          method: 'POST',
          path: '/api/auth/admin/update-user',
          description:
            'Modifie nom et adresse ; une nouvelle adresse est rendue non vérifiée et ferme les sessions.',
        },
        {
          method: 'POST',
          path: '/api/auth/admin/set-role',
          description:
            'Nomme administrateur ou retire les droits (`admin` ou `user`).',
        },
        {
          method: 'POST',
          path: '/api/auth/admin/set-user-password',
          description:
            'Nouveau mot de passe : sessions fermées, appareils de confiance oubliés.',
        },
        {
          method: 'POST',
          path: '/api/auth/admin/ban-user',
          description:
            'Suspend (`banReason`, `banExpiresIn` en secondes, absent pour une suspension définitive).',
        },
        {
          method: 'POST',
          path: '/api/auth/admin/unban-user',
          description: 'Lève la suspension.',
        },
        {
          method: 'POST',
          path: '/api/auth/admin/list-user-sessions',
          description: 'Sessions ouvertes du compte (appareil, IP, dates).',
        },
        {
          method: 'POST',
          path: '/api/auth/admin/revoke-user-session',
          description: 'Ferme une session, désignée par son jeton.',
        },
        {
          method: 'POST',
          path: '/api/auth/admin/revoke-user-sessions',
          description: 'Ferme toutes les sessions du compte.',
        },
        {
          method: 'POST',
          path: '/api/auth/admin/remove-user',
          description: 'Supprime définitivement le compte.',
        },
      ],
      socketEvents: [
        {
          name: 'session:ended',
          direction: 'server-to-client',
          description:
            'Envoyé aux onglets du compte suspendu, supprimé, dont l’adresse ou le mot de passe a changé, ou dont les sessions sont fermées, juste avant la fermeture de leurs connexions.',
        },
      ],
      models: ['User', 'Session', 'Account', 'KnownDevice'],
      routes: ['/admin'],
      constants: [
        {
          name: 'ADMIN_PAGE_SIZE',
          value: '20',
          description: 'Comptes par page de `GET /admin/users`.',
        },
        {
          name: 'WEEK_MS',
          value: '7 * 24 * 60 * 60 * 1000',
          description: 'Fenêtre du chiffre « nouveaux cette semaine ».',
        },
        {
          name: 'BAN_DURATIONS',
          value: '1 jour, 7 jours, 30 jours, Définitive',
          description:
            'Durées de suspension proposées par le front (`null` : définitive) ; 7 jours est présélectionné.',
        },
        {
          name: 'SEARCH_DEBOUNCE_MS',
          value: '300',
          description: 'Attente après la dernière frappe avant de chercher.',
        },
        {
          name: 'MIN_PASSWORD_LENGTH / MAX_PASSWORD_LENGTH',
          value: '12 / 128',
          description: 'Longueurs admises pour tout mot de passe.',
        },
        {
          name: 'PASSWORD_BYTES',
          value: '18',
          description:
            'Octets aléatoires du mot de passe généré par `admin:grant` (24 caractères en base64url).',
        },
      ],
      security: [
        "Garde globale de `@thallesp/nestjs-better-auth` : toute requête sans session est refusée ; `@Roles(['admin'])` refuse en plus tout autre rôle. Le plugin Admin applique ses propres contrôles de permission sur `/api/auth/admin/*`.",
        'Le contrôle `isAdmin` du front n’adapte que l’affichage : il ne protège rien.',
        'Les mots de passe saisis à la création ou par `set-user-password` passent par `haveIBeenPwned` (k-anonymat : seul le début de l’empreinte SHA-1 quitte le serveur).',
        'Toute fermeture de sessions (suspension, mot de passe, adresse, rôle admin, suppression) émet `accountEvents.signedOutEverywhere$` : les passerelles Socket.IO ferment les connexions en cours et les abonnements push sont supprimés, au lieu d’attendre une reconnexion.',
        'Les sessions sont relues en base à chaque requête (`cookieCache` désactivé) : une suspension prend effet immédiatement.',
        'La liste ne renvoie jamais de jeton ni d’empreinte : seulement les champs de `USER_SELECT`.',
      ],
    },
    implementation: {
      overview: [
        'Côté serveur, `AdminService` lit les comptes avec Prisma : la recherche utilise `contains` en mode `insensitive` sur `name` et `email`, ce que la liste du plugin Admin ne permet pas, d’où ce contrôleur dédié. La présence vient de `PresenceService` (module social), qui tient en mémoire le nombre de connexions par utilisateur.',
        'Côté front, `AdminScreen` orchestre l’écran : `useAdminUsers` et `useAdminStats` chargent les données, `UsersToolbar` porte filtres, recherche, tri et pagination, `UserActionsMenu` ouvre la fenêtre de l’action (`UserFormDialog`, `BanUserDialog`, `UserSessionsDialog`, `AdminPasswordDialog` ou une confirmation). Après chaque action réussie, liste et chiffres sont rechargés et une confirmation s’affiche.',
      ],
      flow: [
        "La page `/admin` rend `AdminPage`, qui attend la session (`SessionGate`) puis affiche `AdminScreen` si `role === 'admin'`, sinon « Accès réservé ».",
        '`useAdminUsers` appelle `GET /admin/users` avec un `AbortController` : une requête dépassée est annulée.',
        '`AdminService.listUsers` construit un `where` combinant recherche et filtre (`online` → identifiants de `presence.onlineIds()`, `banned` → `activeBan(now)`), trie avec un départage par `id` pour une pagination stable, puis compte le total.',
        'Chaque compte est projeté en `AdminUser` : une suspension échue est rendue comme « non suspendu », et `online` est lu dans la présence.',
        'Une action appelle `adminApi` (`authClient.admin.*`) ; `unwrap` traduit les codes d’erreur (`CANNOT_CHANGE_OWN_ROLE`, `ADMIN_PASSWORD_REQUIRED`, `PASSWORD_COMPROMISED`…) en messages français.',
        'Côté Better Auth, `adminBeforeHook` refuse une création sans mot de passe et un changement de son propre rôle ; `adminAfterHook` émet `signedOutEverywhere$` après une suspension ou une fermeture de sessions, ferme les sessions d’un nouvel administrateur, et oublie appareils de confiance et sessions après `set-user-password`.',
        'La suppression déclenche `userDeleteHooks` : les liens du compte (amis, groupes) sont lus avant la cascade, puis `accountEvents.deleted$` prévient les intéressés.',
      ],
      decisions: [
        {
          choice:
            'Lecture par un contrôleur Nest, écriture par le plugin Admin de Better Auth.',
          reason:
            'Le plugin couvre déjà les actions sensibles avec ses contrôles de permission ; mais sa liste ne cherche pas sans tenir compte de la casse et ignore la présence. On n’a donc réécrit que la lecture.',
        },
        {
          choice:
            'Un administrateur a toujours un mot de passe et le saisit à chaque connexion.',
          reason:
            'Un compte qui gère tous les autres ne doit pas pouvoir s’ouvrir par l’adresse seule depuis un appareil de confiance : `set-role` exige un mot de passe et ferme ses sessions, et `admin:grant` en génère un.',
        },
        {
          choice:
            'Fermer explicitement les connexions temps réel après les actions du plugin.',
          reason:
            'Le plugin ne supprime que les sessions en base ; sans `signedOutEverywhere$`, un compte suspendu garderait ses conversations ouvertes jusqu’à sa prochaine reconnexion.',
        },
        {
          choice:
            'Une adresse changée par un administrateur devient non vérifiée.',
          reason:
            'L’administrateur n’a pas prouvé que la personne la possède : elle la vérifiera par code, et aucune session ouverte sous l’ancienne adresse ne lui survit.',
        },
        {
          choice:
            'Premier administrateur par un script (`admin:grant`), pas par l’interface.',
          reason:
            'Il n’existe personne pour le nommer ; le script écrit directement en base, crée ou remplace le compte `credential` et n’affiche le mot de passe qu’une fois.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/admin/admin.controller.ts',
          role: 'Routes de lecture `/admin/*`, réservées au rôle `admin`.',
        },
        {
          repo: 'backend',
          path: 'src/admin/admin.service.ts',
          role: 'Chiffres clés et liste recherchée, filtrée, triée et paginée, avec la présence.',
        },
        {
          repo: 'backend',
          path: 'src/admin/admin.schemas.ts',
          role: 'Schéma zod des paramètres de liste et taille de page.',
        },
        {
          repo: 'backend',
          path: 'src/auth/admin-hooks.ts',
          role: 'Règles ajoutées au plugin Admin : mot de passe requis, propre rôle, fermeture des sessions.',
        },
        {
          repo: 'backend',
          path: 'src/auth/auth.ts',
          role: 'Configuration du plugin `admin()` et du hook qui rend non vérifiée une adresse changée.',
        },
        {
          repo: 'backend',
          path: 'src/auth/user-delete-hooks.ts',
          role: 'Suppression d’un compte : connexions fermées, amis et groupes prévenus.',
        },
        {
          repo: 'backend',
          path: 'src/scripts/grant-admin.ts',
          role: 'Script `pnpm admin:grant <email>` qui nomme un administrateur.',
        },
        {
          repo: 'frontend',
          path: 'src/features/admin/components/admin-screen.tsx',
          role: 'Écran d’administration et routage des actions vers leurs fenêtres.',
        },
        {
          repo: 'frontend',
          path: 'src/features/admin/lib/api.ts',
          role: 'Appels à l’API Nest et au plugin Admin, traduction des erreurs, durées de suspension.',
        },
        {
          repo: 'frontend',
          path: 'src/features/admin/components/users-toolbar.tsx',
          role: 'Chiffres clés qui filtrent, recherche, tri et pagination.',
        },
      ],
    },
    related: [
      'connexion-en-tant-que',
      'appareils-de-confiance-admin',
      'appareils-connectes',
      'inscription-verification-email',
      'socle-technique',
    ],
  },
  {
    slug: 'connexion-en-tant-que',
    title: 'Se connecter en tant qu’un utilisateur',
    category: 'admin',
    summary:
      'Un administrateur voit l’application exactement comme un utilisateur, pendant 30 minutes au plus, pour l’assister, et revient à son compte en un geste.',
    status: 'stable',
    since: '2026-11-26',
    audience: ['admin'],
    tags: ['admin', 'impersonation', 'en tant que', 'assistance', 'support'],
    functional: {
      overview: [
        'Depuis le menu d’un compte dans `/admin`, « Se connecter en tant que… » ouvre une session au nom de cette personne. Après confirmation, l’application se recharge sur l’accueil, telle que la personne la voit, conversations comprises.',
        'Un bandeau ambre reste collé en haut de chaque page : « Vous consultez le compte de **Nom** · lecture seule », avec le bouton « Revenir à mon compte », qui ramène l’administrateur sur `/admin` avec sa propre session.',
      ],
      rules: [
        'La session « en tant que » dure 30 minutes au plus.',
        'Impossible de se connecter en tant qu’un autre administrateur, ni en tant qu’un compte suspendu, ni en tant que soi-même : l’action n’est proposée que sur les comptes ordinaires non suspendus, et le serveur refuse les administrateurs.',
        'Le bandeau est visible sur toutes les pages tant que la session est « en tant que ».',
        'Une session « en tant que » ne peut pas donner un accès durable au compte : pas d’appareil de confiance, pas de clé d’accès, pas de connexion d’un autre appareil par QR code.',
        'Elle ne peut pas non plus toucher au mot de passe du compte, ni déconnecter ses appareils ou gérer ses appareils de confiance.',
        'Elle n’apparaît pas dans « Mes appareils connectés » de la personne ; dans l’administration, la liste des sessions la marque « par un administrateur ».',
        'Elle est en lecture seule : l’administrateur voit ce que voit la personne sans rien changer pour elle. Ouvrir une conversation n’envoie aucun accusé de lecture et ne lance aucun compte à rebours ; aucune vue unique n’est consommée, aucun vocal marqué écouté ; rien ne s’envoie (message, réaction, appel, talkie, invitation…).',
        'Elle ne met pas la personne « en ligne » : ni ses amis, ni les membres de ses conversations ne la voient présente.',
      ],
      scenarios: [
        {
          title: 'Assister un utilisateur',
          steps: [
            'Dans `/admin`, l’administrateur ouvre le menu du compte et choisit « Se connecter en tant que… ».',
            'Il confirme ; l’application se recharge sur l’accueil de la personne, avec le bandeau ambre en haut.',
            'Il constate le problème signalé dans l’interface de la personne.',
            'Il touche « Revenir à mon compte » : la session « en tant que » est fermée et il retrouve `/admin`.',
          ],
        },
      ],
      edgeCases: [
        'Au bout de 30 minutes, la session « en tant que » expire : il n’y a plus de session, l’application renvoie à la page de connexion et l’administrateur doit se reconnecter.',
        'Tenter d’ajouter une clé d’accès, de changer le mot de passe ou de déconnecter un appareil pendant la session est refusé par le serveur (`PASSKEY_NOT_ALLOWED`, `PASSWORD_NOT_ALLOWED`, `DEVICES_NOT_ALLOWED`).',
        'Si le retour échoue (réseau), le bouton redevient utilisable pour réessayer.',
        'Le temps réel ne distingue pas cette session d’une autre : la personne paraît en ligne à ses amis, et ouvrir ses conversations agit comme si elle les lisait.',
      ],
    },
    technical: {
      overview: [
        'C’est la fonction d’impersonation du plugin Admin de Better Auth. `impersonate-user` crée une session pour la personne, marquée par `Session.impersonatedBy` (identifiant de l’administrateur), pose son cookie, et garde le jeton de la session de l’administrateur dans un cookie signé `admin_session`. `stop-impersonating` supprime la session « en tant que » et restaure celle de l’administrateur.',
        'Les plugins de l’application repèrent ces sessions avec `isImpersonated` (`src/auth/session-guards.ts`) pour leur fermer toute action qui donnerait un accès durable ou toucherait à la sécurité du compte.',
      ],
      endpoints: [
        {
          method: 'POST',
          path: '/api/auth/admin/impersonate-user',
          description:
            'Ouvre une session « en tant que » `userId` (refusé pour un administrateur : `YOU_CANNOT_IMPERSONATE_ADMINS`).',
        },
        {
          method: 'POST',
          path: '/api/auth/admin/stop-impersonating',
          description:
            'Ferme la session « en tant que » et rétablit celle de l’administrateur.',
        },
      ],
      socketEvents: [
        {
          name: 'session:ended',
          direction: 'server-to-client',
          description:
            'Émis aux connexions de la session « en tant que » quand elle est supprimée au retour, avant leur fermeture.',
        },
      ],
      models: ['Session'],
      routes: ['/admin', '/'],
      constants: [
        {
          name: 'IMPERSONATION_SESSION_SECONDS',
          value: '30 * 60',
          description:
            'Durée de vie d’une session « en tant que » (30 minutes).',
        },
      ],
      security: [
        'Seul un compte de rôle `admin` peut appeler `impersonate-user` ; le plugin refuse de cibler un administrateur (la permission `impersonate-admins` n’est pas accordée).',
        '`assertOwnOrdinarySession` refuse aux sessions « en tant que » l’ajout d’une clé d’accès et la confirmation d’une connexion par QR code.',
        '`trustThisDevice` ne rend jamais de confiance le navigateur d’une session « en tant que » : l’administrateur ne peut pas revenir plus tard par l’adresse seule.',
        'Les plugins `passwords`, `devices` et `known-devices` refusent à ces sessions la gestion du mot de passe, des appareils connectés et des appareils de confiance.',
        'La session « en tant que » n’exige pas de code par email (`sign-in-code` l’ignore) et n’est jamais listée dans les appareils connectés de la personne.',
        'Une suspension ou une fermeture de sessions du compte ferme aussi une session « en tant que » en cours.',
        'Lecture seule garantie par le serveur, à trois endroits centraux (aucun gestionnaire ne peut l’oublier) : le plugin Better Auth `impersonationReadOnly` refuse toute écriture sur `/api/auth/*` (adresse, profil, suppression du compte, sessions…) sauf « Revenir à mon compte » et la déconnexion ; l’intercepteur global `ImpersonationReadOnlyInterceptor` refuse toute autre requête HTTP d’écriture (POST, PUT, PATCH, DELETE) ; `authenticateSocket` pose sur chaque connexion temps réel un filtre qui ignore tous ses événements (sauf `time:sync`), l’accusé portant l’erreur.',
      ],
    },
    implementation: {
      overview: [
        'Côté serveur, il suffit de configurer le plugin `admin()` avec `impersonationSessionDuration: IMPERSONATION_SESSION_SECONDS` ; le travail porte sur les garde-fous ajoutés dans chaque plugin à l’aide de `isImpersonated`.',
        'Côté front, `AdminScreen` déclenche l’impersonation, et `ImpersonationBanner`, posé dans le layout racine, lit `session.impersonatedBy` dans `authClient.useSession()` pour s’afficher partout.',
      ],
      flow: [
        'L’administrateur confirme ; `adminApi.impersonate(userId)` appelle `authClient.admin.impersonateUser`.',
        'Le plugin crée la session (avec `impersonatedBy`), met de côté le jeton de l’administrateur dans `admin_session`, et pose le cookie de la nouvelle session.',
        'Le front recharge complètement la page vers l’accueil (`window.location.assign`), pour que connexions temps réel et données repartent de zéro sous la nouvelle identité.',
        'Le bandeau s’affiche ; au clic, `adminApi.stopImpersonating()` supprime la session « en tant que » — le hook `sessionHooks.delete.after` ferme ses connexions temps réel — et rétablit celle de l’administrateur.',
        'Le front recharge alors `/admin`.',
      ],
      decisions: [
        {
          choice: 'Rechargement complet de la page à l’entrée et à la sortie.',
          reason:
            'Les connexions Socket.IO et les données en mémoire appartiennent à une identité ; une navigation interne garderait celles du compte précédent.',
        },
        {
          choice:
            'Interdire tout ce qui crée un accès durable ou touche à la sécurité du compte.',
          reason:
            'L’impersonation sert à l’assistance : un administrateur ne doit pas pouvoir s’en servir pour se ménager un accès ultérieur (clé d’accès, appareil de confiance, QR code) ou modifier le mot de passe à l’insu de la personne.',
        },
        {
          choice: 'Durée limitée à 30 minutes.',
          reason:
            'Assez pour reproduire un problème ; au-delà, une session oubliée ouverte au nom de quelqu’un serait un risque.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/auth/session-guards.ts',
          role: '`isImpersonated` et `assertOwnOrdinarySession`, utilisés par les plugins.',
        },
        {
          repo: 'backend',
          path: 'src/auth/auth.constants.ts',
          role: 'Durée `IMPERSONATION_SESSION_SECONDS` et codes d’erreur des refus.',
        },
        {
          repo: 'backend',
          path: 'src/auth/known-devices/known-devices.plugin.ts',
          role: 'Ne rend jamais de confiance le navigateur d’une session « en tant que ».',
        },
        {
          repo: 'backend',
          path: 'src/auth/devices/devices.plugin.ts',
          role: 'Masque ces sessions des appareils connectés et leur refuse les déconnexions.',
        },
        {
          repo: 'frontend',
          path: 'src/features/admin/components/impersonation-banner.tsx',
          role: 'Bandeau permanent et retour au compte de l’administrateur.',
        },
        {
          repo: 'frontend',
          path: 'src/app/layout.tsx',
          role: 'Pose le bandeau sur toutes les pages.',
        },
        {
          repo: 'frontend',
          path: 'src/features/admin/components/user-actions-menu.tsx',
          role: 'Ne propose l’action que sur un compte ordinaire non suspendu.',
        },
      ],
    },
    related: [
      'administration-comptes',
      'connexion-passkey',
      'connexion-qr-code',
      'appareils-connectes',
      'connexion-appareil-de-confiance',
    ],
  },
  {
    slug: 'appareils-de-confiance-admin',
    title: 'Appareils de confiance d’un compte (admin)',
    category: 'admin',
    summary:
      'Un administrateur voit les appareils où un compte se connecte par son adresse seule, et peut les oublier un à un ou tous après une compromission.',
    status: 'stable',
    since: '2026-12-02',
    audience: ['admin'],
    tags: ['admin', 'appareils de confiance', 'sécurité', 'compromission'],
    functional: {
      overview: [
        'Un **appareil de confiance** est un navigateur où la personne s’est connectée avec mot de passe et code, en cochant « Se souvenir de cet appareil » : elle peut ensuite s’y reconnecter avec sa seule adresse. Dans `/admin`, le menu d’un compte ouvre « Appareils de confiance », la liste de ces navigateurs.',
        'L’administrateur peut en oublier un, ou tous d’un coup quand le compte est compromis : le mot de passe y sera de nouveau demandé. Les sessions déjà ouvertes, elles, ne changent pas ; pour déconnecter, on passe par « Voir les sessions ».',
      ],
      rules: [
        'Chaque appareil affiche son type (téléphone, tablette, ordinateur), son nom lisible (« Chrome · Windows »), sa dernière utilisation et la date de fin de confiance.',
        'Seuls les appareils encore actifs sont listés : inutilisés depuis 30 jours au plus, et mis en confiance il y a 90 jours au plus.',
        'Oublier un appareil ne ferme aucune session : la personne y reste connectée jusqu’à sa prochaine connexion, qui demandera le mot de passe.',
        '« Tout oublier » demande une confirmation, puis retire la confiance à tous les appareils du compte.',
        'Définir un nouveau mot de passe depuis l’administration oublie aussi tous les appareils de confiance.',
        'L’action est proposée pour tous les comptes, y compris le sien ; un administrateur n’a normalement aucun appareil de confiance.',
      ],
      scenarios: [
        {
          title: 'Compte compromis',
          steps: [
            'Une personne signale une connexion suspecte.',
            'L’administrateur ouvre « Appareils de confiance » dans le menu de son compte et touche « Tout oublier », puis confirme.',
            'Il ferme ses sessions depuis « Voir les sessions » et définit au besoin un nouveau mot de passe.',
            'Plus aucun appareil ne se connecte par l’adresse seule.',
          ],
        },
      ],
      edgeCases: [
        'Sans appareil de confiance, la fenêtre l’indique : « Aucun appareil de confiance : … saisit son mot de passe à chaque connexion. »',
        'Oublier un appareil déjà oublié ou expiré ne provoque pas d’erreur : le résultat est le même.',
        'Si le chargement échoue, le message d’erreur remplace la liste ; un refus 401 ou 403 affiche « Cette action est réservée aux administrateurs. ».',
      ],
    },
    technical: {
      overview: [
        'Le plugin Admin de Better Auth ignore les appareils de confiance : ils se gèrent donc par trois routes du contrôleur Nest `AdminController`, réservées au rôle `admin`, qui s’appuient sur `knownDeviceStore`, seul module à lire et écrire la table `known_device`.',
        'La réponse reprend le type `KnownDeviceView` de l’utilisateur, sans jamais l’empreinte du jeton ; `isCurrent` y vaut toujours `false`, aucun appareil n’étant « celui-ci » pour l’administrateur.',
      ],
      endpoints: [
        {
          method: 'GET',
          path: '/admin/users/:userId/trusted-devices',
          description:
            'Appareils de confiance actifs du compte, du plus récemment utilisé au plus ancien.',
        },
        {
          method: 'DELETE',
          path: '/admin/users/:userId/trusted-devices/:deviceId',
          description: 'Oublie un appareil (204).',
        },
        {
          method: 'DELETE',
          path: '/admin/users/:userId/trusted-devices',
          description: 'Oublie tous les appareils du compte (204).',
        },
      ],
      socketEvents: [],
      models: ['KnownDevice'],
      routes: ['/admin'],
      constants: [
        {
          name: 'KNOWN_DEVICE_IDLE_SECONDS',
          value: '30 * 24 * 60 * 60',
          description:
            'Un appareil inutilisé pendant 30 jours n’est plus reconnu (échéance glissante).',
        },
        {
          name: 'KNOWN_DEVICE_MAX_AGE_SECONDS',
          value: '90 * 24 * 60 * 60',
          description:
            'Échéance absolue de la confiance, que l’usage ne repousse pas.',
        },
      ],
      security: [
        "`@Roles(['admin'])` sur le contrôleur : refus pour tout autre rôle, et pour un visiteur.",
        'Les identifiants d’URL sont validés par `idParamSchema` (1 à 128 caractères).',
        'La suppression filtre par `userId` et `id` : un identifiant d’appareil d’un autre compte n’a aucun effet.',
        'Seule l’empreinte SHA-256 du jeton est en base, et elle n’est jamais renvoyée.',
      ],
    },
    implementation: {
      overview: [
        '`AdminService` délègue à `knownDeviceStore` : `listFor` (appareils actifs), `forgetById` et `forgetAllExcept(userId, null)`. Côté front, `UserTrustedDevicesDialog` affiche la liste et retire localement chaque appareil oublié.',
      ],
      flow: [
        'Le menu du compte ouvre `UserTrustedDevicesDialog`, qui appelle `adminApi.listTrustedDevices`.',
        'Le serveur lit les appareils actifs et les convertit avec `toKnownDeviceView(device, null)`.',
        'Oublier appelle `DELETE …/trusted-devices/:deviceId` ; l’appareil disparaît de la liste et une confirmation s’affiche.',
        '« Tout oublier », après confirmation, appelle `DELETE …/trusted-devices` ; la liste se vide.',
      ],
      decisions: [
        {
          choice: 'Oublier un appareil ne ferme pas ses sessions.',
          reason:
            'Même comportement que pour l’utilisateur lui-même : confiance et sessions sont deux leviers distincts. L’administrateur ferme les sessions séparément s’il le faut.',
        },
        {
          choice: 'Routes Nest dédiées plutôt qu’un plugin Better Auth.',
          reason:
            'Le plugin Admin ne connaît pas ces appareils ; les routes Nest profitent de la garde `@Roles` et réutilisent le même magasin que le plugin `known-devices`.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/admin/admin.controller.ts',
          role: 'Les trois routes `/admin/users/:userId/trusted-devices`.',
        },
        {
          repo: 'backend',
          path: 'src/admin/admin.service.ts',
          role: 'Lecture et oubli via `knownDeviceStore`.',
        },
        {
          repo: 'backend',
          path: 'src/auth/known-devices/known-device-store.ts',
          role: 'Seul accès à la table `known_device`.',
        },
        {
          repo: 'backend',
          path: 'src/auth/known-devices/known-device-view.ts',
          role: 'Vue publique d’un appareil, sans l’empreinte du jeton.',
        },
        {
          repo: 'frontend',
          path: 'src/features/admin/components/user-trusted-devices-dialog.tsx',
          role: 'Fenêtre de la liste, oubli d’un appareil ou de tous.',
        },
        {
          repo: 'frontend',
          path: 'src/features/admin/lib/api.ts',
          role: 'Appels `listTrustedDevices`, `forgetTrustedDevice`, `forgetAllTrustedDevices`.',
        },
      ],
    },
    related: [
      'connexion-appareil-de-confiance',
      'administration-comptes',
      'appareils-connectes',
    ],
  },
  {
    slug: 'pages-erreur',
    title: 'Pages d’erreur',
    category: 'admin',
    summary:
      'Des pages « introuvable », « erreur » et « hors ligne » rassurantes, dont les mots et la sortie s’adaptent à la partie de l’application concernée.',
    status: 'stable',
    since: '2026-12-01',
    audience: ['visitor', 'user', 'guest', 'admin'],
    tags: ['404', '500', 'erreur', 'hors ligne', 'not-found', 'error boundary'],
    functional: {
      overview: [
        'Quand une adresse ne mène nulle part, ou qu’une page plante, l’application affiche une page d’état à sa signature : le code en grand (« 404 », « 500 »), dont le premier zéro devient l’orbe vocal animé, un titre, une phrase qui dit quoi faire, et un ou deux boutons.',
        'Les mots et le bouton de sortie suivent la partie de l’application visée, déduite de l’adresse : conversation, invitation, appel d’invité, connexion par QR code, connexion et inscription, profil, administration, ou le reste de l’application.',
      ],
      rules: [
        '**404** : pour `/amis/…` ou `/groupes/…`, « Conversation introuvable » ; pour `/invitation/…`, « Invitation introuvable » ; pour `/appel/…`, « Appel introuvable » ; pour `/connecter/…`, « Code introuvable » ; pour `/admin…`, une sortie « Retour à l’administration » ; sinon « Page introuvable » et « Retour à l’accueil ».',
        '**Erreur** : la page propose « Réessayer » et une sortie adaptée ; elle rassure (« Ce n’est pas de votre fait », « Vos messages ne sont pas perdus »).',
        'Une erreur dans l’accueil ou une conversation s’affiche à la place du contenu, à côté de la barre latérale, qui reste utilisable.',
        'Si le layout racine lui-même échoue, une page « 500 » complète le remplace, avec thème et police repris.',
        'Hors ligne, la page le dit (« Vous êtes hors ligne ») et réessaie d’elle-même dès le retour du réseau.',
        'En production, aucun détail technique n’est montré : seulement une **référence** (`digest`) à communiquer, qui permet de retrouver l’erreur dans les journaux du serveur. En développement, le message d’erreur s’affiche en plus.',
        'Les animations s’effacent si l’appareil demande moins de mouvement.',
      ],
      scenarios: [
        {
          title: 'Lien d’invitation expiré ou erroné',
          steps: [
            'La personne ouvre un lien `/invitation/…` qui ne correspond à rien.',
            'Elle voit « Invitation introuvable » et la consigne de demander un nouveau lien.',
            'Elle touche « Retour à l’accueil ».',
          ],
        },
        {
          title: 'Coupure réseau pendant une conversation',
          steps: [
            'Une erreur survient en ouvrant une conversation alors que le réseau est coupé.',
            'La page affiche « Vous êtes hors ligne » ; la barre latérale reste en place.',
            'Le réseau revient : la page réessaie seule et la conversation s’affiche.',
          ],
        },
      ],
      edgeCases: [
        'Après « Réessayer », si l’erreur se reproduit, la page reste affichée et le bouton redevient utilisable au bout de 1,5 seconde.',
        'Dans la page « 500 », la sortie est un lien classique qui recharge toute l’application, le routage de Next.js n’étant plus disponible.',
        'Une erreur levée côté client n’a pas toujours de référence : seule la phrase rassurante s’affiche alors.',
      ],
    },
    technical: {
      overview: [
        'Ce sont les conventions de fichiers de Next.js (App Router) : `src/app/not-found.tsx` (404 et `notFound()`), `src/app/error.tsx` (erreur dans une page), `src/app/(messagerie)/error.tsx` (erreur dans l’accueil ou une conversation, sans plein écran) et `src/app/global-error.tsx` (échec du layout racine, avec son propre `<html>`). Next.js leur passe `error` et `retry`.',
        'Le texte vient de tables par partie de l’application (`NOT_FOUND_COPY`, `ERROR_COPY`, `OFFLINE_COPY`), choisies par `sectionOf(pathname)`. Aucune route ni aucun événement côté serveur.',
      ],
      endpoints: [],
      socketEvents: [],
      models: [],
      routes: [
        '/amis/[userId]',
        '/groupes/[groupId]',
        '/invitation/[token]',
        '/appel/[token]',
        '/connecter/[code]',
        '/admin',
        '/profil',
      ],
      constants: [],
      security: [
        'Jamais le message ni la pile d’une erreur en production : ils peuvent contenir des données sensibles. Seul le `digest`, opaque, est affiché.',
        'L’erreur est écrite dans la console du navigateur (`console.error`) pour le diagnostic.',
      ],
    },
    implementation: {
      overview: [
        '`StatusPage` est la page d’état commune : halo d’arrière-plan, emblème (code dont le premier zéro est remplacé par l’orbe `VoiceHalo` portant l’icône), titre, phrase, gestes et note de bas de page, entrés en cascade avec Motion sous `ReducedMotionConfig`.',
        '`NotFoundView` et `ErrorView` choisissent les textes selon `sectionOf(usePathname())` ; `GlobalErrorView` utilise toujours les textes génériques et le code « 500 ».',
      ],
      flow: [
        'Next.js rend la page d’erreur correspondant au segment touché.',
        '`sectionOf` lit le premier segment de l’adresse (`amis`, `groupes`, `invitation`, `appel`, `connecter`, `connexion`, `inscription`, `profil`, `admin`) et renvoie la partie de l’application.',
        '`useIsOnline` suit `navigator.onLine` avec `useSyncExternalStore` ; hors ligne, `OFFLINE_COPY` remplace les textes et l’orbe passe en veille.',
        'Au retour du réseau, un effet appelle `retry()` sans attendre de geste.',
        'Le `digest` est extrait de l’erreur et affiché comme référence sélectionnable.',
      ],
      decisions: [
        {
          choice:
            'Des textes par partie de l’application plutôt qu’un message unique.',
          reason:
            'Une invitation expirée et une page inexistante n’appellent pas la même action : la sortie la plus utile change d’un endroit à l’autre.',
        },
        {
          choice: 'Une page d’erreur propre à `(messagerie)`.',
          reason:
            'Une conversation qui plante ne doit pas emporter la barre latérale : on peut en ouvrir une autre sans recharger.',
        },
        {
          choice: 'Réessai automatique au retour du réseau.',
          reason:
            'Hors ligne, rien n’est cassé : la personne n’a pas à deviner qu’il faut réessayer.',
        },
      ],
      files: [
        {
          repo: 'frontend',
          path: 'src/features/errors/lib/sections.ts',
          role: '`sectionOf` et les textes 404, erreur et hors ligne de chaque partie.',
        },
        {
          repo: 'frontend',
          path: 'src/features/errors/components/status-page.tsx',
          role: 'Mise en page et animation communes des pages d’état.',
        },
        {
          repo: 'frontend',
          path: 'src/features/errors/components/error-view.tsx',
          role: 'Pages d’erreur : réessai, hors ligne, référence, version « 500 ».',
        },
        {
          repo: 'frontend',
          path: 'src/features/errors/components/not-found-view.tsx',
          role: 'Page 404 adaptée à l’adresse.',
        },
        {
          repo: 'frontend',
          path: 'src/app/global-error.tsx',
          role: 'Remplace le layout racine en échec, avec thème et police.',
        },
        {
          repo: 'frontend',
          path: 'src/app/(messagerie)/error.tsx',
          role: 'Erreur dans l’accueil ou une conversation, à côté de la barre latérale.',
        },
      ],
    },
    related: ['socle-technique', 'theme-clair-sombre'],
  },
  {
    slug: 'socle-technique',
    title: 'Socle technique',
    category: 'admin',
    summary:
      'L’architecture commune aux deux dépôts : modules NestJS, authentification par défaut, Prisma, temps réel Socket.IO, présence et organisation du front par fonctionnalité.',
    status: 'stable',
    since: '2026-11-25',
    audience: ['admin'],
    tags: [
      'architecture',
      'nestjs',
      'prisma',
      'better-auth',
      'socket.io',
      'présence',
      'next.js',
      'onboarding',
    ],
    functional: {
      overview: [
        'Cette fiche est le point d’entrée des nouveaux développeurs. L’application se compose d’une API **NestJS** (dépôt `sse`) et d’un front **Next.js 16 / React 19** (dépôt `chat-nextjs`). L’API sert à la fois les routes HTTP, l’authentification Better Auth sous `/api/auth/*` et le temps réel Socket.IO, sur le même port.',
        'Tout est connecté par défaut : une route HTTP ou une connexion temps réel n’est accessible qu’avec une session valide, sauf exception déclarée. La présence « en ligne » des amis découle des connexions temps réel ouvertes.',
      ],
      rules: [
        'Toute route HTTP exige une session, sauf celles marquées `@AllowAnonymous()` (par exemple les photos de profil, certaines pièces jointes et l’accès des invités d’appel).',
        'Toute connexion Socket.IO des espaces `/` et `/social` doit porter un cookie de session valide ; l’identité vient de la session, jamais du client. L’espace `/call-guests` des invités sans compte a son propre contrôle.',
        'Fermer une session (déconnexion à distance, suspension, suppression du compte) ferme aussitôt ses connexions temps réel, après un événement `session:ended`.',
        'Un utilisateur est « en ligne » tant qu’au moins une connexion est ouverte, tous appareils et onglets confondus ; il passe « hors ligne » 5 secondes après la dernière fermeture, ce qui évite de clignoter en passant de l’accueil à une conversation.',
        'Seuls ses amis sont prévenus de ses arrivées et départs ; la date de dernière présence est enregistrée pour afficher « hors ligne depuis… ».',
        'Une session dure 30 jours, prolongée au plus une fois par jour ; les tentatives de connexion et d’inscription sont limitées à 5 par minute et par adresse IP.',
      ],
      scenarios: [
        {
          title: 'Ajouter une fonctionnalité de bout en bout',
          steps: [
            'Côté API, créer un module dans `src/<domaine>/` (contrôleur, service, éventuellement passerelle) et l’importer dans `AppModule`.',
            'Injecter Prisma avec `@InjectPrisma()` ; modifier `prisma/schema.prisma` puis créer la migration.',
            'Valider les entrées avec `ZodValidationPipe` ; ne marquer `@AllowAnonymous()` que ce qui doit vraiment être public.',
            'Côté front, créer `src/features/<domaine>/` (composants, hooks, `lib/api.ts`, types) et appeler l’API avec `apiFetch`.',
            'Documenter la fonctionnalité dans l’annuaire, dans le même commit.',
          ],
        },
      ],
      edgeCases: [
        'Une base en retard sur le schéma est signalée au démarrage (« Base de données en retard : N migration(s) à appliquer »), au lieu d’échouer à la première requête.',
        'La présence et l’activité des sessions vivent en mémoire du processus : elles supposent une seule instance du serveur.',
        'Une erreur 500 de l’API est présentée au front par un message générique ; son message technique n’est jamais affiché.',
      ],
    },
    technical: {
      overview: [
        '**API.** `src/main.ts` crée l’application avec `bodyParser: false` (Better Auth lit lui-même ses corps) et active le CORS pour `CLIENT_ORIGIN` avec cookies. `AppModule` monte `AuthModule.forRoot({ auth, middleware: setClientIp })` de `@thallesp/nestjs-better-auth`, qui expose Better Auth et installe une garde globale ; puis `DatabaseModule` (global) et les modules métier : `SocialModule`, `ProfileModule`, `InvitesModule`, `QuietModeModule`, `ChatModule`, `CallModule`, `TalkieModule`, `ScheduledModule`, `BroadcastModule`, `AdminModule`.',
        '**Données.** Prisma 7 sur PostgreSQL, avec l’adaptateur `PrismaPg` ; un client unique (`src/database/prisma.ts`) partagé entre Better Auth (chargé hors de l’injection de dépendances) et Nest (`@InjectPrisma()`). Le client est généré dans `src/generated/prisma`.',
        '**Temps réel.** Plusieurs passerelles partagent l’espace par défaut (`ChatGateway`, `CallGateway`, `TalkieGateway`, `TogetherGateway`, `ScheduledGateway`) ; `SocialGateway` vit dans `/social` et `GuestCallGateway` dans `/call-guests`. Le middleware `authenticateSocket` authentifie par le cookie de la poignée de main. Les événements du cycle de vie des comptes (`accountEvents` : `updated$`, `signedOutEverywhere$`, `deleted$`) relient Better Auth aux passerelles.',
        '**Front.** App Router dans `src/app` (pages minces), logique dans `src/features/<domaine>/` (`components`, `hooks`, `lib`, `types.ts`), outils partagés dans `src/lib` : `apiFetch` (HTTP avec cookie), `authClient` (client Better Auth et ses plugins), `API_URL`. Les connexions Socket.IO se créent dans `features/chat/lib/socket.ts` (une par conversation) et `features/social/lib/socket.ts` (une partagée).',
      ],
      endpoints: [],
      socketEvents: [
        {
          name: 'session:ended',
          direction: 'server-to-client',
          description:
            'La session de cette connexion vient d’être supprimée : le front renvoie à la connexion, puis la connexion est fermée.',
        },
        {
          name: 'presence:changed',
          direction: 'server-to-client',
          description:
            'Espace `/social` : un ami arrive ou part (`userId`, `online`, `lastSeenAt`).',
        },
        {
          name: 'friend:presence',
          direction: 'server-to-client',
          description:
            'Espace par défaut : présence de l’ami d’une conversation privée, à l’ouverture puis à chaque changement.',
        },
      ],
      models: ['User', 'Session', 'Account', 'Verification'],
      routes: [],
      constants: [
        {
          name: 'CLIENT_ORIGIN',
          value: 'http://localhost:3000 (par défaut)',
          description:
            'Seule origine autorisée pour le CORS HTTP et WebSocket et pour Better Auth (CSRF).',
        },
        {
          name: 'PORT',
          value: '3001 (par défaut)',
          description:
            'Port de l’API ; le front la trouve via `NEXT_PUBLIC_API_URL` (`API_URL`).',
        },
        {
          name: 'OFFLINE_GRACE_MS',
          value: '5000',
          description: 'Délai avant d’annoncer un départ « hors ligne ».',
        },
        {
          name: 'WRITE_EVERY_MS',
          value: '60_000',
          description:
            'La dernière activité d’une session n’est écrite en base qu’une fois par minute au plus.',
        },
        {
          name: 'SESSION_EXPIRES_IN_SECONDS / SESSION_UPDATE_AGE_SECONDS',
          value: '30 jours / 1 jour',
          description: 'Durée d’une session et fréquence de sa prolongation.',
        },
        {
          name: 'AUTH_RATE_LIMIT_PER_MINUTE',
          value: '5',
          description:
            'Tentatives de connexion et d’inscription par IP et par minute (compteur en base).',
        },
      ],
      security: [
        'Garde globale : une route publique doit l’être explicitement (`@AllowAnonymous()`) ; un oubli ferme la route, il ne l’ouvre pas.',
        '`trustedOrigins: [CLIENT_ORIGIN]` : seul le front peut appeler l’API d’authentification.',
        'L’IP du client est déposée par le serveur dans `x-client-ip` (`setClientIp`), jamais lue dans un en-tête fourni par le navigateur.',
        'Pas de cache de session en cookie : chaque requête relit la session en base, une session fermée l’est aussitôt partout.',
        'Les entrées sont validées par des schémas zod (`ZodValidationPipe`) ; les écrans du front ne font qu’adapter l’affichage, le serveur décide.',
      ],
    },
    implementation: {
      overview: [
        'Better Auth vit hors de l’injection de dépendances de Nest : sa configuration (`src/auth/auth.ts`) est chargée à l’import. C’est pourquoi le client Prisma est un singleton de module, et pourquoi les événements de comptes passent par des `Subject` RxJS (`accountEvents`) auxquels les passerelles s’abonnent.',
        '`sessionActivity` suit, hors de Nest, les connexions temps réel de chaque session : il note `lastActiveAt` et ferme ces connexions quand la session est supprimée (hook `sessionHooks.delete.after`). `PresenceService` compte les connexions par utilisateur et publie les arrivées et départs effectifs.',
      ],
      flow: [
        'Requête HTTP : `setClientIp` pose l’IP, la garde globale lit la session Better Auth (cookie), `@Roles` éventuel, puis le contrôleur.',
        'Connexion Socket.IO : `authenticateSocket` appelle `auth.api.getSession` avec les en-têtes de la poignée de main, remplit `socket.data.user` et `socket.data.sessionId`, et confie la connexion à `sessionActivity`.',
        'À l’ouverture, la passerelle rejoint la salle de l’utilisateur (`userRoom`) et appelle `presence.connected` ; à la fermeture, `presence.disconnected` lance le délai de grâce.',
        'Après le délai, `goOffline` enregistre `lastSeenAt` et publie le départ ; `SocialGateway` l’envoie aux seuls amis (`presence:changed`).',
        'Quand Better Auth ferme toutes les sessions d’un compte, `signedOutEverywhere$` fait émettre `session:ended` et déconnecter la salle de l’utilisateur dans chaque passerelle, et supprime ses abonnements push.',
        'Au démarrage, `DatabaseModule` compare les migrations appliquées aux fichiers et avertit d’un retard.',
      ],
      decisions: [
        {
          choice: 'Authentification obligatoire par défaut (garde globale).',
          reason:
            'Une nouvelle route oubliée reste fermée ; les rares routes publiques sont visibles par leur décorateur.',
        },
        {
          choice: 'Un seul client Prisma partagé par Better Auth et Nest.',
          reason:
            'Une seule réserve de connexions, et Better Auth en a besoin dès le chargement de sa configuration, avant l’injection de dépendances.',
        },
        {
          choice: 'Présence en mémoire, seule la dernière présence en base.',
          reason:
            'L’état « en ligne » change sans cesse ; l’écrire en base coûterait cher. La limite assumée est le fonctionnement sur une seule instance.',
        },
        {
          choice:
            'Front organisé par fonctionnalité (`src/features/*`), pages App Router minces.',
          reason:
            'Chaque domaine regroupe composants, hooks, appels et types ; les fichiers de `src/app` se contentent d’assembler.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/app.module.ts',
          role: 'Assemble les modules et monte Better Auth avec sa garde globale.',
        },
        {
          repo: 'backend',
          path: 'src/main.ts',
          role: 'Démarrage : CORS, port, parseurs laissés à Better Auth.',
        },
        {
          repo: 'backend',
          path: 'src/auth/auth.ts',
          role: 'Configuration Better Auth : sessions, limitation, hooks et plugins.',
        },
        {
          repo: 'backend',
          path: 'src/auth/socket-auth.ts',
          role: 'Middleware d’authentification des connexions Socket.IO.',
        },
        {
          repo: 'backend',
          path: 'src/auth/session-activity.ts',
          role: 'Connexions temps réel par session, dernière activité, fermeture immédiate.',
        },
        {
          repo: 'backend',
          path: 'src/social/presence.service.ts',
          role: 'Présence en ligne, délai de grâce et dernière présence.',
        },
        {
          repo: 'backend',
          path: 'src/database/database.module.ts',
          role: 'Injection du client Prisma et alerte de migrations en retard.',
        },
        {
          repo: 'backend',
          path: 'prisma/schema.prisma',
          role: 'Schéma de la base, dont les modèles attendus par Better Auth.',
        },
        {
          repo: 'frontend',
          path: 'src/lib/api.ts',
          role: '`apiFetch` : appels HTTP avec cookie et erreurs traduites.',
        },
        {
          repo: 'frontend',
          path: 'src/lib/auth-client.ts',
          role: 'Client Better Auth et ses plugins côté front.',
        },
      ],
    },
    related: [
      'administration-comptes',
      'appareils-connectes',
      'deconnexion-propre',
      'pages-erreur',
      'annuaire-fonctionnalites',
    ],
  },
];
