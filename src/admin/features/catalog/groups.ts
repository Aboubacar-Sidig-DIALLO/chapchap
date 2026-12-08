import type { FeatureDoc } from '../feature-catalog.types';

/** Annuaire des fonctionnalités : les groupes (organisation, rôles, modération, cycle de vie). */
export const groupsFeatures: FeatureDoc[] = [
  {
    slug: 'organisation-groupe',
    title: 'Organisation d’un groupe',
    category: 'groups',
    summary:
      'Créer un groupe, lui donner un nom, une photo et des membres, avec un propriétaire, des administrateurs et des membres, et pouvoir le quitter.',
    status: 'stable',
    since: '2026-11-25',
    audience: ['user', 'group-owner', 'group-admin'],
    tags: [
      'groupe',
      'création',
      'nom',
      'photo',
      'membres',
      'rôles',
      'propriétaire',
      'administrateur',
      'quitter',
      'successeur',
    ],
    functional: {
      overview: [
        'Un utilisateur crée un groupe en lui donnant un **nom** : il en devient le **propriétaire** et le seul membre. Il peut inviter tout de suite des **personnes**, amies ou non, qui n’entrent qu’en acceptant ; il peut aussi le créer **seul**. Le groupe peut recevoir une photo, une présentation écrite ou vocale et, au choix, une date de fin (groupe éphémère).',
        'Chaque groupe a trois rôles : le **propriétaire** (toujours membre, il modifie tout), les **administrateurs** (ils invitent des membres, répondent aux demandes et suppriment des messages) et les **membres**. La fiche du groupe, ouverte depuis l’accueil ou l’en-tête de la conversation, montre à chacun ce qu’il peut faire et masque le reste.',
        'Chacun peut quitter le groupe. Le propriétaire qui part désigne d’abord son successeur ; le dernier membre à partir supprime le groupe.',
      ],
      rules: [
        'Le nom est obligatoire, ses espaces superflus sont retirés, et il tient en 40 caractères au plus (`GROUP_NAME_MAX_LENGTH`).',
        'À la création, on peut inviter 0 à 49 personnes (**amies ou non**) : un groupe compte au plus 50 membres, créateur compris (`GROUP_MAX_MEMBERS`). Sans invitation, le créateur reste seul membre.',
        'Seul le propriétaire renomme le groupe, change ou retire sa photo, règle les rôles et les autorisations et retire un membre ; les administrateurs n’ont que le droit d’inviter, de répondre aux demandes et de supprimer des messages.',
        'La photo est recadrée en carré de 512 px et convertie en JPEG par le navigateur ; le serveur n’accepte que JPEG, PNG ou WebP (reconnus à leur signature) de 2 Mo au plus.',
        'Le propriétaire ne peut pas se retirer lui-même du groupe : pour partir, il le quitte.',
        'Le propriétaire qui quitte un groupe où il reste quelqu’un doit choisir son successeur parmi les membres restants (administrateurs proposés en premier) ; le successeur devient propriétaire, sans restriction.',
        'Le dernier membre qui quitte le groupe le supprime, avec sa photo et ses vocaux.',
        'Si le propriétaire supprime son compte, son plus ancien administrateur lui succède, à défaut le membre le plus ancien.',
        'Tout changement (nom, photo, membres, rôles) apparaît aussitôt chez les membres, y compris dans une conversation ouverte.',
      ],
      scenarios: [
        {
          title: 'Créer un groupe',
          steps: [
            'Sur l’accueil, l’utilisateur ouvre « Nouveau groupe ».',
            'Il saisit un nom, ajoute s’il le veut une présentation et une durée, puis invite des personnes (amies ou non) — ou valide sans invitation.',
            'Il valide : le groupe apparaît dans sa liste ; les personnes choisies reçoivent une invitation (notification et annonce sur l’accueil).',
          ],
        },
        {
          title: 'Le propriétaire quitte son groupe',
          steps: [
            'Dans la fiche du groupe, il touche « Quitter le groupe ».',
            'Un écran lui demande de choisir le nouveau propriétaire parmi les membres.',
            'Il confirme : il quitte le groupe, la conversation se ferme pour lui, le successeur devient propriétaire.',
          ],
        },
      ],
      edgeCases: [
        'Un membre retiré ou parti voit la conversation du groupe se fermer aussitôt (`conversation:closed`) ; sa fiche affiche « Groupe introuvable ».',
        'Un propriétaire seul dans son groupe qui le quitte est prévenu que le groupe sera supprimé (« Quitter et supprimer »).',
        'Un écran de la fiche devenu interdit en cours de route (rôle retiré, membre parti) laisse place à la fiche principale.',
        'Si l’enregistrement en base échoue après l’écriture d’une nouvelle photo, celle-ci est effacée du disque ; l’ancienne n’est supprimée qu’une fois la nouvelle enregistrée.',
        'Nommer un membre administrateur lève ses restrictions personnelles : un administrateur n’est jamais restreint.',
      ],
    },
    technical: {
      overview: [
        'L’API REST `groups` (`GroupsController`) délègue à `GroupsService`, qui vérifie le rôle en base à chaque action (`requireRole`, niveau `owner` ou `manager`). Après chaque changement, le contrôleur prévient les membres par `social:changed` (avec ou sans annonce) et publie `groupUpdated` : les conversations ouvertes (`ChatGateway`) et l’appel en cours (`CallGateway`) relisent le groupe.',
        'Le rôle n’est pas stocké pour le propriétaire : il est désigné par `Group.ownerId` ; `GroupMember.role` vaut `MEMBER` ou `ADMIN` (`roleOf`). Les photos sont stockées sur disque par `GroupPhotosService` (dossier `GROUP_PHOTO_DIR`) et servies sous `/group-photos/:photo`.',
      ],
      endpoints: [
        {
          method: 'GET',
          path: '/groups',
          description: 'Mes groupes, du plus récent au plus ancien.',
        },
        {
          method: 'GET',
          path: '/groups/:groupId',
          description:
            'Un de mes groupes, tel que je le vois (404 si je n’en suis pas membre).',
        },
        {
          method: 'POST',
          path: '/groups',
          description:
            'Crée le groupe (`name`, `memberIds`, `expiresAt`, `description`, `voiceAttachmentId`) et invite les personnes choisies (amies ou non) ; `memberIds` peut être vide.',
        },
        {
          method: 'PATCH',
          path: '/groups/:groupId',
          description: 'Renomme le groupe (propriétaire).',
        },
        {
          method: 'PUT',
          path: '/groups/:groupId/photo',
          description:
            'Nouvelle photo, champ multipart `photo` (propriétaire).',
        },
        {
          method: 'DELETE',
          path: '/groups/:groupId/photo',
          description: 'Retire la photo (propriétaire).',
        },
        {
          method: 'DELETE',
          path: '/groups/:groupId/members/:userId',
          description: 'Retire un membre (propriétaire).',
        },
        {
          method: 'POST',
          path: '/groups/:groupId/leave',
          description:
            'Quitte le groupe ; `successorId` obligatoire pour le propriétaire tant qu’il reste des membres.',
        },
        {
          method: 'GET',
          path: '/group-photos/:photo',
          description:
            'Photo d’un groupe, publique par son nom aléatoire et mise en cache indéfiniment.',
        },
      ],
      socketEvents: [
        {
          name: 'social:changed',
          direction: 'server-to-client',
          description:
            'Les groupes de l’utilisateur ont changé : la liste et la fiche se rechargent ; porte éventuellement une annonce (`group-invitation`…).',
        },
        {
          name: 'conversation:updated',
          direction: 'server-to-client',
          description:
            'La conversation ouverte reprend le nom, la photo, les membres et les droits du groupe.',
        },
        {
          name: 'conversation:closed',
          direction: 'server-to-client',
          description:
            'Le membre a quitté ou a été retiré : sa conversation se ferme.',
        },
      ],
      models: ['Group', 'GroupMember', 'GroupInvitation', 'User'],
      routes: ['/', '/groupes/[groupId]'],
      constants: [
        {
          name: 'GROUP_NAME_MAX_LENGTH',
          value: '40',
          description:
            'Longueur maximale du nom d’un groupe (serveur et client).',
        },
        {
          name: 'GROUP_MAX_MEMBERS',
          value: '50',
          description: 'Membres au plus, créateur compris.',
        },
        {
          name: 'GROUP_PHOTO_MAX_SIZE',
          value: '2 * 1024 * 1024 (2 Mo)',
          description: 'Taille maximale de la photo reçue par le serveur.',
        },
        {
          name: 'GROUP_PHOTO_SIZE',
          value: '512',
          description:
            'Côté en pixels de la photo carrée préparée par le client.',
        },
        {
          name: 'GROUP_PHOTO_DIR',
          value: 'storage/group-photos (par défaut)',
          description:
            'Dossier des photos de groupe, distinct des pièces jointes qui sont vidées au démarrage.',
        },
      ],
      security: [
        'Toutes les routes `/groups` exigent une session Better Auth (garde globale) ; seule la lecture d’une photo est anonyme, son nom UUID servant de clé d’accès.',
        'Les droits sont relus en base à chaque action ; un non-membre reçoit 404 (« Groupe introuvable ») plutôt que 403, pour ne pas révéler l’existence du groupe.',
        'Le format de la photo est reconnu à ses premiers octets, jamais au type annoncé ; le SVG est refusé (il peut contenir du script) et la réponse porte `X-Content-Type-Options: nosniff`.',
        'Les entrées sont validées par Zod (`social.schemas.ts`) avant d’atteindre le service.',
      ],
    },
    implementation: {
      overview: [
        'La fiche du groupe (`GroupInfoDialog`) est une feuille ancrée en bas sur mobile et une fenêtre centrée sur grand écran ; elle enchaîne des vues (identité, membres, réglages, quitter…) et `allowedView` ramène à la fiche toute vue que l’utilisateur n’a plus le droit de voir. `useGroupDetails` charge le groupe et le tient à jour en temps réel.',
        'Côté serveur, les règles de droits sans accès à la base sont isolées dans `group-rights.ts` (testées unitairement) et reprises côté client dans `features/social/lib/group-rights.ts`, qui ne sert qu’à adapter l’interface.',
      ],
      flow: [
        'Le client envoie `POST /groups` ; `createGroupSchema` normalise le nom et vérifie la liste d’amis.',
        '`GroupsService.create` vérifie l’amitié (`areAllFriends`), crée le groupe avec son créateur comme `ownerId` et unique membre, et une `GroupInvitation` par ami.',
        'Le contrôleur émet `social:changed` avec l’annonce `group-invitation` aux invités (et une notification push), puis une mise à jour silencieuse aux autres onglets du créateur.',
        'Pour une photo, le client la recadre (`prepareGroupPhoto`), l’envoie en multipart ; le serveur vérifie le rôle, écrit le fichier sous un nom UUID, met à jour le groupe, puis efface l’ancienne photo.',
        'Au départ (`leave`), une transaction retire le membre, supprime le groupe s’il est vide, ou transfère la propriété (`transferOwnership`) ; le contrôleur révoque l’accès à la conversation (`revokeAccess`) et publie `groupUpdated`.',
      ],
      decisions: [
        {
          choice:
            'Le propriétaire est désigné par `Group.ownerId`, pas par une valeur de `GroupRole`.',
          reason:
            'Il n’y a qu’un propriétaire à la fois : un pointeur unique rend impossible d’en avoir deux ou aucun, et la succession se fait en changeant une seule colonne.',
        },
        {
          choice:
            'Un non-membre reçoit « Groupe introuvable » (404) et non « Interdit » (403).',
          reason:
            'Un groupe privé ne doit pas exister pour qui n’en fait pas partie ; on évite de confirmer un identifiant deviné.',
        },
        {
          choice:
            'Le propriétaire choisit son successeur ; seule la suppression de compte en désigne un automatiquement.',
          reason:
            'Transmettre un groupe est une décision humaine ; l’automatisme (plus ancien administrateur, puis plus ancien membre) ne sert que lorsque le propriétaire n’a pas pu choisir.',
        },
        {
          choice:
            'Photo réduite et convertie dans le navigateur avant l’envoi.',
          reason:
            'Moins de données envoyées sur mobile et pas de traitement d’image côté serveur, qui se contente de vérifier le format et la taille.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/social/groups.controller.ts',
          role: 'Routes REST des groupes et notifications temps réel après chaque changement.',
        },
        {
          repo: 'backend',
          path: 'src/social/groups.service.ts',
          role: 'Création, modification, départ, succession, et vérification des rôles (`requireRole`).',
        },
        {
          repo: 'backend',
          path: 'src/social/group-rights.ts',
          role: 'Rôles (`roleOf`, `canInvite`) et droits de chacun, sans accès à la base.',
        },
        {
          repo: 'backend',
          path: 'src/social/group-photos.service.ts',
          role: 'Stockage durable des photos de groupe sur disque.',
        },
        {
          repo: 'backend',
          path: 'src/social/social.schemas.ts',
          role: 'Validation Zod des entrées (nom, membres, départ).',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/create-group-dialog.tsx',
          role: 'Formulaire de création du groupe.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/group-info/group-info-dialog.tsx',
          role: 'Fiche du groupe et navigation entre ses vues selon les droits.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/group-info/group-identity.tsx',
          role: 'Photo et nom, modifiables sur place par le propriétaire.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/group-info/leave-group.tsx',
          role: 'Quitter le groupe, et choix du successeur pour le propriétaire.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/hooks/use-group-details.ts',
          role: 'Chargement du groupe et actions, tenus à jour en temps réel.',
        },
      ],
    },
    related: [
      'invitations-groupe',
      'moderation-groupe',
      'supprimer-groupe',
      'presentation-groupe',
      'groupe-ephemere',
      'amis',
    ],
  },
  {
    slug: 'invitations-groupe',
    title: 'Entrée dans un groupe sur invitation',
    category: 'groups',
    summary:
      'Personne n’est ajouté d’office à un groupe : on y est invité et l’on n’y entre qu’en acceptant.',
    status: 'stable',
    since: '2026-11-30',
    audience: ['user', 'group-owner', 'group-admin'],
    tags: [
      'groupe',
      'invitation',
      'accepter',
      'refuser',
      'consentement',
      'lien',
    ],
    functional: {
      overview: [
        'Être ajouté à un groupe sans l’avoir choisi n’est plus possible : le propriétaire ou un administrateur **invite** des personnes, qui voient l’invitation en tête de leur accueil, avec le groupe, sa présentation, qui les invite et les membres qu’elles y retrouveraient. Elles **acceptent** (elles deviennent membres et la conversation s’ouvre) ou **refusent**, sans que personne n’en soit averti.',
        'Les membres voient dans la fiche du groupe les invitations en attente ; le propriétaire et les administrateurs peuvent les annuler. On peut aussi inviter par un **lien** à usage court : l’ouvrir et l’accepter fait entrer dans le groupe.',
      ],
      rules: [
        'Seuls le propriétaire et les administrateurs invitent, par la fiche ou par un lien.',
        'Une invitation ne vaut que tant que son auteur peut encore inviter : s’il quitte le groupe ou perd son rôle d’administrateur, elle n’est plus proposée, et l’accepter échoue (« Cette invitation n’est plus valable »).',
        'Les invitations en attente réservent leur place : membres et invitations ensemble ne dépassent pas 50 (`GROUP_MAX_MEMBERS`).',
        'Réinviter quelqu’un qui n’a pas répondu renouvelle son invitation, au nom du nouvel auteur.',
        'Inviter quelqu’un qui avait déjà demandé à rejoindre le groupe le fait entrer aussitôt, les deux côtés ayant dit oui ; inversement, demander à rejoindre un groupe public où l’on est invité fait entrer aussitôt.',
        'Refuser une invitation ne prévient personne ; l’accepter prévient son auteur (« invite-accepted ») et met à jour la fiche des autres membres.',
        'Tant que le groupe est verrouillé, l’invitation ne peut pas être acceptée mais elle est conservée pour après le déverrouillage.',
        'Un lien d’invitation de groupe vaut 1 minute (`INVITE_TTL_MS`).',
      ],
      scenarios: [
        {
          title: 'Accepter une invitation',
          steps: [
            'Léa invite Tom ; Tom reçoit une notification et voit l’invitation en tête de son accueil.',
            'Tom ouvre l’invitation : il voit le groupe, sa présentation, Léa et les membres.',
            'Il touche « Rejoindre » : il devient membre et la conversation du groupe s’ouvre ; Léa est prévenue.',
          ],
        },
        {
          title: 'Annuler une invitation',
          steps: [
            'Dans la fiche, un administrateur voit la liste « Invitations en attente ».',
            'Il annule celle de Tom : elle disparaît chez Tom, sans annonce.',
          ],
        },
      ],
      edgeCases: [
        'L’invité est entré entre-temps par un lien : accepter ne change rien (`joined: false`), sans erreur.',
        'Le groupe est complet au moment d’accepter : refus « Ce groupe est complet (50 membres au plus) ».',
        'Le groupe a été supprimé : l’invitation disparaît avec lui (suppression en cascade).',
        'Un lien d’invitation dont l’auteur n’a plus le droit d’inviter est présenté comme n’étant plus valable. Un groupe verrouillé n’accepte pas de nouveau lien (l’auteur le sait tout de suite) ; un lien créé avant le verrou dit « Ce groupe est verrouillé », pas « expiré ».',
      ],
    },
    technical: {
      overview: [
        'Les invitations sont des lignes `GroupInvitation` (unique par groupe et invité), créées par `GroupsService.create` et `GroupsService.invite`, consultées et traitées par l’invité via `GroupInvitationsController` / `GroupInvitationsService`. L’entrée effective crée un `GroupMember` et efface invitation et demande en attente (`clearPendingEntry`).',
        'L’invitation par lien passe par le module `invites` : `InvitesService` vérifie que l’auteur peut inviter (`assertCanInvite`) puis appelle `GroupsService.joinByInvite` à l’acceptation, en revérifiant ses droits.',
      ],
      endpoints: [
        {
          method: 'POST',
          path: '/groups/:groupId/invitations',
          description:
            'Invite des personnes (`memberIds`) ; propriétaire ou administrateur.',
        },
        {
          method: 'DELETE',
          path: '/groups/:groupId/invitations/:userId',
          description:
            'Annule l’invitation envoyée à `userId` ; propriétaire ou administrateur.',
        },
        {
          method: 'GET',
          path: '/group-invitations',
          description: 'Mes invitations en attente, encore valables.',
        },
        {
          method: 'POST',
          path: '/group-invitations/:invitationId/accept',
          description: 'J’accepte : je deviens membre ; renvoie le groupe.',
        },
        {
          method: 'POST',
          path: '/group-invitations/:invitationId/decline',
          description: 'Je refuse, sans annonce.',
        },
        {
          method: 'POST',
          path: '/invites',
          description: 'Crée un lien d’invitation, ici vers un groupe.',
        },
        {
          method: 'POST',
          path: '/invites/:token/accept',
          description: 'Accepte le lien : entrée dans le groupe.',
        },
      ],
      socketEvents: [
        {
          name: 'social:changed',
          direction: 'server-to-client',
          description:
            'Annonces `group-invitation` (à l’invité), `invite-accepted` (à l’auteur), `group-join-accepted` (à qui avait demandé), et mises à jour silencieuses des fiches.',
        },
        {
          name: 'conversation:updated',
          direction: 'server-to-client',
          description:
            'Les conversations ouvertes voient arriver le nouveau membre.',
        },
      ],
      models: ['GroupInvitation', 'GroupMember', 'GroupJoinRequest', 'Group'],
      routes: ['/', '/groupes/[groupId]', '/invitation/[token]'],
      constants: [
        {
          name: 'GROUP_MAX_MEMBERS',
          value: '50',
          description:
            'Plafond de membres, invitations en attente comprises lors d’une invitation.',
        },
        {
          name: 'INVITE_TTL_MS',
          value: '60 * 1000',
          description: 'Durée de validité d’un lien d’invitation.',
        },
      ],
      security: [
        'Chacun ne voit et ne traite que ses propres invitations (`inviteeId` = utilisateur connecté) ; une invitation d’autrui répond 404.',
        'Le droit d’inviter de l’auteur est revérifié à la lecture (`isStillValid`) et à l’acceptation ; une invitation caduque est effacée et répond 410.',
        'L’acceptation se fait dans une transaction : contrôle du verrou, du plafond et création du membre sont atomiques.',
      ],
    },
    implementation: {
      overview: [
        'Le commit a remplacé l’ajout direct de membres par la table `GroupInvitation`. Sur l’accueil, `GroupInvitationsSection` liste les invitations ; `InvitationSheet` en montre le détail ; `useInvitationResponse` gère une réponse à la fois. Dans la fiche, `PendingInvitations` affiche les invitations en attente et `InviteFriends` permet d’en envoyer.',
      ],
      flow: [
        '`POST /groups/:groupId/invitations` : le service vérifie les comptes invités, puis, en transaction, le rôle `manager`, l’absence de verrou et le plafond, invitations en attente comprises.',
        'Pour chaque invité : s’il avait demandé à entrer, il devient membre ; sinon son invitation est créée ou renouvelée (`upsert`).',
        'Le contrôleur annonce `group-invitation` aux invités (notification push incluse) et `group-join-accepted` à ceux qui sont entrés d’emblée.',
        '`POST /group-invitations/:id/accept` : en transaction, le service relit l’invitation, refuse si le groupe est verrouillé (l’invitation reste), la supprime, vérifie sa validité et le plafond, puis crée le membre.',
        'Le contrôleur prévient l’auteur (`invite-accepted`), met à jour les autres membres et publie `groupUpdated` ; le client ouvre la conversation du groupe.',
      ],
      decisions: [
        {
          choice:
            'Entrer dans un groupe exige toujours le consentement de la personne.',
          reason:
            'Être ajouté d’office à une conversation de groupe est intrusif ; l’invitation laisse le choix, et un refus n’est signalé à personne pour éviter toute gêne.',
        },
        {
          choice: 'Une invitation dépend des droits actuels de son auteur.',
          reason:
            'Un administrateur destitué ou parti ne doit pas pouvoir continuer à faire entrer des gens par des invitations envoyées avant.',
        },
        {
          choice: 'Les invitations en attente comptent dans le plafond de 50.',
          reason:
            'Sans cela, un groupe presque plein pourrait distribuer plus d’invitations que de places et décevoir ceux qui acceptent en dernier.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/social/group-invitations.controller.ts',
          role: 'Routes de l’invité : lister, accepter, refuser.',
        },
        {
          repo: 'backend',
          path: 'src/social/group-invitations.service.ts',
          role: 'Validité des invitations, acceptation transactionnelle, annulation.',
        },
        {
          repo: 'backend',
          path: 'src/social/groups.service.ts',
          role: '`invite`, `joinByInvite`, `clearPendingEntry` : envoi des invitations et entrée effective.',
        },
        {
          repo: 'backend',
          path: 'src/invites/invites.service.ts',
          role: 'Invitation par lien vers un groupe.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/group-invitations/group-invitations-section.tsx',
          role: 'Invitations reçues, en tête de l’accueil.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/group-invitations/invitation-sheet.tsx',
          role: 'Détail d’une invitation et réponse.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/group-info/pending-invitations.tsx',
          role: 'Invitations en attente dans la fiche, annulables.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/hooks/use-invitation-response.ts',
          role: 'Une réponse à la fois, avec état d’attente.',
        },
      ],
    },
    related: [
      'organisation-groupe',
      'ajout-membre-non-ami',
      'recherche-visibilite-groupe',
      'invitation-ami-qr-lien',
      'notifications-push',
    ],
  },
  {
    slug: 'moderation-groupe',
    title: 'Modération d’un groupe',
    category: 'groups',
    summary:
      'Le propriétaire nomme des administrateurs, restreint l’écriture, les vocaux ou les appels d’un membre ou de tout le groupe, et les modérateurs suppriment les messages de plus bas qu’eux.',
    status: 'stable',
    since: '2026-11-27',
    audience: ['group-owner', 'group-admin'],
    tags: [
      'groupe',
      'modération',
      'administrateur',
      'restriction',
      'autorisations',
      'supprimer un message',
      'écriture',
      'vocal',
      'appel',
    ],
    functional: {
      overview: [
        'Le propriétaire règle ce que peuvent faire les **simples membres**, pour tout le groupe ou pour une personne : **écrire** (texte, images, fichiers), **envoyer des vocaux**, **lancer un appel**. Il nomme ou destitue des **administrateurs**, qui ne sont jamais restreints.',
        'Le propriétaire et les administrateurs peuvent **supprimer pour tous** un message du groupe : les leurs, et ceux de plus bas qu’eux (un administrateur ne supprime ni les messages du propriétaire ni ceux d’un autre administrateur) ; une mention « supprimé par » le remplace. Les restrictions s’appliquent aussitôt dans les conversations ouvertes, avec la raison affichée en clair à la place du champ de saisie.',
      ],
      rules: [
        'Seul le propriétaire nomme ou destitue un administrateur et règle les autorisations, du groupe comme d’un membre.',
        'Le propriétaire et les administrateurs ne sont jamais restreints ; nommer un membre administrateur lève ses restrictions personnelles, et restreindre un administrateur est refusé (« retirez-lui d’abord ce rôle »).',
        'Une action interdite à l’échelle du groupe devient réservée aux administrateurs ; sinon, la restriction personnelle du membre s’applique.',
        'Un vocal demande le droit « vocaux » ; un texte ou tout autre fichier, le droit « écrire ».',
        'Lancer un appel demande le droit « appel » ; rejoindre un appel déjà en cours ne demande que d’être membre.',
        'Supprimer le message d’un autre est réservé au propriétaire et aux administrateurs ; le message est vidé (texte, fichiers, réactions) et marqué « supprimé par », ses fichiers sont effacés aussitôt.',
        'Un message d’appel ne peut pas être supprimé.',
        'Le propriétaire ne peut pas modifier son propre rôle ni ses propres droits.',
      ],
      scenarios: [
        {
          title: 'Réserver l’écriture aux administrateurs',
          steps: [
            'Le propriétaire ouvre la fiche, puis « Autorisations ».',
            'Il désactive « Écrire des messages » pour les membres.',
            'Chez les simples membres, le champ de saisie est remplacé par « Seuls les administrateurs peuvent écrire dans ce groupe ».',
          ],
        },
        {
          title: 'Supprimer un message',
          steps: [
            'Un administrateur ouvre les actions d’un message d’un autre membre.',
            'Il choisit « Supprimer » : le message disparaît pour tous, remplacé par une mention, et les pastilles de non-lus le décomptent.',
          ],
        },
      ],
      edgeCases: [
        'Les droits sont relus en base à chaque envoi : une restriction posée pendant qu’un membre écrit s’applique dès son prochain envoi.',
        'Un message déjà supprimé répond « Ce message a déjà disparu ».',
        'Groupe verrouillé : tout est restreint pour tous, mais le propriétaire et les administrateurs gardent le droit de supprimer des messages.',
        'Un membre restreint peut toujours retirer ou supprimer ses propres messages.',
      ],
    },
    technical: {
      overview: [
        'Les autorisations du groupe sont dans `Group` (`membersCanWrite`, `membersCanSendVoice`, `membersCanCall`) et celles d’un membre dans `GroupMember` (`canWrite`, `canSendVoice`, `canCall`). `rightsOf` (`group-rights.ts`) en déduit des `ConversationRights` : `moderate` et une restriction par action (`group`, `personal`, `locked`…).',
        '`ConversationAccessService` calcule ces droits pour chaque conversation ; `ChatGateway` les relit avant chaque envoi (`restrictionError`) et avant chaque suppression (`moderate`), et `CallGateway` avant de lancer un appel.',
      ],
      endpoints: [
        {
          method: 'PUT',
          path: '/groups/:groupId/permissions',
          description:
            'Ce que tous les simples membres peuvent faire (`write`, `voice`, `call`) ; propriétaire.',
        },
        {
          method: 'PATCH',
          path: '/groups/:groupId/members/:userId',
          description:
            'Rôle (`admin` / `member`) ou restrictions personnelles d’un membre ; propriétaire.',
        },
      ],
      socketEvents: [
        {
          name: 'message:send',
          direction: 'client-to-server',
          description:
            'Envoi d’un message, refusé avec la raison si une restriction s’applique.',
        },
        {
          name: 'message:delete',
          direction: 'client-to-server',
          description: 'Suppression pour tous par un modérateur.',
        },
        {
          name: 'message:deleted',
          direction: 'server-to-client',
          description: 'Le message a été supprimé, avec `deletedBy`.',
        },
        {
          name: 'conversation:updated',
          direction: 'server-to-client',
          description:
            'Les droits de chacun ont changé : l’interface s’adapte aussitôt.',
        },
      ],
      models: ['Group', 'GroupMember'],
      routes: ['/groupes/[groupId]'],
      constants: [],
      security: [
        'Les droits ne sont jamais tirés du client : ils sont relus en base avant chaque envoi, suppression ou lancement d’appel.',
        'Le client (`features/social/lib/group-rights.ts`) ne fait que masquer les actions interdites ; le serveur reste seul juge.',
        'Les fichiers d’un message supprimé sont effacés immédiatement du stockage.',
      ],
    },
    implementation: {
      overview: [
        'Les règles de droits sont des fonctions pures (`rightsOf`, `actionsOfMessage`, `restrictionError`), testées dans `group-rights.spec.ts`, avec des messages d’erreur rédigés pour l’utilisateur. La fiche du groupe propose `GroupPermissionsView` (tout le groupe) et `MemberSettingsView` (un membre : rôle, interrupteurs, retrait), chaque bascule s’enregistrant aussitôt.',
      ],
      flow: [
        'Le propriétaire bascule une autorisation ; le client appelle `PUT /groups/:groupId/permissions` ou `PATCH /groups/:groupId/members/:userId`.',
        '`GroupsService` vérifie le rôle `owner` et met à jour les colonnes ; nommer administrateur remet `canWrite`, `canSendVoice` et `canCall` à vrai.',
        'Le contrôleur prévient les membres (`social:changed`) et publie `groupUpdated` ; `ChatGateway.refreshGroupConversation` émet `conversation:updated` avec les nouveaux droits.',
        'À l’envoi d’un message, `ChatGateway` relit les droits et refuse avec la phrase de `restrictionError`.',
        'Pour `message:delete`, il vérifie `moderate`, puis la hiérarchie sur des rôles relus en base (`canModerateMessage`), vide le message dans `ConversationStore.deleteMessage`, efface ses fichiers, émet `message:deleted` et décompte les non-lus des destinataires.',
      ],
      decisions: [
        {
          choice:
            'Deux niveaux de restriction : le groupe d’abord, puis le membre.',
          reason:
            'Le propriétaire peut transformer tout le groupe en canal d’annonce d’un geste, ou cibler une seule personne, sans multiplier les réglages.',
        },
        {
          choice: 'Un administrateur n’est jamais restreint.',
          reason:
            'Un rôle de modération restreint serait incohérent ; refuser explicitement l’état contradictoire évite les surprises.',
        },
        {
          choice:
            'La suppression par un modérateur laisse une mention au lieu d’effacer la ligne.',
          reason:
            'Les membres comprennent qu’un message a été retiré et par qui, ce qui rend la modération visible.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/social/group-rights.ts',
          role: 'Droits de chacun, restrictions et messages d’erreur.',
        },
        {
          repo: 'backend',
          path: 'src/social/groups.service.ts',
          role: '`setPermissions` et `updateMember`.',
        },
        {
          repo: 'backend',
          path: 'src/social/conversation-access.service.ts',
          role: 'Calcul des droits par membre pour une conversation de groupe.',
        },
        {
          repo: 'backend',
          path: 'src/chat/chat.gateway.ts',
          role: 'Contrôle des droits à l’envoi et suppression par un modérateur.',
        },
        {
          repo: 'backend',
          path: 'src/chat/conversation-store.ts',
          role: '`deleteMessage` : le message vidé et marqué `deletedBy`.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/group-info/group-permissions.tsx',
          role: 'Autorisations du groupe et réglages d’un membre.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/lib/group-rights.ts',
          role: 'Droits côté interface et raisons affichées.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/message-actions.tsx',
          role: 'Action « Supprimer » offerte aux modérateurs.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/chat-room.tsx',
          role: 'Applique les restrictions au champ de saisie.',
        },
      ],
    },
    related: [
      'organisation-groupe',
      'verrouillage-groupe',
      'modifier-supprimer-avant-lecture',
      'moderation-micros-appel',
      'hote-appel',
    ],
  },
  {
    slug: 'supprimer-groupe',
    title: 'Supprimer un groupe',
    category: 'groups',
    summary:
      'Le propriétaire supprime son groupe pour tous, en en recopiant le nom pour que ce ne soit jamais un accident.',
    status: 'stable',
    since: '2026-12-01',
    audience: ['group-owner'],
    tags: ['groupe', 'supprimer', 'confirmation', 'propriétaire'],
    functional: {
      overview: [
        'Le propriétaire peut supprimer son groupe **pour tous** : membres, invitations en attente, conversation et messages, photo et vocaux disparaissent. Un écran à part décrit ce qui va disparaître, qui sera concerné, propose de simplement quitter le groupe à la place, et demande de **recopier le nom** du groupe.',
        'Les autres membres sont prévenus (annonce et notification « groupe supprimé ») et leur conversation se ferme.',
      ],
      rules: [
        'Seul le propriétaire peut supprimer le groupe.',
        'Le nom recopié doit correspondre à celui du groupe ; la casse, les espaces en trop et la forme des accents ne comptent pas, les lettres si.',
        'La correspondance est vérifiée côté client (le bouton s’active) puis revérifiée par le serveur.',
        'La suppression emporte membres, invitations et demandes en attente (cascade), et efface du disque la photo, la présentation vocale et le vocal d’un appel prévu.',
        'Les autres membres reçoivent l’annonce `group-deleted` ; la conversation est fermée et ses messages effacés.',
      ],
      scenarios: [
        {
          title: 'Supprimer son groupe',
          steps: [
            'Dans la fiche, le propriétaire touche « Supprimer le groupe ».',
            'L’écran liste les conséquences (membres retirés et prévenus, messages effacés, invitations annulées).',
            'Il recopie le nom ; une coche apparaît, il confirme : le groupe disparaît pour tous.',
          ],
        },
      ],
      edgeCases: [
        'Nom saisi différent : « Le nom saisi ne correspond pas à celui du groupe ».',
        'Propriétaire seul dans le groupe : l’écran l’indique ; la suppression reste possible.',
        'Un membre qui avait la conversation ouverte la voit se fermer (`conversation:closed`).',
      ],
    },
    technical: {
      overview: [
        '`DELETE /groups/:groupId` porte `confirmName` dans son corps. `GroupsService.delete` vérifie le rôle et le nom (`confirmsGroupName`) dans une transaction, supprime le groupe, puis efface ses fichiers. Le contrôleur annonce la suppression et publie `revokeAccess` avec `isGone: true`, qui ferme les conversations et efface leurs messages en mémoire.',
      ],
      endpoints: [
        {
          method: 'DELETE',
          path: '/groups/:groupId',
          description:
            'Supprime le groupe pour tous (propriétaire), corps `{ confirmName }`.',
        },
      ],
      socketEvents: [
        {
          name: 'social:changed',
          direction: 'server-to-client',
          description:
            'Annonce `group-deleted` aux autres membres ; mise à jour silencieuse des onglets du propriétaire.',
        },
        {
          name: 'conversation:closed',
          direction: 'server-to-client',
          description:
            'La conversation du groupe se ferme pour tous ses membres.',
        },
      ],
      models: ['Group', 'GroupMember', 'GroupInvitation', 'GroupJoinRequest'],
      routes: ['/groupes/[groupId]'],
      constants: [
        {
          name: 'GROUP_NAME_MAX_LENGTH',
          value: '40',
          description:
            'Le nom recopié est accepté jusqu’au double (80 caractères), pour la marge d’espaces.',
        },
      ],
      security: [
        'Rôle propriétaire et nom vérifiés par le serveur, dans la même transaction que la suppression.',
        "La normalisation (`normalize('NFC')`, espaces, minuscules en français) est identique côté client et serveur.",
      ],
    },
    implementation: {
      overview: [
        'Côté client, `DeleteGroupView` est une étape à part de la fiche, jamais un simple clic ; il réutilise `confirmsGroupName` de `features/social/lib/group-rights.ts`, copie conforme de la règle serveur.',
      ],
      flow: [
        'Le propriétaire ouvre `DeleteGroupView` depuis `DeleteGroupButton`.',
        'La saisie est comparée en direct ; le bouton s’active quand elle correspond.',
        'Le client envoie `DELETE /groups/:groupId` avec `confirmName`.',
        'Le service vérifie rôle et nom, lit les membres, supprime le groupe (cascade) puis efface photo et vocaux du disque.',
        'Le contrôleur annonce `group-deleted`, met à jour les onglets du propriétaire et publie `revokeAccess` (`isGone`) ; le client revient à l’accueil.',
      ],
      decisions: [
        {
          choice: 'Recopier le nom plutôt qu’un simple bouton « Confirmer ».',
          reason:
            'La suppression est irréversible et touche tous les membres ; recopier le nom oblige à lire ce que l’on supprime.',
        },
        {
          choice:
            'Proposer de quitter le groupe depuis l’écran de suppression.',
          reason:
            'Le propriétaire veut souvent seulement partir ; la suppression n’est pas la seule issue.',
        },
        {
          choice: 'Tolérer casse, espaces et forme des accents.',
          reason:
            'Les claviers mobiles produisent des accents composés différemment ; seules les lettres doivent compter.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/social/groups.controller.ts',
          role: 'Route `DELETE /groups/:groupId`, annonces et fermeture des conversations.',
        },
        {
          repo: 'backend',
          path: 'src/social/groups.service.ts',
          role: '`delete` et `removeFiles`.',
        },
        {
          repo: 'backend',
          path: 'src/social/group-rights.ts',
          role: '`confirmsGroupName`.',
        },
        {
          repo: 'backend',
          path: 'src/push/push.notifications.ts',
          role: 'Notification push « groupe supprimé ».',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/group-info/delete-group.tsx',
          role: 'Écran de suppression et confirmation par le nom.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/social-toast.tsx',
          role: 'Annonce de la suppression aux membres.',
        },
      ],
    },
    related: ['organisation-groupe', 'groupe-ephemere', 'verrouillage-groupe'],
  },
  {
    slug: 'recherche-visibilite-groupe',
    title: 'Recherche et visibilité d’un groupe',
    category: 'groups',
    summary:
      'Trouver un groupe public par son nom et demander à le rejoindre ; le propriétaire choisit si son groupe est public ou privé.',
    status: 'stable',
    since: '2026-12-01',
    audience: ['user', 'group-owner', 'group-admin'],
    tags: [
      'groupe',
      'recherche',
      'public',
      'privé',
      'visibilité',
      'demande',
      'rejoindre',
    ],
    functional: {
      overview: [
        'Un groupe est **public par défaut** : on le trouve par son nom dans la recherche de l’accueil (avec les personnes) et l’on peut **demander à le rejoindre**. Le propriétaire et les administrateurs acceptent ou refusent les demandes, affichées en tête de la fiche.',
        'Le propriétaire peut rendre le groupe **privé** : il devient introuvable et l’on n’y entre que sur invitation. Repasser en privé efface les demandes en attente.',
      ],
      rules: [
        'La recherche demande 2 caractères au moins et 50 au plus, ignore la casse et renvoie au plus 20 groupes, triés par nom.',
        'Seuls les groupes publics et non verrouillés apparaissent dans la recherche ; un groupe privé ou verrouillé répond « Groupe introuvable » à une demande.',
        'Chaque résultat indique où l’on en est : membre, demande envoyée, invité, ou rien.',
        'Une demande n’ajoute personne d’office : seul un propriétaire ou un administrateur l’accepte. Exception : qui était déjà invité entre aussitôt.',
        'Le propriétaire et les administrateurs sont prévenus d’une nouvelle demande (annonce et notification) ; l’acceptation prévient le demandeur, un refus ne prévient personne.',
        'Le demandeur peut retirer sa demande tant qu’elle est en attente.',
        'Seul le propriétaire change la visibilité ; passer en privé efface toutes les demandes en attente (le client le fait confirmer s’il y en a).',
        'Une demande ne peut pas être acceptée tant que le groupe est verrouillé, ni si le groupe compte déjà 50 membres.',
      ],
      scenarios: [
        {
          title: 'Rejoindre un groupe public',
          steps: [
            'L’utilisateur tape « foot » dans la recherche de l’accueil.',
            'Le groupe « Foot du dimanche » apparaît avec son nombre de membres ; il touche « Rejoindre ».',
            'Les responsables sont prévenus ; l’un d’eux accepte depuis la fiche, l’utilisateur est prévenu et devient membre.',
          ],
        },
        {
          title: 'Rendre un groupe privé',
          steps: [
            'Dans les réglages de la fiche, le propriétaire bascule la visibilité sur « Privé ».',
            'S’il y a des demandes en attente, il confirme leur effacement.',
            'Le groupe disparaît de la recherche ; les demandeurs voient leur demande disparaître, sans annonce.',
          ],
        },
      ],
      edgeCases: [
        'Demander deux fois ne crée pas de doublon et ne renvoie pas d’annonce.',
        'Demander à rejoindre un groupe dont on est déjà membre : « Vous faites déjà partie de ce groupe ».',
        'Une demande déjà traitée ou retirée répond « Cette demande n’est plus en attente ».',
        'Un groupe verrouillé disparaît de la recherche puis y revient avec sa visibilité d’avant au déverrouillage.',
      ],
    },
    technical: {
      overview: [
        'La visibilité est la colonne `Group.isPublic` (par défaut `true`). `GroupJoinRequestsController` / `GroupJoinRequestsService` exposent la recherche et le cycle des demandes (`GroupJoinRequest`, clé `groupId` + `userId`). Les demandes ne sont renvoyées dans `GroupSummary.joinRequests` qu’au propriétaire et aux administrateurs.',
      ],
      endpoints: [
        {
          method: 'GET',
          path: '/public-groups?q=',
          description:
            'Groupes publics non verrouillés dont le nom contient `q`, avec mon statut.',
        },
        {
          method: 'POST',
          path: '/groups/:groupId/join-request',
          description:
            'Je demande à rejoindre (ou j’entre si j’étais invité) ; renvoie `{ status }`.',
        },
        {
          method: 'DELETE',
          path: '/groups/:groupId/join-request',
          description: 'Je retire ma demande.',
        },
        {
          method: 'POST',
          path: '/groups/:groupId/join-requests/:userId/accept',
          description: 'Accepte une demande (propriétaire ou administrateur).',
        },
        {
          method: 'DELETE',
          path: '/groups/:groupId/join-requests/:userId',
          description: 'Refuse une demande, sans annonce.',
        },
        {
          method: 'PUT',
          path: '/groups/:groupId/visibility',
          description: "`{ visibility: 'public' | 'private' }` ; propriétaire.",
        },
      ],
      socketEvents: [
        {
          name: 'social:changed',
          direction: 'server-to-client',
          description:
            'Annonces `group-join-request` (aux responsables) et `group-join-accepted` (au demandeur), et mises à jour silencieuses.',
        },
      ],
      models: ['Group', 'GroupJoinRequest', 'GroupMember', 'GroupInvitation'],
      routes: ['/', '/groupes/[groupId]'],
      constants: [
        {
          name: 'SEARCH_MIN_LENGTH',
          value: '2',
          description: 'Caractères minimum d’une recherche.',
        },
        {
          name: 'SEARCH_MAX_LENGTH',
          value: '50',
          description: 'Caractères maximum d’une recherche.',
        },
        {
          name: 'SEARCH_MAX_RESULTS',
          value: '20',
          description: 'Groupes renvoyés au plus.',
        },
        {
          name: 'SEARCH_DEBOUNCE_MS',
          value: '300',
          description:
            'Attente après la dernière frappe avant de chercher (client).',
        },
      ],
      security: [
        'Un groupe privé ou verrouillé répond 404 comme un groupe inexistant : il n’existe pas pour qui n’en est pas membre.',
        'La saisie est échappée (`escapeLike`) avant la recherche `contains` insensible à la casse.',
        'Accepter ou refuser exige le rôle propriétaire ou administrateur, relu en base dans la transaction.',
        'La liste des demandeurs n’est exposée qu’aux responsables du groupe.',
      ],
    },
    implementation: {
      overview: [
        'La recherche de l’accueil (`useUserSearch`) interroge en parallèle les personnes et les groupes publics ; `SearchResults` affiche les groupes après les personnes, chacun via `GroupResultRow` avec le geste adapté à son statut. Dans la fiche, `JoinRequests` affiche les demandes en tête et `GroupVisibilityRow` bascule la visibilité.',
      ],
      flow: [
        'Le client envoie `GET /public-groups?q=` quand la saisie se stabilise ; une recherche dépassée est annulée.',
        'Le service filtre `isPublic: true` et `lockedAt: null`, et calcule pour chaque groupe le statut de l’utilisateur.',
        '`POST /groups/:groupId/join-request` : en transaction, s’il existe une invitation valable, l’utilisateur entre ; sinon une `GroupJoinRequest` est créée (`skipDuplicates`).',
        'Les responsables reçoivent `group-join-request` ; à l’acceptation, le service vérifie verrou et plafond, crée le membre et efface invitation et demande.',
        'Passer en privé met à jour `isPublic` et supprime les demandes dans la même transaction ; les demandeurs concernés reçoivent une mise à jour silencieuse.',
      ],
      decisions: [
        {
          choice: 'Public par défaut, privé au choix du propriétaire.',
          reason:
            'Les groupes se découvrent facilement, et le propriétaire garde la main pour fermer un groupe intime.',
        },
        {
          choice: 'Un refus n’est jamais annoncé.',
          reason:
            'Signaler un refus est blessant ; la demande disparaît simplement.',
        },
        {
          choice: 'Le verrou cache le groupe sans toucher à `isPublic`.',
          reason:
            'Au déverrouillage, le groupe retrouve exactement la visibilité choisie avant.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/social/group-join-requests.controller.ts',
          role: 'Recherche et routes des demandes.',
        },
        {
          repo: 'backend',
          path: 'src/social/group-join-requests.service.ts',
          role: 'Recherche, demandes, acceptation et refus.',
        },
        {
          repo: 'backend',
          path: 'src/social/groups.service.ts',
          role: '`setVisibility` et effacement des demandes.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/hooks/use-user-search.ts',
          role: 'Recherche de personnes et de groupes publics.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/search-results.tsx',
          role: 'Résultats de recherche, groupes compris.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/group-result-row.tsx',
          role: 'Un groupe trouvé et son geste (rejoindre, retirer, ouvrir).',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/group-info/join-requests.tsx',
          role: 'Demandes en tête de fiche, pour les responsables.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/group-info/group-visibility.tsx',
          role: 'Bascule public / privé avec confirmation.',
        },
      ],
    },
    related: [
      'invitations-groupe',
      'verrouillage-groupe',
      'organisation-groupe',
    ],
  },
  {
    slug: 'verrouillage-groupe',
    title: 'Verrouiller un groupe',
    category: 'groups',
    summary:
      'Le propriétaire met son groupe en pause : plus personne n’y écrit, n’y parle ni n’y appelle, et nul ne peut le trouver ni y entrer, jusqu’au déverrouillage.',
    status: 'stable',
    since: '2026-12-01',
    audience: ['group-owner', 'user'],
    tags: ['groupe', 'verrouiller', 'déverrouiller', 'pause', 'propriétaire'],
    functional: {
      overview: [
        'Le propriétaire peut **verrouiller** son groupe : messages, vocaux, réactions et appels sont bloqués pour tous, lui compris, un appel en cours s’arrête, le groupe devient introuvable et personne ne peut y entrer. Les membres sont prévenus et les conversations ouvertes se figent aussitôt.',
        'Il le **déverrouille** à tout moment, depuis la fiche ou directement depuis la conversation : le groupe retrouve sa visibilité et ses réglages d’avant.',
      ],
      rules: [
        'Seul le propriétaire verrouille ou déverrouille.',
        'Verrouiller demande une confirmation ; déverrouiller, non.',
        'Groupe verrouillé : écrire, envoyer un vocal, lancer un appel et réagir sont refusés à tous avec « Ce groupe est verrouillé par son propriétaire pour le moment ».',
        'Un appel de groupe en cours s’arrête au verrouillage.',
        'Le groupe disparaît de la recherche ; invitations, liens d’invitation et demandes ne peuvent pas aboutir, mais invitations et demandes sont conservées pour après.',
        'Les autres membres reçoivent l’annonce `group-locked` (verrouillé ou déverrouillé) et une notification.',
        'La sourdine, réglage personnel, reste possible dans un groupe verrouillé.',
      ],
      scenarios: [
        {
          title: 'Mettre un groupe en pause',
          steps: [
            'Le propriétaire active « Verrouiller le groupe » dans les réglages de la fiche.',
            'Il confirme : les membres sont prévenus, leur champ de saisie affiche la raison, l’appel en cours s’arrête.',
            'Plus tard, il touche « Déverrouiller » dans la conversation : tout reprend.',
          ],
        },
      ],
      edgeCases: [
        'Verrouiller un groupe déjà verrouillé ne prévient personne (`changed: false`).',
        'Une invitation acceptée pendant le verrou répond 403 et reste en attente.',
        'Le propriétaire et les administrateurs gardent le droit de supprimer des messages pendant le verrou.',
        'Un groupe éphémère verrouillé se dissout quand même à son échéance.',
      ],
    },
    technical: {
      overview: [
        'Le verrou est la colonne `Group.lockedAt` (date, ou `null`). `rightsOf` renvoie la restriction `locked` sur toutes les actions ; `isCutOff` bloque aussi les réactions. `assertUnlocked` protège chaque porte d’entrée (invitation, lien, demande). `CallGateway.followGroup` termine l’appel en cours quand il voit le groupe verrouillé.',
      ],
      endpoints: [
        {
          method: 'PUT',
          path: '/groups/:groupId/lock',
          description: '`{ locked: boolean }` ; propriétaire.',
        },
      ],
      socketEvents: [
        {
          name: 'social:changed',
          direction: 'server-to-client',
          description:
            'Annonce `group-locked` (avec `locked`) aux autres membres.',
        },
        {
          name: 'conversation:updated',
          direction: 'server-to-client',
          description:
            'Les conversations ouvertes reçoivent `isLocked` et les droits restreints.',
        },
      ],
      models: ['Group'],
      routes: ['/groupes/[groupId]'],
      constants: [
        {
          name: 'GROUP_LOCKED',
          value:
            '"Ce groupe est verrouillé par son propriétaire pour le moment"',
          description: 'Raison de tout refus dans un groupe verrouillé.',
        },
      ],
      security: [
        'Le verrou est appliqué côté serveur à chaque action (droits relus en base), pas seulement masqué dans l’interface.',
        'Chaque entrée dans le groupe vérifie `assertUnlocked` dans sa transaction.',
      ],
    },
    implementation: {
      overview: [
        'Un horodatage plutôt qu’un booléen garde la date du verrouillage. Dans la fiche, `GroupLockRow` (réglage) et `GroupLockedBanner` (bandeau en tête) ; dans la conversation, `ChatRoom` remplace pour le propriétaire la raison par « Vous avez verrouillé ce groupe » avec un bouton « Déverrouiller ».',
      ],
      flow: [
        'Le client appelle `PUT /groups/:groupId/lock`.',
        '`GroupsService.setLocked` vérifie le rôle `owner` et n’écrit que si l’état change.',
        'Le contrôleur envoie `group-locked` aux autres membres, une mise à jour silencieuse au propriétaire et publie `groupUpdated`.',
        '`ChatGateway` émet `conversation:updated` avec les droits `locked` ; `CallGateway` termine l’appel en cours.',
      ],
      decisions: [
        {
          choice: 'Le verrou s’applique aussi au propriétaire.',
          reason:
            'C’est une vraie pause pour tous ; il peut la lever à tout moment, d’un geste.',
        },
        {
          choice: 'Le verrou ne modifie ni la visibilité ni les autorisations.',
          reason:
            'Le déverrouillage rétablit exactement l’état d’avant, sans rien à reconfigurer.',
        },
        {
          choice: 'Les invitations et demandes sont gardées, pas effacées.',
          reason:
            'Le verrou est temporaire ; les invités ne doivent pas perdre leur invitation.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/social/groups.controller.ts',
          role: 'Route `PUT /groups/:groupId/lock` et annonce.',
        },
        {
          repo: 'backend',
          path: 'src/social/groups.service.ts',
          role: '`setLocked` et `assertUnlocked`.',
        },
        {
          repo: 'backend',
          path: 'src/social/group-rights.ts',
          role: 'Restriction `locked` et `isCutOff`.',
        },
        {
          repo: 'backend',
          path: 'src/call/call.gateway.ts',
          role: 'Fin de l’appel en cours au verrouillage.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/group-info/group-lock.tsx',
          role: 'Réglage de verrou et bandeau.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/chat-room.tsx',
          role: 'Bouton « Déverrouiller » dans la conversation.',
        },
      ],
    },
    related: [
      'moderation-groupe',
      'recherche-visibilite-groupe',
      'invitations-groupe',
      'appels-audio-video',
    ],
  },
  {
    slug: 'ajout-membre-non-ami',
    title: 'Inviter une personne qui n’est pas un ami',
    category: 'groups',
    summary:
      'À la création comme ensuite, on peut inviter n’importe quelle personne trouvée par son nom, amie ou non ; un groupe peut aussi naître sans invitation.',
    status: 'stable',
    since: '2026-12-01',
    audience: ['group-owner', 'group-admin'],
    tags: ['groupe', 'inviter', 'non-ami', 'recherche', 'membre'],
    functional: {
      overview: [
        'À la création comme depuis « Ajouter des membres », les amis sont proposés d’abord ; une recherche par nom permet d’inviter **n’importe qui**, sans être ami. La personne reçoit une invitation et n’entre dans le groupe que si elle l’accepte. Un groupe peut aussi naître sans invitation.',
      ],
      rules: [
        'Création : ouverte à tout utilisateur ; invitation à la création optionnelle.',
        'Après création : disponible pour le propriétaire et les administrateurs.',
        'Membres et personnes déjà invitées ne sont pas proposés (écran d’ajout).',
        'Les personnes cochées le restent d’une recherche à l’autre, affichées en tête.',
        'La sélection est bloquée quand membres, invitations et cochés atteignent 50.',
        'Le serveur vérifie que les comptes existent, sans exiger d’amitié (`validInviteeIds`), et refuse quiconque est lié par un blocage à l’auteur ou à un membre (`assertNoBlockBetween`).',
      ],
      scenarios: [
        {
          title: 'Créer un groupe avec un collègue non ami',
          steps: [
            'Sur l’accueil, l’utilisateur ouvre « Nouveau groupe ».',
            'Il cherche « Martin », coche la personne, puis touche « Créer et inviter ».',
            'Martin reçoit l’invitation et rejoint le groupe en l’acceptant.',
          ],
        },
        {
          title: 'Inviter un collègue depuis la fiche',
          steps: [
            'L’administrateur ouvre « Ajouter des membres ».',
            'Il cherche « Martin », coche la personne trouvée, puis touche « Inviter ».',
            'Martin reçoit l’invitation et rejoint le groupe en l’acceptant.',
          ],
        },
      ],
      edgeCases: [
        'Un compte supprimé entre-temps : « Certaines de ces personnes n’ont plus de compte ».',
        'Tous les choisis sont déjà membres : « Ces personnes font déjà partie du groupe ».',
        'Recherche sans résultat : « Personne d’autre ne s’appelle … ici ».',
        'Création sans invitation : le groupe apparaît avec son seul créateur.',
      ],
    },
    technical: {
      overview: [
        '`GroupsService.create` et `invite` passent tous deux par `validInviteeIds` (comptes existants, sans doublon ni soi-même) ; la création autorise une liste vide (`allowEmpty`). La recherche réutilise `GET /users/search`.',
      ],
      endpoints: [
        {
          method: 'GET',
          path: '/users/search?q=',
          description: 'Personnes dont le nom correspond, amies ou non.',
        },
        {
          method: 'POST',
          path: '/groups',
          description:
            'Crée le groupe et invite les personnes choisies (`memberIds` peut être vide).',
        },
        {
          method: 'POST',
          path: '/groups/:groupId/invitations',
          description:
            'Invite les personnes choisies (propriétaire ou administrateur).',
        },
      ],
      socketEvents: [
        {
          name: 'social:changed',
          direction: 'server-to-client',
          description: 'Annonce `group-invitation` à la personne invitée.',
        },
      ],
      models: ['GroupInvitation', 'User'],
      routes: ['/', '/groupes/[groupId]'],
      constants: [
        {
          name: 'SEARCH_MIN_LENGTH',
          value: '2',
          description: 'Caractères minimum avant de chercher.',
        },
        {
          name: 'SEARCH_DEBOUNCE_MS',
          value: '300',
          description: 'Attente après la dernière frappe.',
        },
        {
          name: 'GROUP_MAX_MEMBERS',
          value: '50',
          description: 'Plafond, invitations en attente comprises.',
        },
      ],
      security: [
        'Le rôle `manager` (propriétaire ou administrateur) et l’absence de verrou sont vérifiés en base pour l’invitation post-création.',
        'Une invitation n’ajoute personne : le consentement de l’invité reste nécessaire.',
        'Les identifiants inconnus ou soi-même sont rejetés ; la liste vide n’est acceptée qu’à la création.',
      ],
    },
    implementation: {
      overview: [
        '`PeopleInvitePicker` + `usePeopleSearch` servent la création (`CreateGroupDialog`) et l’ajout (`InviteFriends`) : amis d’abord, recherche pour tout le monde, sélection en `Map`.',
      ],
      flow: [
        'La saisie stabilisée déclenche `GET /users/search` ; à l’ajout, les résultats sont filtrés des membres et des invités.',
        'L’utilisateur coche des personnes puis envoie `POST /groups` ou `POST /groups/:groupId/invitations`.',
        '`validInviteeIds` vérifie que les comptes existent, `assertNoBlockBetween` qu’aucun blocage ne les lie à un membre ; la suite est celle d’une invitation ordinaire.',
      ],
      decisions: [
        {
          choice: 'Le consentement remplace l’amitié comme garde-fou.',
          reason:
            'Depuis que l’entrée se fait sur invitation acceptée, exiger d’être ami n’est plus nécessaire pour protéger les personnes.',
        },
        {
          choice: 'Même sélecteur à la création et à l’ajout.',
          reason:
            'Un groupe n’est pas réservé aux amis : créer seul ou inviter un non-ami doit être aussi simple qu’inviter depuis la fiche.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/social/groups.service.ts',
          role: '`create`, `invite` et `validInviteeIds`.',
        },
        {
          repo: 'backend',
          path: 'src/social/social.schemas.ts',
          role: '`createMemberIdsSchema` (0…49) et `inviteeIdsSchema`.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/people-invite-picker.tsx',
          role: 'Sélecteur partagé amis + recherche.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/create-group-dialog.tsx',
          role: 'Création toujours possible, invitations optionnelles.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/group-info/invite-friends.tsx',
          role: 'Écran « Ajouter des membres ».',
        },
      ],
    },
    related: ['invitations-groupe', 'organisation-groupe', 'amis'],
  },
  {
    slug: 'groupe-ephemere',
    title: 'Groupe éphémère',
    category: 'groups',
    summary:
      'Un groupe qui se dissout tout seul à la date choisie, entre 15 minutes et 30 jours plus tard : une soirée, un week-end, des vacances.',
    status: 'stable',
    since: '2026-12-01',
    audience: ['user', 'group-owner'],
    tags: ['groupe', 'éphémère', 'dissolution', 'compte à rebours', 'durée'],
    functional: {
      overview: [
        'À la création ou plus tard, le propriétaire donne une **date de fin** au groupe : « Ce soir » (jusqu’à 6 h du matin), « 24 h », « Week-end » (proposé du jeudi au samedi, jusqu’au lundi 6 h) ou un jour et une heure au calendrier. À l’échéance, le groupe se **dissout** comme s’il était supprimé, avec sa conversation.',
        'Le temps restant s’affiche dans la liste des groupes, l’en-tête de la conversation et la fiche, avec un compte à rebours qui s’affine et change de couleur dans la dernière heure puis la dernière minute.',
      ],
      rules: [
        'La date de fin doit tomber entre 15 minutes et 30 jours après l’instant présent, à l’heure du serveur.',
        'Seul le propriétaire change la date : prolonger, écourter, rendre éphémère un groupe qui dure, ou le garder (`null`).',
        'Les membres voient aussitôt la nouvelle échéance.',
        'À l’échéance, membres, invitations, photo et vocaux disparaissent ; les membres reçoivent l’annonce `group-dissolved` et leur conversation se ferme.',
        'Un groupe prolongé entre-temps est épargné : la date est relue juste avant la dissolution.',
      ],
      scenarios: [
        {
          title: 'Un groupe pour la soirée',
          steps: [
            'À la création, l’utilisateur choisit « Ce soir ».',
            'Le groupe affiche « Se dissout demain à 06:00 » et un compte à rebours.',
            'À 6 h, il disparaît pour tous ; chacun est prévenu.',
          ],
        },
      ],
      edgeCases: [
        'Date trop proche : « Choisissez une fin au moins 15 minutes plus tard ».',
        'Date trop lointaine : « Un groupe éphémère dure au plus 30 jours ».',
        'Serveur arrêté à l’échéance : un balayage au démarrage dissout les groupes en retard.',
        'Base injoignable pendant un balayage : le passage suivant s’en charge.',
      ],
    },
    technical: {
      overview: [
        'L’échéance est `Group.expiresAt` (indexée). `GroupExpiryService` lance un balayage au démarrage puis toutes les 30 secondes ; `GroupsService.dissolveExpired` relit chaque groupe dans sa transaction avant de le supprimer, puis efface ses fichiers. Les membres sont prévenus et `revokeAccess` (`isGone`) ferme la conversation.',
      ],
      endpoints: [
        {
          method: 'POST',
          path: '/groups',
          description: 'Création, avec `expiresAt` facultatif (ISO 8601).',
        },
        {
          method: 'PUT',
          path: '/groups/:groupId/lifetime',
          description:
            '`{ expiresAt }` : nouvelle date de dissolution, ou `null` pour garder le groupe ; propriétaire.',
        },
      ],
      socketEvents: [
        {
          name: 'social:changed',
          direction: 'server-to-client',
          description:
            'Annonce `group-dissolved` aux membres d’un groupe dissous.',
        },
        {
          name: 'conversation:closed',
          direction: 'server-to-client',
          description: 'La conversation du groupe dissous se ferme.',
        },
      ],
      models: ['Group', 'GroupMember', 'GroupInvitation'],
      routes: ['/', '/groupes/[groupId]'],
      constants: [
        {
          name: 'GROUP_LIFETIME_MIN_MS',
          value: '15 * 60 * 1000',
          description: 'Durée de vie minimale (15 minutes).',
        },
        {
          name: 'GROUP_LIFETIME_MAX_MS',
          value: '30 * 24 * 60 * 60 * 1000',
          description: 'Durée de vie maximale (30 jours).',
        },
        {
          name: 'GROUP_EXPIRY_SWEEP_MS',
          value: '30 * 1000',
          description: 'Fréquence du balayage de dissolution.',
        },
      ],
      security: [
        'La plage de dates est vérifiée par le serveur à son heure (`lifetimeError`), pas seulement par le client.',
        'Seul le propriétaire change l’échéance (rôle relu en base).',
      ],
    },
    implementation: {
      overview: [
        'Un balayage périodique plutôt qu’une minuterie par groupe : la date est en base, le balayage survit aux redémarrages, et un drapeau `isSweeping` empêche deux passages de se chevaucher. Côté client, `lifetimeChoices` propose les durées toutes faites et `LifetimeCountdown` affiche le temps restant par phases (`calm`, `soon`, `final`).',
      ],
      flow: [
        'Le client envoie `expiresAt` à la création ou via `PUT /groups/:groupId/lifetime` ; le serveur vérifie la plage.',
        'Toutes les 30 secondes, `GroupExpiryService.sweep` appelle `dissolveExpired`.',
        'Pour chaque groupe échu, une transaction relit `expiresAt`, lit les membres et supprime le groupe (cascade).',
        'Les fichiers sont effacés ; les membres reçoivent `group-dissolved` et la conversation est fermée.',
      ],
      decisions: [
        {
          choice: 'Balayage régulier, avec un premier passage au démarrage.',
          reason:
            'Pas de minuterie à reconstruire après un redémarrage ; une dissolution manquée est rattrapée au passage suivant.',
        },
        {
          choice: 'Relire l’échéance dans la transaction de dissolution.',
          reason:
            'Un propriétaire qui prolonge au dernier moment ne doit pas perdre son groupe.',
        },
        {
          choice:
            'Une heure fixe (« demain à 06:00 ») plutôt qu’un seul compte à rebours.',
          reason:
            'Une date ne change pas chaque minute ; les lecteurs d’écran entendent la date de fin, pas chaque seconde.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/social/group-expiry.service.ts',
          role: 'Balayage périodique et notifications de dissolution.',
        },
        {
          repo: 'backend',
          path: 'src/social/groups.service.ts',
          role: '`dissolveExpired` et `setLifetime`.',
        },
        {
          repo: 'backend',
          path: 'src/social/group-lifetime.ts',
          role: 'Plage permise (`lifetimeError`).',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/lib/group-lifetime.ts',
          role: 'Durées proposées, phases du compte à rebours, validation.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/lifetime-picker.tsx',
          role: 'Choix de la durée à la création.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/group-info/group-lifetime.tsx',
          role: 'Compte à rebours et modification par le propriétaire.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/lifetime-countdown.tsx',
          role: 'Compte à rebours qui s’affine à l’approche de la fin.',
        },
      ],
    },
    related: [
      'organisation-groupe',
      'supprimer-groupe',
      'suppression-apres-lecture',
    ],
  },
  {
    slug: 'sourdine-groupe',
    title: 'Mettre un groupe en sourdine',
    category: 'groups',
    summary:
      'Couper, pour soi seul, les notifications d’un groupe trop bavard pendant 8 heures, 1 semaine ou pour toujours.',
    status: 'stable',
    since: '2026-12-03',
    audience: ['user'],
    tags: ['groupe', 'sourdine', 'notifications', 'muet', 'silence'],
    functional: {
      overview: [
        'Chaque membre peut mettre un groupe **en sourdine** pour lui seul : ses messages arrivent et se comptent toujours, mais sans notification, sans annonce ni son sur l’accueil, et un appel lancé dans le groupe ne sonne pas chez lui. Ce qui le concerne en personne passe quand même : une **mention**, une invitation à rejoindre un appel, l’appel prévu qui sonne à son heure.',
        'Le groupe en sourdine porte une icône dans la liste et sa pastille de non-lus devient grise.',
      ],
      rules: [
        'Durées proposées : 8 heures, 1 semaine, ou toujours ; la fin est calculée à l’heure du serveur.',
        'La sourdine est personnelle : personne d’autre n’en est informé.',
        'Elle ne demande aucun droit et reste possible dans un groupe verrouillé.',
        'Une sourdine échue ne compte plus, sans action de l’utilisateur.',
        'Les notifications push d’un message ne partent pas vers un membre en sourdine, sauf s’il est mentionné.',
        'Un appel qui commence ne sonne pas chez un membre en sourdine ; il voit l’appel en cours.',
        'On réactive les notifications du même écran.',
      ],
      scenarios: [
        {
          title: 'Faire taire un groupe pour la nuit',
          steps: [
            'Dans la fiche, section « Pour vous », l’utilisateur ouvre « Notifications ».',
            'Il choisit « Pendant 8 heures » (« Jusqu’à demain à 06:00 »).',
            'Les messages du groupe arrivent en silence ; une mention le notifie quand même.',
          ],
        },
      ],
      edgeCases: [
        'Lecture des sourdines impossible (panne de base) : le serveur considère que personne n’est en sourdine, mieux vaut une notification de trop qu’un message manqué.',
        'La sourdine expire en pleine session : le client la considère échue sans attendre le serveur.',
        'Quitter le groupe efface la sourdine (elle est portée par l’adhésion).',
      ],
    },
    technical: {
      overview: [
        'La sourdine est portée par `GroupMember.muted` et `GroupMember.mutedUntil` (`null` : pour toujours). `group-mute.ts` (serveur) et `features/social/lib/group-mute.ts` (client) partagent les mêmes règles. `GroupsService.mutedMemberIds` filtre les destinataires des notifications de message (`SocialGateway.notifyMessage`) et de la sonnerie d’appel (`notifyCall`).',
        '`GroupSummary.mute` n’expose que la sourdine du lecteur, jamais celle des autres.',
      ],
      endpoints: [
        {
          method: 'PUT',
          path: '/groups/:groupId/mute',
          description:
            "`{ duration: '8h' | '1w' | 'forever' | null }` ; `null` lève la sourdine.",
        },
      ],
      socketEvents: [
        {
          name: 'social:changed',
          direction: 'server-to-client',
          description:
            'Mise à jour silencieuse des autres onglets et appareils de l’utilisateur.',
        },
        {
          name: 'social:message',
          direction: 'server-to-client',
          description:
            'Toujours émis (la pastille compte) ; le client n’annonce rien si le groupe est en sourdine.',
        },
        {
          name: 'call:started',
          direction: 'server-to-client',
          description:
            'Sonnerie d’un appel, non émise vers un membre en sourdine au lancement.',
        },
      ],
      models: ['GroupMember'],
      routes: ['/', '/groupes/[groupId]'],
      constants: [
        {
          name: 'MUTE_DURATIONS',
          value: "{ '8h': 8 h, '1w': 7 j, forever: null }",
          description: 'Durées acceptées par l’API.',
        },
      ],
      security: [
        'Un utilisateur ne modifie que sa propre ligne `GroupMember` ; s’il n’est pas membre, 404.',
        'La sourdine des autres membres n’est jamais renvoyée au client.',
      ],
    },
    implementation: {
      overview: [
        'La règle « une sourdine échue ne compte plus » est appliquée à la lecture (`isMutedAt`), sans tâche de nettoyage. Le client masque annonce et son dans `useSocial` (`isMutedGroup`), grise la pastille (`UnreadBadge`) et affiche une icône (`ListRow`).',
      ],
      flow: [
        'L’utilisateur choisit une durée dans `GroupMuteView` ; le client envoie `PUT /groups/:groupId/mute`.',
        '`muteFor` calcule `mutedUntil` à l’heure du serveur ; la ligne `GroupMember` est mise à jour.',
        'À chaque message, `notifyMessage` émet `social:message` à tous puis retire de l’envoi push les membres en sourdine non mentionnés.',
        'Au lancement d’un appel, `notifyCall` ne fait sonner que les membres qui ne sont pas en sourdine.',
      ],
      decisions: [
        {
          choice: 'Durées toutes faites calculées par le serveur.',
          reason:
            'Un geste suffit, et l’horloge du téléphone ne peut pas fausser la fin.',
        },
        {
          choice: 'Les mentions et l’appel prévu passent malgré la sourdine.',
          reason:
            'La sourdine fait taire le bavardage, pas ce qui vous concerne personnellement.',
        },
        {
          choice: 'En cas d’erreur de lecture, personne n’est en sourdine.',
          reason:
            'Un message manqué est plus grave qu’une notification de trop.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/social/group-mute.ts',
          role: 'Durées, calcul et état de la sourdine.',
        },
        {
          repo: 'backend',
          path: 'src/social/groups.service.ts',
          role: '`setMute` et `mutedMemberIds`.',
        },
        {
          repo: 'backend',
          path: 'src/social/social.gateway.ts',
          role: 'Filtrage des notifications push et des sonneries.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/lib/group-mute.ts',
          role: 'Choix proposés et libellés.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/group-info/group-mute.tsx',
          role: 'Ligne et écran de la sourdine dans la fiche.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/hooks/use-social.ts',
          role: 'Pas d’annonce ni de son pour un groupe en sourdine.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/unread-badge.tsx',
          role: 'Pastille grisée.',
        },
      ],
    },
    related: [
      'ne-pas-deranger',
      'notifications-push',
      'compteur-non-lus',
      'mentions',
      'epingler-discussions',
    ],
  },
  {
    slug: 'presentation-groupe',
    title: 'Présentation écrite ou vocale d’un groupe',
    category: 'groups',
    summary:
      'Présenter un groupe en quelques mots ou de vive voix, pour que membres et invités sachent ce qu’il est avant de le rejoindre.',
    status: 'stable',
    since: '2026-12-03',
    audience: ['group-owner', 'user'],
    tags: ['groupe', 'présentation', 'description', 'vocal', 'invitation'],
    functional: {
      overview: [
        'À la création ou ensuite, le propriétaire peut présenter le groupe **par écrit** (300 caractères au plus) **ou de vive voix** (un vocal d’une seconde à une minute), l’un ou l’autre. La présentation s’affiche dans la fiche et dans les invitations : l’invité la lit ou l’écoute avant d’accepter.',
      ],
      rules: [
        'Une présentation est soit écrite, soit vocale, jamais les deux.',
        'Le texte tient en 300 caractères (`GROUP_DESCRIPTION_MAX_LENGTH`) ; vide, il n’y a pas de présentation.',
        'Le vocal dure de 1 à 60 secondes et doit être en WebM, Ogg ou MP4 (reconnu à sa signature).',
        'Seul le propriétaire modifie ou supprime la présentation (les deux champs à `null`).',
        'Remplacer un vocal efface l’ancien du disque ; le vocal reste disponible tant que le groupe existe.',
        'Sans présentation, rien ne s’affiche, sauf pour le propriétaire, invité à en ajouter une.',
      ],
      scenarios: [
        {
          title: 'Présenter le groupe de vive voix',
          steps: [
            'Le propriétaire ouvre la présentation dans la fiche et choisit le mode vocal.',
            'Il enregistre « Ici, on organise le foot du dimanche ! » puis valide.',
            'Les membres et les invités l’écoutent d’un geste.',
          ],
        },
      ],
      edgeCases: [
        'Vocal expiré entre l’envoi et l’enregistrement : « Ce vocal n’est plus disponible : enregistrez-le à nouveau ».',
        'Format non reconnu (ni WebM, ni Ogg, ni MP4, ni WAV) : « Format audio non pris en charge ».',
        'Échec de l’enregistrement en base : la copie du vocal est effacée, rien ne reste sur le disque.',
      ],
    },
    technical: {
      overview: [
        'Le vocal est d’abord envoyé comme pièce jointe (`POST /attachments`), puis `GroupVoicesService.adopt` le vérifie et le copie dans un stockage durable (`GROUP_VOICE_DIR`), car les pièces jointes expirent. Il est servi publiquement sous `/group-voices/:voice`, avec prise en charge des requêtes partielles (`Range`) pour Safari.',
      ],
      endpoints: [
        {
          method: 'PUT',
          path: '/groups/:groupId/description',
          description:
            '`{ description, voiceAttachmentId }` : remplace ou supprime la présentation ; propriétaire.',
        },
        {
          method: 'GET',
          path: '/group-voices/:voice',
          description:
            'Présentation vocale, publique par son nom aléatoire, mise en cache indéfiniment.',
        },
      ],
      socketEvents: [
        {
          name: 'social:changed',
          direction: 'server-to-client',
          description:
            'Mise à jour silencieuse : les membres voient aussitôt la nouvelle présentation.',
        },
      ],
      models: ['Group', 'GroupInvitation'],
      routes: ['/', '/groupes/[groupId]'],
      constants: [
        {
          name: 'GROUP_DESCRIPTION_MAX_LENGTH',
          value: '300',
          description: 'Longueur maximale du texte.',
        },
        {
          name: 'GROUP_VOICE_DESCRIPTION_MIN_MS',
          value: '1000',
          description: 'Durée minimale du vocal.',
        },
        {
          name: 'GROUP_VOICE_DESCRIPTION_MAX_MS',
          value: '60 * 1000',
          description: 'Durée maximale du vocal.',
        },
        {
          name: 'GROUP_VOICE_DIR',
          value: 'storage/group-voices (par défaut)',
          description: 'Dossier des vocaux durables des groupes.',
        },
      ],
      security: [
        'Le format audio est reconnu aux premiers octets du fichier, jamais au type annoncé ; le nom servi est validé par une expression stricte (UUID + extension) avant toute lecture disque.',
        'Le nom UUID sert de clé d’accès et n’est communiqué qu’aux membres et aux invités.',
        'Le rôle propriétaire est vérifié avant toute écriture sur le disque.',
      ],
    },
    implementation: {
      overview: [
        'Les colonnes `description`, `voiceDescription`, `voiceDescriptionMs` et `voiceDescriptionWaveform` sont ajoutées à `Group` ; le même stockage `GroupVoicesService` sert ensuite aux détails vocaux d’un appel prévu. Côté client, `GroupDescriptionFields` (création et modification) et `GroupAbout` (affichage) partagent la saisie « écrit ou vocal ».',
      ],
      flow: [
        'Le client envoie le vocal comme pièce jointe, puis `PUT /groups/:groupId/description` avec son identifiant.',
        'Le service vérifie le rôle, `adopt` contrôle durée et format et copie le fichier sous un nom UUID.',
        'Le groupe est mis à jour ; en cas d’échec la copie est effacée, sinon l’ancien vocal et la pièce jointe d’origine le sont.',
      ],
      decisions: [
        {
          choice: 'Copier le vocal hors des pièces jointes.',
          reason:
            'Les pièces jointes des conversations expirent ; une présentation doit durer autant que le groupe.',
        },
        {
          choice: 'L’écrit ou la voix, pas les deux.',
          reason:
            'Une seule présentation claire, et pas de contradiction entre deux versions.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/social/group-voices.service.ts',
          role: 'Adoption, stockage et suppression des vocaux de groupe.',
        },
        {
          repo: 'backend',
          path: 'src/social/group-voices.controller.ts',
          role: 'Lecture publique des vocaux, avec `Range`.',
        },
        {
          repo: 'backend',
          path: 'src/social/groups.service.ts',
          role: '`setDescription` et présentation à la création.',
        },
        {
          repo: 'backend',
          path: 'src/social/social.schemas.ts',
          role: 'Règle « écrit ou vocal, pas les deux ».',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/group-description-fields.tsx',
          role: 'Saisie de la présentation, écrite ou vocale.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/group-about.tsx',
          role: 'Affichage et écoute de la présentation.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/group-info/group-description.tsx',
          role: 'Modification par le propriétaire.',
        },
      ],
    },
    related: [
      'organisation-groupe',
      'invitations-groupe',
      'enregistrement-vocal',
      'evenements-groupe',
    ],
  },
];
