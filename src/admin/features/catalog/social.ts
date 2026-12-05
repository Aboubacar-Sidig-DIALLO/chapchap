import type { FeatureDoc } from '../feature-catalog.types';

/** Fiches des domaines « Amis & invitations » et « Profil & personnalisation ». */
export const socialFeatures: FeatureDoc[] = [
  {
    slug: 'amis',
    title: 'Amis et présence',
    category: 'social',
    summary:
      'Rechercher quelqu’un par son nom, devenir amis, voir qui est en ligne et se parler en privé ; retirer un ami ferme aussitôt la conversation.',
    status: 'stable',
    since: '2026-11-25',
    audience: ['user'],
    tags: [
      'amis',
      'demande d’ami',
      'recherche',
      'présence',
      'en ligne',
      'hors ligne depuis',
      'conversation privée',
      'retirer un ami',
    ],
    functional: {
      overview: [
        'L’amitié est la porte d’entrée de toute conversation privée : on ne peut écrire, envoyer un vocal ou appeler qu’un **ami**, c’est-à-dire quelqu’un dont on a accepté la demande (ou qui a accepté la nôtre). On trouve une personne par son **nom** depuis l’accueil, puis on lui envoie une demande ; elle l’accepte ou la refuse.',
        'L’accueil liste les amis avec leur **présence** : « En ligne », « Hors ligne depuis 5 min / 3 h / 2 j », puis « Vu le 12 nov. » au-delà d’une semaine. Cette information n’est montrée qu’aux amis, jamais à une simple demande en cours. L’adresse email d’un utilisateur n’est jamais montrée à personne.',
      ],
      rules: [
        'La recherche porte sur le nom, sans tenir compte de la casse, exige au moins 2 caractères (50 au plus) et renvoie au plus 20 personnes, soi-même exclu, chacune avec le lien qu’on a avec elle (aucun, ami, demande reçue, demande envoyée).',
        'Il n’existe qu’un seul lien par paire de personnes. Envoyer une demande à quelqu’un qui nous en a déjà envoyé une vaut **acceptation** : on devient amis directement.',
        'On ne peut pas s’ajouter soi-même ; une personne inconnue renvoie « Utilisateur introuvable ».',
        'Une seule action, « Retirer », sert à retirer un ami, refuser une demande reçue ou annuler une demande envoyée. Un refus n’est jamais annoncé à l’autre : sa liste se met simplement à jour.',
        'Une demande reçue et une demande acceptée sont annoncées en direct (bandeau sur l’accueil) et, application fermée, par notification push.',
        'Retirer un ami ferme immédiatement la conversation privée des deux côtés et efface ses messages ; un éventuel blocage entre eux disparaît avec l’amitié.',
        'La présence couvre tous les appareils et onglets : on est « en ligne » tant qu’au moins une connexion est ouverte, et l’on ne passe « hors ligne » qu’après 5 secondes sans connexion, pour ne pas clignoter en changeant de page.',
        'Sur l’accueil, les amis en ligne apparaissent d’abord, puis les autres par ordre alphabétique ; un ami épinglé est affiché dans « Épinglées » et non deux fois.',
      ],
      scenarios: [
        {
          title: 'Devenir amis par la recherche',
          steps: [
            'Léa tape « Sam » dans la recherche de l’accueil.',
            'Elle touche « Ajouter » à côté de Samuel : la demande part, son bouton devient « Demande envoyée ».',
            'Samuel voit aussitôt la demande arriver (bandeau, ou notification s’il est hors de l’application) et touche « Accepter ».',
            'Léa est prévenue ; chacun voit l’autre dans ses amis, avec sa présence, et peut ouvrir la conversation privée.',
          ],
        },
        {
          title: 'Retirer un ami',
          steps: [
            'Depuis le menu « … » de la ligne de l’ami, Léa choisit « Retirer de vos amis » et confirme.',
            'La conversation, si elle était ouverte chez l’un ou l’autre, se ferme ; ses messages sont effacés.',
            'Chacun disparaît de la liste de l’autre, sans annonce ; une nouvelle demande reste possible plus tard.',
          ],
        },
      ],
      edgeCases: [
        'Deux personnes qui s’envoient une demande au même instant : la seconde écriture échoue sur la contrainte d’unicité, et le serveur reprend à partir du lien créé par l’autre, ce qui aboutit à une amitié.',
        'Renvoyer une demande déjà envoyée ne change rien et ne déclenche aucune annonce.',
        'Un ami qui ne s’est jamais déconnecté depuis la mise en place de la présence s’affiche simplement « Hors ligne », sans date.',
        'Base momentanément indisponible au passage hors ligne : la date de dernière présence n’est pas enregistrée, mais le départ est tout de même annoncé aux amis.',
        'Une personne qui supprime son compte disparaît des listes de ses amis et demandes, et leurs conversations privées se ferment.',
      ],
    },
    technical: {
      overview: [
        'L’API REST `FriendsController` (`src/social/friends.controller.ts`) porte la recherche, la liste et les actions ; `FriendsService` lit et écrit le modèle `Friendship`, où chaque paire est rangée dans un ordre fixe (`userAId` < `userBId`) avec une contrainte d’unicité.',
        'Le temps réel passe par l’espace Socket.IO `/social` (`SocialGateway`) : il ne fait que **prévenir** (`social:changed`), et le client recharge ensuite ses listes depuis l’API, seule source de vérité. La présence est tenue en mémoire par `PresenceService` (compteur de connexions par utilisateur) ; seule la date `User.lastSeenAt` est enregistrée.',
      ],
      endpoints: [
        {
          method: 'GET',
          path: '/users/search?q=',
          description:
            'Recherche par nom (2 à 50 caractères), au plus 20 résultats avec la relation de chacun.',
        },
        {
          method: 'GET',
          path: '/friends',
          description:
            'Amis (avec présence, appel en cours, blocage, épingle) et demandes reçues et envoyées, triés par nom.',
        },
        {
          method: 'POST',
          path: '/friends/:userId',
          description:
            'Envoie une demande, ou accepte celle reçue ; renvoie la nouvelle relation.',
        },
        {
          method: 'DELETE',
          path: '/friends/:userId',
          description:
            'Retire un ami, refuse ou annule une demande ; efface aussi les blocages entre les deux.',
        },
      ],
      socketEvents: [
        {
          name: 'social:changed',
          direction: 'server-to-client',
          description:
            'Espace `/social` : les listes de l’utilisateur ont changé ; `notice` (`friend-request`, `friend-accepted`) accompagne ce qui mérite une annonce.',
        },
        {
          name: 'presence:changed',
          direction: 'server-to-client',
          description:
            'Espace `/social` : un ami arrive ou quitte l’application (`online`, `lastSeenAt`), envoyé à ses seuls amis.',
        },
        {
          name: 'friend:presence',
          direction: 'server-to-client',
          description:
            'Espace des conversations : présence de l’ami, à l’ouverture d’une conversation privée puis à chaque changement.',
        },
        {
          name: 'conversation:closed',
          direction: 'server-to-client',
          description:
            'La conversation privée n’est plus accessible (ami retiré, compte supprimé) : la connexion se ferme.',
        },
      ],
      models: ['Friendship', 'User'],
      routes: ['/', '/amis/[userId]'],
      constants: [
        {
          name: 'SEARCH_MIN_LENGTH',
          value: '2',
          description: 'Nombre minimal de caractères d’une recherche.',
        },
        {
          name: 'SEARCH_MAX_LENGTH',
          value: '50',
          description: 'Longueur maximale d’une recherche.',
        },
        {
          name: 'SEARCH_MAX_RESULTS',
          value: '20',
          description: 'Nombre maximal de personnes renvoyées.',
        },
        {
          name: 'OFFLINE_GRACE_MS',
          value: '5000',
          description:
            'Délai de grâce avant de passer « hors ligne » après la dernière connexion fermée.',
        },
      ],
      security: [
        'Toutes les routes exigent une session (garde globale de Better Auth) ; l’identifiant cible est validé par `idSchema` (1 à 64 caractères).',
        'Seuls `id`, `name` et `image` d’un autre utilisateur sont exposés (`PUBLIC_USER_SELECT`, `toPublicUser`) : jamais son email, qui suffirait à se connecter à son compte.',
        'La recherche échappe `%` et `_` (`escapeLike`) : ils sont pris au pied de la lettre, pas comme jokers.',
        'La présence n’est envoyée qu’aux amis acceptés, jamais à une demande en attente.',
        'L’accès à une conversation privée est revérifié en base avant chaque action (`ConversationAccessService.rights`) : une amitié retirée coupe l’accès même sur une connexion déjà ouverte.',
      ],
    },
    implementation: {
      overview: [
        'Un seul enregistrement `Friendship` décrit le lien d’une paire, quel que soit son état (`PENDING` ou `ACCEPTED`) ; `requesterId` dit qui a demandé, d’où la relation vue de chacun (`incoming` / `outgoing`). La paire est normalisée par `pairOf`, ce qui garantit un seul lien et une clé de conversation identique pour les deux (`directKey`, `direct:<a>:<b>`).',
        'Côté front, `useSocial` charge amis, groupes, invitations et non-lus en parallèle, puis recharge tout à chaque `social:changed` ; `formatPresence` met en mots la présence et `byPresenceThenName` trie la liste.',
      ],
      flow: [
        '`POST /friends/:userId` : `FriendsService.addFriend` crée un lien `PENDING` (pour de bon ou tempo, avec un mot écrit ou vocal facultatif) ou, si l’autre avait déjà demandé, le passe à `ACCEPTED` et efface ce mot.',
        'Si quelque chose a changé, le contrôleur émet `social:changed` à l’autre avec une annonce (`friend-request` ou `friend-accepted`, doublée d’une notification push), puis à soi-même sans annonce pour mettre à jour ses autres onglets.',
        '`DELETE /friends/:userId` : une transaction supprime le lien et les `UserBlock` entre les deux ; `SocialEvents.revokeAccess` fait fermer la conversation par le chat (`conversation:closed`) et effacer ses messages.',
        'À chaque connexion à `/social`, `PresenceService.connected` incrémente le compteur ; à la dernière déconnexion, un minuteur de 5 s écrit `lastSeenAt` puis publie le départ, que `SocialGateway` relaie aux amis (`presence:changed`) et `ChatGateway` aux conversations privées ouvertes (`friend:presence`).',
      ],
      decisions: [
        {
          choice:
            'Une seule ligne par paire, rangée dans un ordre fixe, avec contrainte d’unicité.',
          reason:
            'Impossible d’avoir deux liens contradictoires ; la demande croisée simultanée se résout en relisant le lien de l’autre (erreur Prisma `P2002`).',
        },
        {
          choice:
            'Le socket prévient, l’API fait foi : `social:changed` ne transporte pas les listes.',
          reason:
            'Un seul chemin de lecture (l’API) pour l’état, et aucun risque qu’un événement manqué laisse une liste fausse : le rechargement suivant la corrige.',
        },
        {
          choice:
            'Présence en mémoire, seule la dernière présence en base, avec un délai de grâce.',
          reason:
            'Aucune écriture à chaque changement de page ; le délai évite de passer « hors ligne » le temps qu’une connexion soit remplacée par une autre.',
        },
        {
          choice: 'Un refus de demande n’est jamais annoncé.',
          reason:
            'On ne signale pas un rejet : la demande disparaît simplement de la liste de celui qui l’avait envoyée.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/social/friends.controller.ts',
          role: 'Routes de recherche, de liste, d’ajout et de retrait d’amis, et notifications temps réel.',
        },
        {
          repo: 'backend',
          path: 'src/social/friends.service.ts',
          role: 'Règles de l’amitié : relation, demande croisée, retrait avec ses blocages.',
        },
        {
          repo: 'backend',
          path: 'src/social/presence.service.ts',
          role: 'Présence en mémoire, délai de grâce et date de dernière présence.',
        },
        {
          repo: 'backend',
          path: 'src/social/social.gateway.ts',
          role: 'Espace `/social` : `social:changed` et `presence:changed` aux seuls intéressés.',
        },
        {
          repo: 'backend',
          path: 'src/social/conversation-access.service.ts',
          role: 'Accès à une conversation privée réservé aux amis, revérifié avant chaque action.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/hooks/use-social.ts',
          role: 'Chargement des listes, actions sur les amis et rechargement à chaque événement.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/friends-section.tsx',
          role: 'Section « Amis » de l’accueil, triée par présence puis par nom.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/lib/presence.ts',
          role: 'Libellés de présence et tri des amis.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/relation-actions.tsx',
          role: 'Boutons Ajouter, Accepter, Refuser, Annuler selon la relation.',
        },
      ],
    },
    related: [
      'invitation-ami-qr-lien',
      'amis-tempo',
      'bloquer-ami',
      'epingler-discussions',
      'conversations-texte',
      'notifications-push',
      'appels-audio-video',
    ],
  },

  {
    slug: 'invitation-ami-qr-lien',
    title: 'Inviter par QR code ou lien éphémère',
    category: 'social',
    summary:
      'Un QR code ou un lien valable une minute pour devenir ami, ou rejoindre un groupe, sans avoir à se chercher par son nom.',
    status: 'stable',
    since: '2026-11-27',
    audience: ['user', 'group-owner', 'group-admin', 'visitor'],
    tags: [
      'invitation',
      'QR code',
      'lien',
      'une minute',
      'éphémère',
      'partage',
      'rejoindre un groupe',
    ],
    functional: {
      overview: [
        'Pour devenir ami avec quelqu’un en face de soi, ou lui envoyer un lien, on ouvre « Inviter un ami » : un **QR code** et un **lien** apparaissent, avec un compte à rebours d’**une minute**. Celui qui le scanne ou l’ouvre voit qui l’invite et accepte d’un geste : les deux deviennent amis immédiatement, sans demande à valider.',
        'Le même mécanisme sert à inviter dans un **groupe** (fiche du groupe, « Inviter par lien »), réservé au propriétaire et aux administrateurs, y compris pour des personnes qui ne sont pas amies avec eux. Une personne sans compte passe d’abord par la connexion ou l’inscription, puis revient à l’invitation.',
      ],
      rules: [
        'Un lien vaut **une minute** à partir de sa création ; passé ce délai, il ne fonctionne plus et la page l’affiche comme expiré.',
        'Chaque utilisateur a **une seule invitation active par cible** (lui-même, ou tel groupe) : rouvrir la fenêtre réaffiche le même QR code tant qu’il vaut.',
        '« Nouveau lien » remplace l’invitation en cours : l’ancien lien cesse aussitôt de marcher. « Désactiver » l’arrête avant l’heure.',
        'Accepter une invitation d’ami rend amis d’emblée, même si une demande était en cours dans un sens ou dans l’autre.',
        'Accepter une invitation de groupe y fait entrer directement ; l’invitation ou la demande d’adhésion en attente de cette personne s’efface.',
        'L’auteur ne peut pas accepter sa propre invitation : la page lui dit de la faire scanner par la personne à inviter.',
        'L’auteur est prévenu en direct (et par push) que son invitation a été acceptée ; les autres membres du groupe voient leur liste se mettre à jour.',
        'Une invitation de groupe n’est créée que par le propriétaire ou un administrateur, et ses droits sont revérifiés au moment de l’acceptation.',
      ],
      scenarios: [
        {
          title: 'Devenir amis en face à face',
          steps: [
            'Samuel touche « Inviter un ami » sur l’accueil : un QR code s’affiche avec « 0:59 ».',
            'Léa le scanne avec l’appareil photo de son téléphone : la page `/invitation/…` affiche « Samuel vous invite ».',
            'Elle touche « Devenir amis » : elle arrive directement dans leur conversation privée.',
            'Samuel voit l’annonce « Léa a accepté votre invitation ».',
          ],
        },
        {
          title: 'Inviter quelqu’un sans compte dans un groupe',
          steps: [
            'L’administrateur du groupe ouvre « Inviter par lien » et partage le lien.',
            'La personne l’ouvre sans être connectée : elle est envoyée vers la connexion, crée son compte, puis revient à l’invitation.',
            'Si la minute n’est pas écoulée, elle voit le groupe, son nombre de membres, et touche « Rejoindre le groupe ».',
          ],
        },
      ],
      edgeCases: [
        'Lien expiré, désactivé, remplacé, mal recopié, auteur supprimé ou groupe disparu : la réponse est toujours la même (« Cette invitation a expiré… »), pour ne rien laisser deviner.',
        'L’auteur n’est plus administrateur, n’est plus membre, ou le groupe est verrouillé au moment de l’acceptation : le lien est traité comme expiré.',
        'Groupe complet (50 membres) : l’acceptation est refusée avec « Ce groupe est complet ».',
        'Déjà amis, ou déjà membre : la page l’indique (« Vous êtes déjà amis… ») et propose d’ouvrir la conversation.',
        'Redémarrage du serveur : toutes les invitations en cours disparaissent, il suffit d’en générer une nouvelle.',
        'Une personne sans compte qui met plus d’une minute à s’inscrire retrouve un lien expiré et doit en demander un autre.',
      ],
    },
    technical: {
      overview: [
        'Le module `InvitesModule` expose `/invites`. Les invitations ne sont **jamais écrites en base** : `InviteStore` les garde en mémoire, indexées par jeton et par « emplacement » (`<auteur>:friend` ou `<auteur>:group:<id>`), ce qui borne leur nombre à une par auteur et par cible.',
        'L’acceptation s’appuie sur `FriendsService.befriend` (amitié directe) ou `GroupsService.joinByInvite` (adhésion dans une transaction qui revérifie les droits de l’auteur et le verrouillage). Le front affiche le lien et le QR code (`InvitePanel`) et la page d’accueil de l’invité (`/invitation/[token]`).',
      ],
      endpoints: [
        {
          method: 'POST',
          path: '/invites',
          description:
            'Crée (ou réaffiche) l’invitation vers `target` (`friend` ou `group`) ; `renew: true` en crée une nouvelle.',
        },
        {
          method: 'GET',
          path: '/invites/:token',
          description:
            'Aperçu pour celui qui ouvre le lien : auteur, groupe, date d’expiration, statut (`pending`, `own`, `done`).',
        },
        {
          method: 'POST',
          path: '/invites/:token/accept',
          description:
            'Accepte : renvoie la conversation à ouvrir (`direct` ou `group`).',
        },
        {
          method: 'DELETE',
          path: '/invites/:token',
          description: 'Son auteur désactive le lien avant l’heure.',
        },
      ],
      socketEvents: [
        {
          name: 'social:changed',
          direction: 'server-to-client',
          description:
            'Annonce `invite-accepted` à l’auteur ; mise à jour silencieuse pour l’invité et les autres membres du groupe.',
        },
      ],
      models: ['Friendship', 'GroupMember', 'Group', 'GroupInvitation'],
      routes: ['/invitation/[token]', '/connexion', '/inscription'],
      constants: [
        {
          name: 'INVITE_TTL_MS',
          value: '60 * 1000 (1 minute)',
          description: 'Durée de vie d’une invitation, identique côté front.',
        },
        {
          name: 'INVITE_TOKEN_BYTES',
          value: '24',
          description:
            'Aléa du jeton (192 bits), soit 32 caractères en base64url.',
        },
        {
          name: 'INVITE_TOKEN_PATTERN',
          value: '/^[A-Za-z0-9_-]{32}$/',
          description:
            'Forme attendue d’un jeton, vérifiée avant tout traitement.',
        },
        {
          name: 'INVITE_ENDING_MS',
          value: '15 * 1000',
          description:
            'Front : les 15 dernières secondes, le compte à rebours prend la couleur de l’urgence.',
        },
      ],
      security: [
        'Toutes les routes exigent une session ; l’invité sans compte est redirigé vers la connexion avec un retour limité aux chemins internes (`safeNextPath`), jamais vers un site externe.',
        'Jeton aléatoire de 192 bits (`randomBytes`), impossible à deviner même en essayant en masse.',
        'Réponse `410 Gone` identique pour un lien inconnu, expiré ou devenu caduc : rien à apprendre en essayant des jetons.',
        'Les droits de l’auteur sur le groupe (propriétaire ou administrateur, groupe non verrouillé) sont revérifiés dans la transaction d’acceptation, pas seulement à la création.',
        'La page `/invitation/[token]` n’est ni indexée (`robots: noindex`) ni transmise par l’en-tête `Referer` (`referrer: no-referrer`).',
      ],
    },
    implementation: {
      overview: [
        '`InviteStore` est une classe sans dépendance (testable seule) : `issue` réutilise l’invitation encore valable de l’emplacement, ou en crée une ; `prune` oublie les expirées à chaque émission. `InvitesService` y ajoute les vérifications métier et l’identité de l’auteur relue en base.',
        'Côté front, `useInviteLink` demande l’invitation à l’ouverture de la fenêtre et calcule le temps restant chaque seconde ; `QrCode` dessine le code en SVG (bibliothèque `uqr`, correction d’erreur « M »), toujours foncé sur fond blanc, même en thème sombre, pour les appareils photo.',
      ],
      flow: [
        'L’auteur ouvre la fenêtre : `POST /invites` renvoie le jeton, la cible, `expiresAt` et l’éventuel mot vocal ; le lien est `/invitation/<token>`.',
        'Le panneau affiche le QR code, le compte à rebours, et propose de partager (feuille de partage du téléphone, sinon presse-papiers), de copier, de renouveler ou de désactiver.',
        'L’invité ouvre le lien : `SessionGate` l’envoie se connecter si besoin, puis `GET /invites/:token` affiche l’auteur ou le groupe et le statut.',
        '« Devenir amis » ou « Rejoindre le groupe » : `POST /invites/:token/accept` ; le serveur crée l’amitié (`befriend`, upsert en `ACCEPTED`) ou l’adhésion (`joinByInvite`).',
        'Le contrôleur prévient l’auteur (`invite-accepted`), les autres intéressés, et signale un groupe modifié (`groupUpdated`) ; le front redirige vers la conversation ouverte par l’invitation.',
      ],
      decisions: [
        {
          choice: 'Invitations en mémoire seulement, pour une minute.',
          reason:
            'Rien à nettoyer en base, et un lien qui fuit (capture d’écran, message transféré) ne vaut presque rien : la durée rejoint l’esprit des messages éphémères.',
        },
        {
          choice: 'Une invitation active par auteur et par cible.',
          reason:
            'Rouvrir la fenêtre réaffiche le même code (pas de lien orphelin), et la mémoire utilisée reste bornée.',
        },
        {
          choice:
            'Accepter un lien vaut accord des deux : pas de demande à valider.',
          reason:
            'L’auteur a montré ou envoyé le lien lui-même ; lui faire encore accepter une demande ajouterait une étape sans sécurité supplémentaire.',
        },
        {
          choice: 'Même réponse `410` pour tous les cas d’invalidité.',
          reason:
            'Ne pas révéler si un jeton a existé, ni pourquoi il ne vaut plus.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/invites/invite-store.ts',
          role: 'Stockage en mémoire des invitations, un emplacement par auteur et par cible.',
        },
        {
          repo: 'backend',
          path: 'src/invites/invites.service.ts',
          role: 'Création, aperçu, acceptation et revérification des droits.',
        },
        {
          repo: 'backend',
          path: 'src/invites/invites.controller.ts',
          role: 'Routes `/invites` et notifications à l’auteur et aux membres.',
        },
        {
          repo: 'backend',
          path: 'src/invites/invites.constants.ts',
          role: 'Durée de vie et forme du jeton.',
        },
        {
          repo: 'backend',
          path: 'src/social/groups.service.ts',
          role: '`assertCanInvite` et `joinByInvite` : droits et adhésion transactionnelle.',
        },
        {
          repo: 'frontend',
          path: 'src/features/invites/components/invite-panel.tsx',
          role: 'QR code, compte à rebours, partage, renouvellement et désactivation.',
        },
        {
          repo: 'frontend',
          path: 'src/features/invites/hooks/use-invite-link.ts',
          role: 'État du lien affiché et temps restant.',
        },
        {
          repo: 'frontend',
          path: 'src/features/invites/components/invite-page.tsx',
          role: 'Page de l’invité : aperçu, acceptation, lien expiré.',
        },
        {
          repo: 'frontend',
          path: 'src/app/invitation/[token]/page.tsx',
          role: 'Route `/invitation/[token]`, non indexée et sans `Referer`.',
        },
        {
          repo: 'frontend',
          path: 'src/features/invites/components/qr-code.tsx',
          role: 'Dessin du QR code en SVG.',
        },
      ],
    },
    related: [
      'amis',
      'amis-tempo',
      'invitation-vocale',
      'invitations-groupe',
      'ajout-membre-non-ami',
      'inscription-verification-email',
    ],
  },

  {
    slug: 'invitation-vocale',
    title: 'Mot vocal joint à une invitation',
    category: 'social',
    summary:
      'Quelques secondes de voix jointes au QR code ou au lien, que l’invité écoute avant d’accepter : il sait qui l’invite et pourquoi.',
    status: 'stable',
    since: '2026-11-30',
    audience: ['user', 'group-owner', 'group-admin'],
    tags: ['invitation', 'mot vocal', 'vocal', 'QR code', 'lien', 'confiance'],
    functional: {
      overview: [
        'Sous le QR code d’une invitation, l’auteur peut enregistrer un **mot vocal** (« Viens, on t’attend ! »). La personne qui ouvre le lien l’entend avant d’accepter : on accepte plus volontiers une voix qu’on reconnaît, et l’on comprend pourquoi on est invité.',
      ],
      rules: [
        'Le mot vocal dure au plus **15 secondes** ; le serveur refuse un vocal de moins d’une demi-seconde ou de plus de 15 secondes.',
        'On l’enregistre, on le réécoute, puis on le joint ; on peut ensuite le réenregistrer ou le retirer.',
        'Il est rattaché à l’auteur et à la cible (ses invitations d’ami, ou tel groupe), pas à un lien précis : il accompagne aussi les liens renouvelés.',
        'Il reste valable **30 minutes** après avoir été joint, puis disparaît avec son fichier.',
        'Le remplacer ou le retirer efface aussitôt le précédent.',
        'Pour un groupe, seuls le propriétaire et les administrateurs peuvent le joindre, comme pour créer l’invitation.',
      ],
      scenarios: [
        {
          title: 'Rassurer un proche qui reçoit un lien',
          steps: [
            'Samuel ouvre « Inviter un ami », touche « Ajouter un mot vocal » et dit « C’est Samuel, viens qu’on se parle ici ».',
            'Il réécoute puis touche « Joindre à l’invitation », et envoie le lien à sa mère.',
            'Elle ouvre le lien : sous « Samuel vous invite », un encadré « Un mot de Samuel » lui fait entendre sa voix.',
            'Elle touche « Devenir amis ».',
          ],
        },
      ],
      edgeCases: [
        'Lien renouvelé dans la demi-heure : le même mot vocal l’accompagne, sans réenregistrer.',
        'Mot vocal expiré ou fichier disparu : l’invitation s’affiche simplement sans lui.',
        'Vocal déjà supprimé au moment de le joindre : « Ce mot vocal n’est plus disponible : enregistrez-le à nouveau ».',
        'Redémarrage du serveur : le mot vocal est perdu avec les invitations, il faut le réenregistrer.',
      ],
    },
    technical: {
      overview: [
        'Le vocal est d’abord envoyé comme une pièce jointe ordinaire (`POST /attachments`), puis rattaché par `PUT /invites/voice`. `InviteStore` garde, par emplacement auteur + cible, la pièce jointe et sa date d’expiration ; `InvitesService` aligne la durée de vie du fichier sur celle du mot (`AttachmentsService.expireAt`).',
        'L’aperçu (`GET /invites/:token`) et la création renvoient `voice` (`url`, `durationMs`, `waveform`) si le fichier existe encore ; le front le lit avec `VoiceNotePlayer`.',
      ],
      endpoints: [
        {
          method: 'PUT',
          path: '/invites/voice',
          description:
            'Rattache le vocal `attachmentId` aux invitations vers `target`, ou le retire (`attachmentId: null`).',
        },
        {
          method: 'POST',
          path: '/attachments',
          description:
            'Envoi préalable du fichier audio, avec sa durée et son onde.',
        },
        {
          method: 'GET',
          path: '/invites/:token',
          description: 'Aperçu de l’invitation, avec son mot vocal.',
        },
      ],
      socketEvents: [],
      models: [],
      routes: ['/invitation/[token]'],
      constants: [
        {
          name: 'INVITE_VOICE_MAX_MS',
          value: '15 * 1000',
          description: 'Durée maximale du mot vocal (identique côté front).',
        },
        {
          name: 'INVITE_VOICE_MIN_MS',
          value: '500',
          description: 'Durée minimale acceptée par le serveur.',
        },
        {
          name: 'INVITE_VOICE_TTL_MS',
          value: '30 * 60 * 1000 (30 minutes)',
          description:
            'Durée pendant laquelle le mot accompagne les invitations de son auteur.',
        },
      ],
      security: [
        'Seul un vocal (pièce jointe avec métadonnées `voice`) encore disponible et non scellé (`findPublic`) peut être joint.',
        'Pour un groupe, `assertCanInvite` est vérifié avant de rattacher le vocal.',
        'Le fichier ne survit pas au mot : sa date d’expiration est ramenée à celle du mot, et l’ancien fichier est supprimé dès qu’il est remplacé (`discard`).',
      ],
    },
    implementation: {
      overview: [
        'Le mot vocal est indexé par emplacement (`voiceBySlot`) et non par jeton : renouveler le lien, ou en refaire un après expiration, garde la même voix. Côté front, `InviteVoiceNote` réutilise l’enregistreur de prises `VoiceTakeRecorder` (aussi utilisé par les annonces), limité à 15 secondes.',
      ],
      flow: [
        'L’auteur enregistre une prise dans `InviteVoiceNote`, la réécoute, puis touche « Joindre à l’invitation ».',
        'Le front envoie le fichier (`uploadAttachment`) puis appelle `PUT /invites/voice` avec son identifiant.',
        '`InvitesService.setVoice` vérifie le vocal (`findVoiceNote`), fixe son expiration à 30 minutes, le range dans le store et supprime le précédent.',
        'À chaque aperçu ou création, `voiceOf` renvoie le mot s’il vaut encore et que son fichier existe ; la page de l’invité l’affiche dans « Un mot de … ».',
      ],
      decisions: [
        {
          choice: 'Un mot par auteur et par cible, pas par lien.',
          reason:
            'Un lien ne vit qu’une minute : réenregistrer à chaque renouvellement serait décourageant.',
        },
        {
          choice: 'Réutiliser les pièces jointes plutôt qu’un stockage dédié.',
          reason:
            'Même envoi, même lecture et même expiration que les vocaux des messages ; seule la durée de vie est ajustée.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/invites/invites.service.ts',
          role: '`setVoice`, `findVoiceNote` et `voiceOf` : validation et durée de vie du mot vocal.',
        },
        {
          repo: 'backend',
          path: 'src/invites/invite-store.ts',
          role: 'Mots vocaux par emplacement, avec leur expiration.',
        },
        {
          repo: 'backend',
          path: 'src/invites/invites.controller.ts',
          role: 'Route `PUT /invites/voice`.',
        },
        {
          repo: 'frontend',
          path: 'src/features/invites/components/invite-voice-note.tsx',
          role: 'Enregistrer, réécouter, joindre, réenregistrer ou retirer le mot vocal.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/voice-take-recorder.tsx',
          role: 'Enregistreur de prise courte partagé.',
        },
        {
          repo: 'frontend',
          path: 'src/features/invites/components/invite-page.tsx',
          role: 'Lecture du mot vocal par l’invité avant d’accepter.',
        },
      ],
    },
    related: [
      'invitation-ami-qr-lien',
      'enregistrement-vocal',
      'reecoute-avant-envoi',
    ],
  },

  {
    slug: 'bloquer-ami',
    title: 'Bloquer un ami',
    category: 'social',
    summary:
      'Couper toute communication avec un ami sans le retirer : plus aucun message, vocal, réaction ni appel, dans un sens comme dans l’autre, jusqu’au déblocage.',
    status: 'stable',
    since: '2026-12-01',
    audience: ['user'],
    tags: ['bloquer', 'débloquer', 'ami', 'harcèlement', 'conversation privée'],
    functional: {
      overview: [
        'Bloquer un ami permet de faire une pause sans rompre l’amitié : on **reste amis**, mais plus rien ne passe entre les deux, dans un sens comme dans l’autre. La conversation reste lisible et se verrouille ; débloquer rétablit tout immédiatement.',
      ],
      rules: [
        'On ne peut bloquer qu’un **ami** accepté : « Vous ne pouvez bloquer que vos amis ».',
        'Bloqué, plus rien ne passe entre les deux : ni message, ni vocal, ni réaction, ni appel, ni talkie-walkie, ni message programmé ou annonce.',
        'Un appel en cours entre les deux prend fin aussitôt.',
        'Seul celui qui a bloqué peut débloquer ; l’autre voit seulement « Vous ne pouvez pas écrire à cette personne pour le moment ».',
        'La personne bloquée n’en reçoit aucune annonce ni notification.',
        'Bloquer se confirme ; débloquer est immédiat, depuis le menu de l’ami ou le bouton « Débloquer » de la conversation.',
        'Retirer l’ami efface le blocage avec l’amitié.',
        'Sur l’accueil, un ami bloqué par soi est marqué « Bloqué » à la place de sa présence.',
      ],
      scenarios: [
        {
          title: 'Faire une pause avec un ami',
          steps: [
            'Léa ouvre le menu « … » de Samuel et choisit « Bloquer », puis confirme.',
            'Leur conversation se verrouille des deux côtés, sans qu’il en soit averti ; s’ils étaient en appel, il prend fin.',
            'Plus tard, Léa touche « Débloquer » dans la conversation : tout redevient possible.',
          ],
        },
      ],
      edgeCases: [
        'Bloquer deux fois de suite ne change rien et ne renvoie aucun événement.',
        'Les deux amis peuvent se bloquer mutuellement : chacun doit alors débloquer de son côté.',
        'Conversation ouverte au moment du blocage : ses droits sont relus et l’interface se verrouille sans rechargement.',
        'En mode simplifié, le menu « … » de la ligne est masqué : bloquer se fait depuis la conversation.',
      ],
    },
    technical: {
      overview: [
        'Le blocage est un enregistrement `UserBlock` (clé `blockerId` + `blockedId`). `ConversationAccessService` en déduit les droits de la conversation privée via `directRights` : toutes les actions (`write`, `voice`, `call`) reçoivent la restriction `blocking` (je l’ai bloqué) ou `blocked` (il m’a bloqué).',
        'Le changement est diffusé en interne par `SocialEvents.directBlockChanged$` : le chat relit les droits des connexions ouvertes, et l’appel en cours est terminé par `CallCoordinator.endCall`.',
      ],
      endpoints: [
        {
          method: 'POST',
          path: '/friends/:userId/block',
          description: 'Bloque un ami (204).',
        },
        {
          method: 'DELETE',
          path: '/friends/:userId/block',
          description:
            'Débloque (204) ; sans effet si l’on n’avait pas bloqué.',
        },
        {
          method: 'GET',
          path: '/friends',
          description:
            'Chaque ami porte `blocking` : `by-me`, `by-them` ou `null`.',
        },
      ],
      socketEvents: [
        {
          name: 'conversation:updated',
          direction: 'server-to-client',
          description:
            'Espace des conversations : nouveaux droits de la conversation privée après un blocage ou un déblocage.',
        },
        {
          name: 'social:changed',
          direction: 'server-to-client',
          description:
            'Mise à jour silencieuse des listes des deux amis (aucune annonce).',
        },
        {
          name: 'call:changed',
          direction: 'server-to-client',
          description: 'L’appel en cours entre eux a pris fin (`call: null`).',
        },
      ],
      models: ['UserBlock', 'Friendship'],
      routes: ['/', '/amis/[userId]'],
      constants: [],
      security: [
        'Les droits sont relus en base avant chaque action (message, réaction, vocal, talkie, envoi programmé, annonce), pas seulement à l’ouverture de la conversation.',
        'Même une réaction emoji est refusée entre amis bloqués (`isBlocked`).',
        'Seul le bloqueur peut supprimer son blocage : `unblock` ne supprime que la ligne où il est `blockerId`.',
      ],
    },
    implementation: {
      overview: [
        'Plutôt qu’une table de permissions à part, le blocage se traduit en **restrictions** du même type que celles des groupes (`Restriction`) : tout le code qui sait refuser une action à un membre restreint refuse aussi celle d’un ami bloqué, avec un message adapté (`RESTRICTION_MESSAGES`).',
      ],
      flow: [
        '`POST /friends/:userId/block` : `FriendsService.block` vérifie l’amitié acceptée puis crée la ligne `UserBlock` (`skipDuplicates`).',
        'Si elle est nouvelle, le contrôleur émet `social:changed` aux deux, sans annonce, puis `directBlockChanged` sur la clé `direct:<a>:<b>`.',
        '`ChatGateway.refreshDirectConversation` relit la conversation pour chaque connexion ouverte et émet `conversation:updated` ; `CallGateway` termine l’appel en cours.',
        'Côté front, `chat-room.tsx` affiche la conversation verrouillée et, pour le bloqueur, le bouton « Débloquer » ; `friend-row.tsx` affiche « Bloqué ».',
      ],
      decisions: [
        {
          choice: 'Rester amis pendant le blocage.',
          reason:
            'On peut faire une pause sans perdre le lien ni devoir renvoyer une demande ; retirer l’ami reste possible à part.',
        },
        {
          choice: 'Le blocage vaut dans les deux sens.',
          reason:
            'Bloquer quelqu’un tout en continuant à lui écrire serait un moyen de harceler sans réponse possible.',
        },
        {
          choice: 'Aucune annonce à la personne bloquée.',
          reason:
            'Éviter l’escalade : elle constate seulement qu’elle ne peut plus écrire « pour le moment ».',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/social/friends.service.ts',
          role: '`block` et `unblock`, et blocages effacés avec l’amitié.',
        },
        {
          repo: 'backend',
          path: 'src/social/friends.controller.ts',
          role: 'Routes de blocage et diffusion du changement.',
        },
        {
          repo: 'backend',
          path: 'src/social/group-rights.ts',
          role: '`directRights`, `isBlocked` et messages de refus.',
        },
        {
          repo: 'backend',
          path: 'src/social/conversation-access.service.ts',
          role: 'Lecture du blocage dans les deux sens pour chaque conversation privée.',
        },
        {
          repo: 'backend',
          path: 'src/chat/chat.gateway.ts',
          role: 'Droits rafraîchis sur les connexions ouvertes, réactions refusées.',
        },
        {
          repo: 'backend',
          path: 'src/call/call.gateway.ts',
          role: 'Fin de l’appel en cours au blocage.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/person-menu.tsx',
          role: 'Menu « … » : bloquer avec confirmation, débloquer.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/chat-room.tsx',
          role: 'Conversation verrouillée et bouton « Débloquer ».',
        },
      ],
    },
    related: [
      'amis',
      'conversations-texte',
      'appels-audio-video',
      'talkie-walkie',
    ],
  },

  {
    slug: 'epingler-discussions',
    title: 'Épingler ses discussions préférées',
    category: 'social',
    summary:
      'Garder jusqu’à 3 amis et 3 groupes en haut de l’accueil, dans l’ordre où on les a épinglés.',
    status: 'stable',
    since: '2026-12-03',
    audience: ['user'],
    tags: ['épingler', 'favoris', 'accueil', 'amis', 'groupes'],
    functional: {
      overview: [
        'Une section « Épinglées » en haut de l’accueil rassemble les conversations préférées. On épingle une **conversation**, jamais un message : les messages continuent de disparaître comme d’habitude. C’est un choix personnel, que l’autre personne ou les membres du groupe ignorent.',
      ],
      rules: [
        'Au plus **3 amis** et **3 groupes**, comptés séparément : épingler un groupe ne prend jamais la place d’un ami.',
        'La limite atteinte, l’option « Épingler » reste visible mais grisée, avec sa raison (« 3 amis au maximum : désépinglez-en un d’abord ») ; désépingler est toujours possible.',
        'Les épinglées affichent d’abord les amis puis les groupes, chacun dans l’ordre où il a été épinglé.',
        'Une conversation épinglée quitte sa section habituelle le temps d’être épinglée ; si tout y est épinglé, la section l’indique (« Vos amis sont tous épinglés, en haut »).',
        'On épingle un ami depuis son menu « … », un groupe depuis sa fiche (bascule « Épingler en haut de l’accueil »).',
        'L’épingle disparaît avec le lien : ami retiré ou groupe quitté, elle ne laisse aucune trace.',
        'Le changement apparaît aussitôt sur les autres onglets et appareils de l’utilisateur, sans rien signaler aux autres.',
      ],
      scenarios: [
        {
          title: 'Épingler sa famille',
          steps: [
            'Léa ouvre la fiche du groupe « Famille » et active « Épingler en haut de l’accueil ».',
            'Le groupe monte aussitôt dans « Épinglées » et quitte la liste des groupes.',
            'Elle épingle aussi sa sœur depuis son menu « … » ; sa sœur apparaît avant le groupe.',
          ],
        },
      ],
      edgeCases: [
        'Épingler une conversation déjà épinglée, ou désépingler une conversation qui ne l’est pas, ne change rien : elle garde sa place.',
        'Deux onglets qui épinglent au même instant peuvent dépasser la limite d’une unité : sans gravité, tout s’affiche et désépingler reste possible.',
        'Refus du serveur (limite atteinte depuis un autre appareil) : l’erreur s’affiche et les listes reprennent leur état réel.',
        'Ami ou groupe inconnu : « Ami introuvable » ou « Groupe introuvable ».',
      ],
    },
    technical: {
      overview: [
        'L’épingle est rangée sur le lien lui-même : `Friendship.userAPinnedAt` / `userBPinnedAt` (un côté par membre de la paire, choisi par `friendshipPinField`) et `GroupMember.pinnedAt`. Elle est renvoyée comme `pinnedAt` dans `GET /friends` et `GET /groups`, uniquement pour soi.',
        'Le front l’applique de façon **optimiste** (`useSocial.setPinned`) puis appelle l’API ; en cas d’échec, il recharge les listes.',
      ],
      endpoints: [
        {
          method: 'PUT',
          path: '/pins/friends/:userId',
          description: 'Épingle un ami (204).',
        },
        {
          method: 'DELETE',
          path: '/pins/friends/:userId',
          description: 'Désépingle un ami (204).',
        },
        {
          method: 'PUT',
          path: '/pins/groups/:groupId',
          description: 'Épingle un groupe dont on est membre (204).',
        },
        {
          method: 'DELETE',
          path: '/pins/groups/:groupId',
          description: 'Désépingle un groupe (204).',
        },
      ],
      socketEvents: [
        {
          name: 'social:changed',
          direction: 'server-to-client',
          description:
            'Envoyé au seul utilisateur, sans annonce, pour mettre à jour ses autres écrans.',
        },
      ],
      models: ['Friendship', 'GroupMember'],
      routes: ['/'],
      constants: [
        {
          name: 'MAX_PINNED',
          value: '{ direct: 3, group: 3 }',
          description:
            'Nombre maximal d’amis et de groupes épinglés, identique côté front.',
        },
      ],
      security: [
        'Seul un ami accepté ou un groupe dont on est membre peut être épinglé.',
        'Chacun n’écrit que sa propre colonne d’épingle : celle de l’autre membre de la paire n’est ni lue ni renvoyée.',
        'La limite est vérifiée par le serveur, le front ne fait que la refléter.',
      ],
    },
    implementation: {
      overview: [
        '`PinsService` compte les épingles existantes avant d’en poser une (`assertRoomForFriend`, `assertRoomForGroup`) puis écrit par un `updateMany` conditionnel, qui ne modifie la ligne que si l’état change réellement : la réponse dit s’il faut prévenir les autres écrans.',
        'Côté front, `pinnedConversations` construit la section « Épinglées » à partir des listes déjà chargées, et `PinMenuItem` / `GroupPinRow` présentent l’option.',
      ],
      flow: [
        'L’utilisateur touche « Épingler » : `useSocial.applyPin` place la conversation en haut immédiatement.',
        '`PUT /pins/...` : le serveur vérifie le lien, la place disponible pour ce type, puis enregistre la date.',
        'Si quelque chose a changé, `social:changed` est émis vers l’utilisateur seul ; ses autres onglets rechargent leurs listes.',
        'En cas de refus, l’erreur s’affiche et `reload` remet les listes à l’état du serveur.',
      ],
      decisions: [
        {
          choice: 'Épingle stockée sur l’amitié ou l’adhésion.',
          reason:
            'Elle disparaît d’elle-même avec le lien (suppression en cascade) : aucune table à nettoyer.',
        },
        {
          choice: 'Limites séparées amis / groupes (3 + 3).',
          reason:
            'Le premier commit limitait à 3 conversations au total ; séparer évite qu’un groupe chasse un ami. Au-delà, ce ne sont plus des préférés.',
        },
        {
          choice: 'Tolérer un dépassement d’une unité en cas de course.',
          reason:
            'Un verrou n’en vaut pas la peine : la conséquence est purement visuelle et réversible.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/social/pins.service.ts',
          role: 'Pose et retrait d’épingle, vérification des limites.',
        },
        {
          repo: 'backend',
          path: 'src/social/pins.ts',
          role: 'Limites `MAX_PINNED`, messages et colonne d’épingle de chacun.',
        },
        {
          repo: 'backend',
          path: 'src/social/pins.controller.ts',
          role: 'Routes `/pins/friends/:userId` et `/pins/groups/:groupId`.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/lib/pins.ts',
          role: 'Limites côté client, ordre et décompte des épinglées.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/pinned-section.tsx',
          role: 'Section « Épinglées » de l’accueil.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/pin-menu-item.tsx',
          role: 'Option Épingler / Désépingler, grisée à la limite.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/group-info/group-pin.tsx',
          role: 'Bascule d’épingle dans la fiche d’un groupe.',
        },
      ],
    },
    related: ['amis', 'organisation-groupe', 'compteur-non-lus'],
  },

  {
    slug: 'page-profil',
    title: 'Page de profil',
    category: 'personalization',
    summary:
      'Un seul endroit pour son identité (photo, nom, adresse), sa sécurité, ses préférences et son compte, jusqu’à sa suppression.',
    status: 'stable',
    since: '2026-11-26',
    audience: ['user', 'admin'],
    tags: [
      'profil',
      'nom',
      'pseudo',
      'email',
      'changer d’adresse',
      'supprimer le compte',
      'préférences',
    ],
    functional: {
      overview: [
        'La page `/profil` regroupe en quatre parties ce qui concerne son compte : **Identité** (photo, nom ou pseudo, adresse email), **Sécurité** (mot de passe, clés d’accès, appareils connectés et de confiance), **Préférences** (vocaux, apparence, notifications, heures calmes) et **Compte** (déconnexion, suppression). Le mode simplifié se règle tout en haut.',
        'Le nom est ce que voient les amis ; l’adresse email n’est jamais visible d’eux. Changer d’adresse ou supprimer son compte se confirme avec son **mot de passe**.',
      ],
      rules: [
        'Le nom ou pseudo est obligatoire, nettoyé de ses espaces superflus et limité à **32 caractères**.',
        'Un nouveau nom apparaît aussitôt dans les listes des amis, des demandes et des membres de ses groupes.',
        'Changer d’adresse exige le mot de passe, refuse l’adresse actuelle et une adresse déjà utilisée, puis **déconnecte tous les appareils** ; la nouvelle adresse est vérifiée par code à la reconnexion.',
        'Supprimer son compte exige le mot de passe et efface amis, demandes et place dans les groupes ; toutes les sessions se ferment et l’application revient à l’inscription.',
        'Un compte sans mot de passe doit d’abord en créer un avant de changer d’adresse ou de supprimer son compte.',
        'Les administrateurs y trouvent en plus un lien vers l’administration.',
        'Les routes de changement d’adresse et de suppression sont limitées à 5 tentatives par minute.',
      ],
      scenarios: [
        {
          title: 'Changer d’adresse email',
          steps: [
            'Dans « Identité », l’utilisateur touche son adresse, saisit la nouvelle et touche « Changer ».',
            'Une confirmation explique qu’il sera déconnecté partout ; il saisit son mot de passe et confirme.',
            'Toutes ses sessions se ferment ; il arrive sur la connexion, nouvelle adresse pré-remplie, et la confirme avec le code reçu.',
          ],
        },
        {
          title: 'Supprimer son compte',
          steps: [
            'Dans « Compte », il touche « Supprimer mon compte ».',
            'La feuille rappelle ce qui sera effacé ; il saisit son mot de passe.',
            'Le compte est supprimé, ses autres appareils sont déconnectés et ses amis voient sa ligne disparaître.',
          ],
        },
      ],
      edgeCases: [
        'Mot de passe faux : « Mot de passe incorrect », rien n’est modifié.',
        'Adresse déjà prise : « Un compte existe déjà avec cette adresse » (dit explicitement, contrairement à la route standard de Better Auth).',
        'Changement fait depuis un autre appareil : la page ouverte ailleurs reçoit `session:ended` et renvoie vers la connexion.',
        'Groupe resté sans aucun membre après une suppression de compte : il disparaît.',
        'Le client tente de modifier `image` par la mise à jour du profil : refus `IMAGE_NOT_EDITABLE`, la photo passe uniquement par l’envoi de fichier.',
      ],
    },
    technical: {
      overview: [
        'Le nom passe par la route Better Auth `update-user`, filtrée par `databaseHooks.user.update` (normalisation du nom, refus de `image`). L’adresse et la suppression passent par le plugin maison `emailOnly`, qui ajoute la confirmation par mot de passe. Les événements `accountEvents` (`updated$`, `signedOutEverywhere$`, `deleted$`) répercutent ces changements sur le temps réel.',
        'Côté front, la page est réservée aux connectés (`SessionGate`) ; `endSessionsThenGo` exécute les actions qui ferment toutes les sessions puis recharge entièrement la page sur sa destination.',
      ],
      endpoints: [
        {
          method: 'POST',
          path: '/api/auth/update-user',
          description:
            'Better Auth : modifie le nom (et les préférences) de l’utilisateur connecté.',
        },
        {
          method: 'POST',
          path: '/api/auth/change-email/email-only',
          description:
            'Nouvelle adresse confirmée par le mot de passe ; ferme toutes les sessions.',
        },
        {
          method: 'POST',
          path: '/api/auth/delete-account/email-only',
          description: 'Supprime le compte, confirmé par le mot de passe.',
        },
      ],
      socketEvents: [
        {
          name: 'session:ended',
          direction: 'server-to-client',
          description:
            'Toutes les sessions ont été fermées (adresse changée, compte supprimé) : la connexion va se fermer.',
        },
        {
          name: 'social:changed',
          direction: 'server-to-client',
          description:
            'Envoyé aux amis, demandes et co-membres après un changement de nom ou une suppression de compte.',
        },
      ],
      models: ['User', 'Session', 'Friendship', 'GroupMember'],
      routes: ['/profil'],
      constants: [
        {
          name: 'MAX_NAME_LENGTH',
          value: '32',
          description: 'Longueur maximale d’un nom ou pseudo.',
        },
        {
          name: 'AUTH_RATE_LIMIT_PER_MINUTE',
          value: '5',
          description:
            'Tentatives par minute sur le changement d’adresse et la suppression de compte.',
        },
      ],
      security: [
        'Changement d’adresse et suppression exigent le mot de passe actuel (`assertConfirmed`) : une session laissée ouverte ne suffit pas.',
        'Les deux routes sont protégées contre la falsification de requête (`formCsrfMiddleware`) et freinées (5 par minute).',
        'Sessions relues en base à chaque requête (cache de session désactivé) : une session fermée l’est aussitôt partout.',
        'Le champ `image` ne peut jamais être écrit par le client via Better Auth.',
      ],
    },
    implementation: {
      overview: [
        'Le profil n’a presque pas d’API propre : il s’appuie sur Better Auth, complété par des hooks de base de données et le plugin `emailOnly`. La suppression lit d’abord qui connaissait le compte (`findAccountLinks`), car la suppression en cascade efface ces liens, puis prévient ces personnes.',
      ],
      flow: [
        'Nom : `NameField` appelle `authClient.updateUser` ; le hook `update.before` normalise le nom, `update.after` émet `accountEvents.updated$` (sauf mise à jour de préférences seules).',
        '`AccountEventsListener.onUpdated` prévient amis, demandes et co-membres (`social:changed`) ; `ChatGateway.refreshUser` met à jour l’identité sur les connexions ouvertes.',
        'Adresse : `POST /change-email/email-only` vérifie l’adresse et le mot de passe, enregistre l’adresse non vérifiée puis ferme toutes les sessions (`signOutEverywhere`).',
        'Suppression : `userDeleteHooks.before` mémorise amis et groupes ; `after` émet `signedOutEverywhere$` et `deleted$` ; le listener ferme les conversations et retire les groupes vides.',
        'Le front recharge entièrement la page sur la connexion (adresse) ou l’inscription (suppression), après avoir effacé les brouillons vocaux de l’appareil.',
      ],
      decisions: [
        {
          choice:
            'Routes maison pour l’adresse et la suppression plutôt que celles de Better Auth.',
          reason:
            '`/change-email` répond « succès » quand l’adresse est prise (pour ne pas révéler les comptes) et `/delete-user` exige une session de moins d’un jour ; ici le mot de passe protège déjà et l’erreur doit être dite.',
        },
        {
          choice: 'Déconnecter partout après un changement d’adresse.',
          reason:
            'La nouvelle adresse n’est pas vérifiée : aucune session ne doit survivre avant sa vérification par code.',
        },
        {
          choice: 'Recharger entièrement la page après ces actions.',
          reason:
            'Rien de l’ancienne session ne subsiste en mémoire, et l’annonce `session:ended` reçue entre-temps est ignorée pour ne pas rediriger en concurrence.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/auth/email-only.plugin.ts',
          role: 'Routes de changement d’adresse et de suppression du compte, confirmées par mot de passe.',
        },
        {
          repo: 'backend',
          path: 'src/auth/auth.ts',
          role: 'Hooks de mise à jour (nom, refus de `image`) et de suppression.',
        },
        {
          repo: 'backend',
          path: 'src/auth/user-delete-hooks.ts',
          role: 'Liens lus avant la suppression, événements émis après.',
        },
        {
          repo: 'backend',
          path: 'src/social/account-events.listener.ts',
          role: 'Répercussion d’un changement de nom ou d’une suppression sur les autres utilisateurs.',
        },
        {
          repo: 'frontend',
          path: 'src/features/profile/components/profile-screen.tsx',
          role: 'Mise en page du profil en sections.',
        },
        {
          repo: 'frontend',
          path: 'src/features/profile/components/name-field.tsx',
          role: 'Modification du nom ou pseudo.',
        },
        {
          repo: 'frontend',
          path: 'src/features/profile/components/email-field.tsx',
          role: 'Changement d’adresse avec confirmation par mot de passe.',
        },
        {
          repo: 'frontend',
          path: 'src/features/profile/components/delete-account-dialog.tsx',
          role: 'Suppression du compte avec confirmation par mot de passe.',
        },
        {
          repo: 'frontend',
          path: 'src/features/auth/lib/session-signal.ts',
          role: '`endSessionsThenGo` : action qui ferme les sessions puis rechargement.',
        },
      ],
    },
    related: [
      'photo-de-profil',
      'theme-clair-sombre',
      'mode-simplifie',
      'appareils-connectes',
      'connexion-passkey',
      'deconnexion-propre',
      'inscription-verification-email',
    ],
  },

  {
    slug: 'photo-de-profil',
    title: 'Photo de profil',
    category: 'personalization',
    summary:
      'Ajouter, changer ou retirer sa photo : recadrée et allégée sur l’appareil, elle apparaît aussitôt partout où l’on figure.',
    status: 'stable',
    since: '2026-12-03',
    audience: ['user'],
    tags: ['photo', 'avatar', 'profil', 'image', 'initiales'],
    functional: {
      overview: [
        'En tête du profil, toucher l’avatar (ou « Ajouter une photo ») ouvre le choix d’une image, galerie ou appareil photo sur mobile. La photo est recadrée en carré et réduite sur l’appareil, puis visible de ses amis et des membres de ses groupes ; sans photo, les **initiales** du nom la remplacent.',
      ],
      rules: [
        'Seules les images **JPEG, PNG ou WebP** sont acceptées, reconnues à leur contenu ; jamais de SVG.',
        'Avant l’envoi, la photo est recadrée au centre en carré, réduite à 512 px de côté au plus et convertie en JPEG, ce qui retire ses métadonnées (position GPS, appareil…).',
        'Le serveur refuse un fichier de plus de **2 Mo**.',
        'Une nouvelle photo remplace l’ancienne, qui est supprimée du disque ; « Retirer » revient aux initiales.',
        'Le changement apparaît aussitôt chez les amis, les demandes en cours et les membres des groupes, ainsi que sur les connexions ouvertes (messages, appels).',
        'Un compte naît sans photo, et une photo ne peut pas être une adresse d’un autre site.',
        'La photo est supprimée du disque avec le compte.',
      ],
      scenarios: [
        {
          title: 'Ajouter sa photo',
          steps: [
            'L’utilisateur touche son avatar dans le profil et choisit une photo de sa galerie.',
            'L’aperçu s’affiche tout de suite, avec un indicateur pendant l’envoi.',
            'Une fois enregistrée, la photo reste affichée sans retour fugace aux initiales ; ses amis la voient dans leurs listes.',
          ],
        },
      ],
      edgeCases: [
        'Fichier qui n’est pas une image lisible : « Cette image ne peut pas être lue. Essayez une photo JPEG ou PNG. », rien n’est envoyé.',
        'Format refusé par le serveur : « Choisissez une image JPEG, PNG ou WebP ».',
        'Échec d’enregistrement en base après l’écriture du fichier : le nouveau fichier est supprimé, l’ancienne photo reste.',
        'Choisir à nouveau la même image relance l’envoi.',
      ],
    },
    technical: {
      overview: [
        '`ProfilePhotosService` étend `PhotoStore`, partagé avec les photos de groupe : fichiers sur disque nommés par un UUID aléatoire, servis publiquement sous `/profile-photos/<uuid>.<ext>`. Le champ `User.image` contient cette adresse relative, ce qui l’emmène partout où l’utilisateur apparaît sans requête supplémentaire.',
        'Le front prépare l’image (`prepareSquarePhoto`), l’envoie en multipart, précharge la nouvelle image puis relit la session, ce qui met à jour d’un coup tous les avatars de l’appareil.',
      ],
      endpoints: [
        {
          method: 'PUT',
          path: '/profile/photo',
          description:
            'Nouvelle photo (champ multipart `photo`, 2 Mo au plus) ; renvoie `{ image }`.',
        },
        {
          method: 'DELETE',
          path: '/profile/photo',
          description: 'Retire la photo ; renvoie `{ image: null }`.',
        },
        {
          method: 'GET',
          path: '/profile-photos/:photo',
          description:
            'Sert une photo, sans session, avec un cache d’un an (`immutable`).',
        },
      ],
      socketEvents: [
        {
          name: 'social:changed',
          direction: 'server-to-client',
          description:
            'Envoyé aux amis, demandes et co-membres pour qu’ils rechargent leurs listes.',
        },
      ],
      models: ['User'],
      routes: ['/profil'],
      constants: [
        {
          name: 'PROFILE_PHOTO_MAX_SIZE',
          value: '2 * 1024 * 1024 (2 Mo)',
          description: 'Taille maximale d’une photo reçue.',
        },
        {
          name: 'PROFILE_PHOTO_PATH',
          value: '/profile-photos/',
          description:
            'Préfixe de l’adresse publique stockée dans `User.image`.',
        },
        {
          name: 'PROFILE_PHOTO_SIZE',
          value: '512',
          description: 'Front : côté maximal (px) de la photo envoyée.',
        },
        {
          name: 'PROFILE_PHOTO_DIR',
          value: 'storage/profile-photos (par défaut)',
          description:
            'Variable d’environnement : dossier de stockage des photos.',
        },
      ],
      security: [
        'Le format est reconnu à la signature des octets, jamais au type annoncé ; le SVG, qui peut contenir du script, est exclu.',
        'Le nom de fichier demandé doit être exactement un UUID suivi d’une extension connue : aucun chemin arbitraire ne peut être lu.',
        'Réponse servie avec `X-Content-Type-Options: nosniff` et en ligne.',
        'L’adresse publique, aléatoire et changée à chaque photo, sert de clé d’accès ; elle n’est communiquée qu’à ceux qui voient l’utilisateur.',
        'Better Auth refuse que le client écrive `image` lui-même : une image hébergée ailleurs révélerait l’IP de ses amis à ce site.',
        'Le front n’affiche que des adresses relatives servies par l’API (`profilePhotoSrc`).',
      ],
    },
    implementation: {
      overview: [
        '`PhotoStore` a été extrait des photos de groupe lors de ce commit pour être partagé. L’upload est gardé en mémoire (`memoryStorage`) le temps de vérifier son format, puis écrit sous un nouveau nom : l’adresse change à chaque photo, ce qui permet un cache navigateur illimité.',
      ],
      flow: [
        '`ProfilePhotoField` affiche un aperçu local (`URL.createObjectURL`) et appelle `uploadProfilePhoto`.',
        'Le front recadre et réduit l’image (`prepareSquarePhoto`), l’envoie à `PUT /profile/photo`.',
        '`ProfilePhotosService.setPhoto` enregistre le fichier (format vérifié), met à jour `User.image`, supprime l’ancien fichier, puis émet `accountEvents.updated$`.',
        'Amis et co-membres reçoivent `social:changed` ; les connexions ouvertes de l’utilisateur prennent sa nouvelle identité (`ChatGateway.refreshUser`).',
        'Le front précharge la nouvelle image puis relit la session ; l’aperçu reste affiché jusqu’à ce que la session porte la nouvelle adresse.',
      ],
      decisions: [
        {
          choice: 'Réduction et recadrage sur l’appareil.',
          reason:
            'Une photo de plusieurs Mo devient un fichier léger, plus rapide à envoyer, et perd ses métadonnées personnelles avant de quitter le téléphone.',
        },
        {
          choice: 'Un nom aléatoire nouveau à chaque photo.',
          reason:
            'L’adresse sert de clé d’accès et peut être mise en cache indéfiniment, sans risque d’afficher une ancienne photo.',
        },
        {
          choice: 'Photo uniquement par envoi de fichier, jamais par URL.',
          reason:
            'Une image distante permettrait à un tiers de collecter l’IP de tous ceux qui l’affichent.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/profile/profile-photos.service.ts',
          role: 'Remplacement, retrait et suppression avec le compte.',
        },
        {
          repo: 'backend',
          path: 'src/profile/profile.controller.ts',
          role: 'Routes `PUT` et `DELETE /profile/photo`.',
        },
        {
          repo: 'backend',
          path: 'src/profile/profile-photos.controller.ts',
          role: 'Diffusion publique et mise en cache des photos.',
        },
        {
          repo: 'backend',
          path: 'src/common/photo-store.ts',
          role: 'Stockage disque partagé : formats acceptés, noms aléatoires, lecture sûre.',
        },
        {
          repo: 'frontend',
          path: 'src/features/profile/components/profile-photo-field.tsx',
          role: 'Choix, aperçu, envoi et retrait de la photo.',
        },
        {
          repo: 'frontend',
          path: 'src/features/profile/lib/profile-photo.ts',
          role: 'Envoi, préchargement et relecture de la session.',
        },
        {
          repo: 'frontend',
          path: 'src/lib/square-photo.ts',
          role: 'Recadrage carré, réduction et conversion en JPEG.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/user-avatar.tsx',
          role: 'Avatar : photo ou initiales.',
        },
      ],
    },
    related: ['page-profil', 'amis', 'organisation-groupe'],
  },

  {
    slug: 'theme-clair-sombre',
    title: 'Thème clair ou sombre',
    category: 'personalization',
    summary:
      'Choisir l’apparence claire, sombre ou celle de l’appareil, appliquée dès le premier affichage et mémorisée sur l’appareil.',
    status: 'stable',
    since: '2026-11-28',
    audience: ['user', 'visitor'],
    tags: ['thème', 'sombre', 'clair', 'dark mode', 'apparence', 'automatique'],
    functional: {
      overview: [
        'Dans « Apparence » du profil, trois aperçus : **Automatique** (suit l’appareil), **Clair** et **Sombre**. Le nouveau thème se dévoile en cercle depuis l’option touchée. Le choix est mémorisé sur l’appareil et s’applique à toutes les pages, y compris la connexion.',
      ],
      rules: [
        'Par défaut, l’application suit l’apparence de l’appareil (« Automatique ») et bascule d’elle-même quand l’appareil change.',
        'Le choix est mémorisé **sur cet appareil** seulement, pas sur le compte.',
        'Le thème est appliqué avant le premier affichage : aucun flash de la mauvaise couleur au chargement.',
        'La barre du navigateur et la barre d’état de l’application installée prennent la couleur du fond (`#ffffff` ou `#0a0a0a`).',
        'Un choix fait dans un autre onglet est suivi aussitôt.',
        'Sous « réduire les animations », ou sans point de départ, la transition est un simple fondu ; sans prise en charge des View Transitions, la bascule est immédiate.',
        'Le QR code d’invitation reste foncé sur fond clair, même en thème sombre.',
      ],
      scenarios: [
        {
          title: 'Passer en sombre',
          steps: [
            'Dans le profil, l’utilisateur touche l’aperçu « Sombre ».',
            'Le thème sombre se dévoile en cercle depuis cet aperçu ; la mention indique « Mémorisé sur cet appareil. ».',
            'À la prochaine visite, la page s’ouvre directement en sombre.',
          ],
        },
      ],
      edgeCases: [
        'Navigation privée stricte (stockage indisponible) : le choix vaut pour la visite en cours seulement.',
        'Valeur stockée inconnue ou corrompue : retour à « Automatique ».',
        'Deux changements rapides : la transition en cours est interrompue au profit de la nouvelle.',
      ],
    },
    technical: {
      overview: [
        'Fonctionnalité entièrement côté front, sans API. La préférence est stockée en `localStorage` (clé `theme`) ; un script en ligne inséré dans le HTML (`THEME_SCRIPT`, via `useServerInsertedHTML`) pose `data-theme` sur `<html>` avant la première peinture. Les variables de `globals.css` et la variante Tailwind `dark:` dépendent de cet attribut.',
        '`themeStore` est un store externe lu par `useSyncExternalStore` (`useTheme`) ; `ThemeController`, monté dans le layout racine, suit l’apparence de l’appareil (`matchMedia`) et les autres onglets (événement `storage`).',
      ],
      endpoints: [],
      socketEvents: [],
      models: [],
      routes: ['/profil'],
      constants: [
        {
          name: 'THEME_STORAGE_KEY',
          value: 'theme',
          description: 'Clé `localStorage` de la préférence.',
        },
        {
          name: 'THEME_PREFERENCES',
          value: '["system", "light", "dark"]',
          description: 'Valeurs acceptées ; `system` par défaut.',
        },
        {
          name: 'THEME_ATTRIBUTE',
          value: 'data-theme',
          description: 'Attribut posé sur `<html>`.',
        },
        {
          name: 'THEME_COLORS',
          value: '{ light: "#ffffff", dark: "#0a0a0a" }',
          description: 'Couleur de la barre du navigateur selon le thème.',
        },
        {
          name: 'REVEAL_DURATION_MS',
          value: '560',
          description: 'Durée du dévoilement en cercle.',
        },
      ],
      security: [
        'Le script en ligne n’est construit qu’à partir de constantes : aucune donnée extérieure n’y est injectée.',
        'La valeur lue du stockage est validée (`isThemePreference`) avant usage.',
      ],
    },
    implementation: {
      overview: [
        'Le serveur rend le même HTML pour tous (instantané serveur « system / light ») ; le script en ligne corrige avant la peinture, puis `ThemeController` réapplique sans transition au montage (`restore`). Les changements utilisent l’API View Transitions : un masque circulaire animé sur `::view-transition-new(root)`, pendant que l’attribut `data-theme-switching` coupe les transitions CSS des éléments.',
      ],
      flow: [
        'Chargement : `THEME_SCRIPT` lit la préférence, résout « system » avec `prefers-color-scheme`, pose `data-theme` et la balise `theme-color`.',
        'Choix dans `ThemeSettings` : `themeStore.setPreference` mémorise, lance `transitionTheme` depuis le centre de l’aperçu touché, puis publie le nouvel état.',
        'Changement de l’appareil ou d’un autre onglet : `themeStore.sync` relit et bascule en fondu.',
      ],
      decisions: [
        {
          choice: '`localStorage` plutôt qu’un cookie lu par le serveur.',
          reason:
            'Un cookie rendrait toutes les pages dynamiques ; un script avant peinture donne le même résultat sans flash.',
        },
        {
          choice: 'Couper les transitions CSS pendant la bascule.',
          reason:
            'Sinon chaque élément change de couleur à son propre rythme ; tout doit basculer d’un seul geste.',
        },
        {
          choice: 'Préférence par appareil, pas par compte.',
          reason:
            'Elle s’applique dès les pages de connexion, avant toute session, et peut différer entre téléphone et ordinateur.',
        },
      ],
      files: [
        {
          repo: 'frontend',
          path: 'src/features/theme/lib/theme.ts',
          role: 'Préférences, constantes et résolution du thème.',
        },
        {
          repo: 'frontend',
          path: 'src/features/theme/lib/theme-script.ts',
          role: 'Script appliqué avant la première peinture.',
        },
        {
          repo: 'frontend',
          path: 'src/features/theme/lib/theme-store.ts',
          role: 'Store partagé : choix, synchronisation, restauration.',
        },
        {
          repo: 'frontend',
          path: 'src/features/theme/lib/theme-transition.ts',
          role: 'Dévoilement en cercle, fondu ou bascule immédiate.',
        },
        {
          repo: 'frontend',
          path: 'src/features/theme/components/theme-controller.tsx',
          role: 'Insertion du script et suivi de l’appareil et des autres onglets.',
        },
        {
          repo: 'frontend',
          path: 'src/features/theme/components/theme-settings.tsx',
          role: 'Réglage « Apparence » du profil.',
        },
        {
          repo: 'frontend',
          path: 'src/app/globals.css',
          role: 'Variables de couleur par thème et variante `dark:`.',
        },
      ],
    },
    related: ['page-profil', 'mode-simplifie'],
  },

  {
    slug: 'mode-simplifie',
    title: 'Mode simplifié',
    category: 'personalization',
    summary:
      'Une application plus lisible et plus directe pour qui est peu à l’aise avec l’écrit ou les écrans : grand bouton pour parler, textes plus gros, l’essentiel seulement.',
    status: 'stable',
    since: '2026-12-02',
    audience: ['user', 'visitor'],
    tags: [
      'mode simplifié',
      'accessibilité',
      'seniors',
      'gros textes',
      'grand bouton',
      'vocal',
    ],
    functional: {
      overview: [
        'Pensé pour les parents ou grands-parents, le **mode simplifié** agrandit les textes, renforce le contraste, grossit l’orbe d’enregistrement et retire les options accessoires. Il s’active d’une bascule en tête du profil et se mémorise **sur l’appareil** : un proche peut l’activer pour la personne qui s’en sert, et il s’applique dès les pages de connexion.',
      ],
      rules: [
        'Tout ce qui est mesuré en `rem` (textes, espacements, cibles tactiles) grandit d’un huitième, et les textes secondaires gagnent en contraste, en clair comme en sombre.',
        'L’orbe du micro passe de 68 à 108 px ; on **touche pour parler** puis on touche pour envoyer, avec des consignes en toutes lettres et le temps écoulé affiché sur l’orbe.',
        'Sont retirés : pièces jointes et photo, options d’envoi (vue unique, important, écouter ensemble), réécoute et reprise en mains libres, complément de vocal, podcast, appel éclair, table ronde.',
        'Dans un groupe, le direct s’appelle « Appeler le groupe », avec un bouton libellé « Appeler ».',
        'Le bouton « Ne pas déranger » n’apparaît que si un mode calme est actif.',
        'Le menu « … » des lignes d’amis est masqué : retirer ou bloquer se fait depuis la conversation, pas d’un geste égaré.',
        'Une option déjà armée (vue unique, important, écouter ensemble) est désarmée au passage en mode simplifié.',
        'La bascule s’applique aussitôt, en fondu, et suit un changement fait dans un autre onglet.',
      ],
      scenarios: [
        {
          title: 'Préparer le téléphone d’un grand-parent',
          steps: [
            'Sur le téléphone de sa grand-mère, Léa ouvre le profil et active « Mode simplifié ».',
            'Les textes grossissent et la page se réorganise en fondu.',
            'Dans une conversation, sa grand-mère voit un grand bouton « Touchez pour parler », touche pour enregistrer, puis touche à nouveau pour envoyer.',
          ],
        },
      ],
      edgeCases: [
        'Stockage indisponible (navigation privée stricte) : le mode vaut pour la visite en cours seulement.',
        'Le réglage « toujours réécouter avant l’envoi » reste respecté : l’orbe indique alors « Touchez pour vous réécouter ».',
        'Sous « réduire les animations » ou sans View Transitions, la bascule est immédiate.',
      ],
    },
    technical: {
      overview: [
        'Fonctionnalité côté front, sans API, construite comme le thème : préférence en `localStorage` (clé `simple-mode`, valeur `on`), script avant peinture (`SIMPLE_MODE_SCRIPT`) qui pose `data-simple` sur `<html>`, store externe (`simpleModeStore`) et contrôleur dans le layout racine.',
        'Deux moyens d’adaptation : la variante Tailwind `simple:` (`simple:text-lg`, `simple:hidden`) pour l’apparence, appliquée dès la première peinture ; le hook `useSimpleMode()` pour le comportement et la structure (options retirées, taille de l’orbe, consignes).',
      ],
      endpoints: [],
      socketEvents: [],
      models: [],
      routes: ['/profil', '/amis/[userId]', '/groupes/[groupId]'],
      constants: [
        {
          name: 'SIMPLE_MODE_STORAGE_KEY',
          value: 'simple-mode',
          description: 'Clé `localStorage` du réglage.',
        },
        {
          name: 'SIMPLE_MODE_ON',
          value: 'on',
          description: 'Valeur stockée quand le mode est actif.',
        },
        {
          name: 'SIMPLE_MODE_ATTRIBUTE',
          value: 'data-simple',
          description: 'Attribut posé sur `<html>`.',
        },
        {
          name: 'SIMPLE_MIC_SIZE',
          value: '108',
          description:
            'Diamètre de l’orbe en mode simplifié (68 sinon, `MIC_SIZE`).',
        },
      ],
      security: [
        'Le script en ligne n’est construit qu’à partir de constantes ; seule la valeur exacte `on` active le mode.',
      ],
    },
    implementation: {
      overview: [
        'Le mode ne change que l’interface : les règles du serveur restent les mêmes. `globals.css` déclare la variante `@custom-variant simple` et porte `font-size: 112.5%` et le contraste de `--muted-foreground` sous `:root[data-simple]`. Les composants concernés (`chat-composer.tsx`, `voice-dock.tsx`, `live-button.tsx`, `conversation-actions.tsx`, `quiet-mode-button.tsx`…) lisent `useSimpleMode()`.',
      ],
      flow: [
        'Chargement : `SIMPLE_MODE_SCRIPT` pose `data-simple` si le stockage vaut `on`, avant la peinture.',
        '`SimpleModeController` réapplique au montage (`restore`) et écoute l’événement `storage` des autres onglets.',
        'Bascule dans `SimpleModeSettings` : `simpleModeStore.setEnabled` mémorise, bascule en fondu (`transitionSimpleMode`) et publie l’état.',
        'Les composants abonnés se réorganisent : options retirées, orbe agrandi, consignes « Touchez pour parler ».',
      ],
      decisions: [
        {
          choice: 'Mémorisé sur l’appareil, pas sur le compte.',
          reason:
            'C’est l’appareil de la personne qui s’adapte : un proche peut l’activer pour elle, et il s’applique avant même la connexion.',
        },
        {
          choice: 'Agrandir via la taille de police racine.',
          reason:
            'Un seul réglage fait grandir textes, espacements et cibles tactiles ensemble, comme un zoom de lecture.',
        },
        {
          choice: 'Toucher pour parler plutôt que maintenir.',
          reason:
            'Maintenir un bouton pendant qu’on parle est difficile pour des mains peu assurées ; deux touchers suffisent.',
        },
      ],
      files: [
        {
          repo: 'frontend',
          path: 'src/features/simple-mode/lib/simple-mode.ts',
          role: 'Constantes et principe du mode.',
        },
        {
          repo: 'frontend',
          path: 'src/features/simple-mode/lib/simple-mode-store.ts',
          role: 'Store partagé : activation, synchronisation, restauration.',
        },
        {
          repo: 'frontend',
          path: 'src/features/simple-mode/lib/simple-mode-script.ts',
          role: 'Script appliqué avant la première peinture.',
        },
        {
          repo: 'frontend',
          path: 'src/features/simple-mode/components/simple-mode-settings.tsx',
          role: 'Bascule « Mode simplifié » en tête du profil.',
        },
        {
          repo: 'frontend',
          path: 'src/features/simple-mode/hooks/use-simple-mode.ts',
          role: 'Hook lu par les composants qui s’adaptent.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/voice-dock.tsx',
          role: 'Orbe agrandi, toucher pour parler, consignes en toutes lettres.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/chat-composer.tsx',
          role: 'Options d’envoi et pièces jointes retirées.',
        },
        {
          repo: 'frontend',
          path: 'src/app/globals.css',
          role: 'Variante `simple:`, texte agrandi et contraste renforcé.',
        },
      ],
    },
    related: [
      'page-profil',
      'theme-clair-sombre',
      'enregistrement-vocal',
      'ne-pas-deranger',
    ],
  },
];
