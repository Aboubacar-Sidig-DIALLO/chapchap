import type { FeatureDoc } from '../feature-catalog.types';

/** Messagerie (texte, pièces jointes, cycle de vie) et notifications. */
export const messagingFeatures: FeatureDoc[] = [
  // ───────────────────────────────────────────────────────────── Socle
  {
    slug: 'conversations-texte',
    title: 'Conversations privées et de groupe',
    category: 'messaging',
    summary:
      'Échanger en temps réel avec un ami ou dans un groupe : textes, photos et fichiers, avec accusés de réception et indicateurs d’activité.',
    status: 'stable',
    since: '2026-11-25',
    audience: ['user'],
    tags: [
      'chat',
      'temps réel',
      'socket.io',
      'pièces jointes',
      'photos',
      'fichiers',
      'accusés de lecture',
      'éphémère',
    ],
    functional: {
      overview: [
        'Chaque conversation est soit **privée** (entre deux amis), soit celle d’un **groupe**. On y envoie du texte, des photos et des fichiers, qui apparaissent instantanément chez tous les participants ayant la conversation ouverte ; les autres membres en sont prévenus sur leur accueil et par notification.',
        'L’application est **éphémère** : aucun message n’est écrit en base ni conservé sur l’appareil. Les messages vivent dans la mémoire du serveur, disparaissent une heure après avoir été vus, et un redémarrage du serveur les efface tous.',
      ],
      rules: [
        'Seuls deux amis (conversation privée) ou les membres d’un groupe peuvent ouvrir une conversation ; l’accès est vérifié à la connexion, puis les droits sont relus en base à chaque envoi.',
        'Un message contient au plus **2000 caractères** (espaces de début et de fin retirés) et au plus **10 pièces jointes** de **10 Mo** chacune ; un message vide est refusé.',
        'Une pièce jointe est d’abord téléversée seule (`POST /attachments`), avec une barre de progression, puis référencée par son identifiant dans le message ; une pièce jointe inconnue ou expirée fait refuser le message (« Pièce jointe introuvable ou expirée »).',
        'Les images (JPEG, PNG, GIF, WebP, AVIF) s’affichent et l’audio se lit dans la conversation ; tout autre fichier est proposé en téléchargement.',
        'L’auteur suit l’état de son message : « Envoi… », « Envoyé », « Distribué » (le navigateur d’un destinataire l’a reçu), puis « Vu par … ».',
        'Un message n’est compté comme lu que s’il est réellement à l’écran : onglet visible et liste défilée jusqu’en bas.',
        'Les participants voient qui écrit ou enregistre un vocal ; dans un groupe, qui a la conversation ouverte ; entre amis, la présence de l’ami (en ligne, ou vu à telle heure).',
        'Un utilisateur restreint (droit d’écrire retiré, ami bloqué, groupe verrouillé) ne peut plus envoyer ce que la restriction couvre, et son activité « écrit… » n’est pas annoncée aux autres.',
        'Une conversation garde au plus les **200** derniers messages en mémoire.',
        'Le champ de saisie partage sa rangée avec les boutons (joindre, photo, options, emoji, envoi) tant que le texte tient sur une ligne ; au-delà, il prend **toute la largeur** et les boutons glissent sur une rangée en dessous, sans colonnes vides. Il revient sur une rangée dès que le texte y tient de nouveau, ou une fois le message envoyé.',
      ],
      scenarios: [
        {
          title: 'Envoyer une photo avec un texte',
          steps: [
            'Ouvrir la conversation d’un ami depuis l’accueil.',
            'Joindre une photo (bouton ou glisser-déposer) : elle se téléverse avec une barre de progression.',
            'Écrire un texte et envoyer : la bulle apparaît aussitôt avec « Envoi… ».',
            'Le serveur confirme : « Envoyé », puis « Distribué » quand le navigateur de l’ami l’a reçu, puis « Vu » quand il l’a affiché à l’écran.',
          ],
        },
        {
          title: 'Coupure de connexion',
          steps: [
            'Le bandeau de connexion signale la coupure, puis la reconnexion en cours.',
            'Un message resté sans réponse du serveur au bout de 5 secondes passe en « Échec de l’envoi » et peut être renvoyé.',
            'À la reconnexion, l’historique est rechargé et fusionné avec les messages locaux non confirmés, sans doublon.',
          ],
        },
      ],
      edgeCases: [
        'Renvoi d’un message déjà reçu (même identifiant, réponse perdue) : le serveur le confirme tel quel au lieu de le dupliquer ; un identifiant déjà pris par un autre auteur est refusé.',
        'Amitié rompue ou groupe quitté : la connexion reçoit `conversation:closed` puis est fermée ; quand plus aucun membre n’y a accès (amis séparés, groupe supprimé), ses messages sont effacés.',
        'Un fichier téléversé mais jamais envoyé dans un message est supprimé au bout d’une heure.',
        'Au démarrage du serveur, les fichiers restés sur disque d’une session précédente sont supprimés comme orphelins.',
        'Un SVG, un HTML ou tout type hors de la liste `INLINE_TYPES` est toujours servi en téléchargement, jamais affiché.',
      ],
    },
    technical: {
      overview: [
        'Une connexion Socket.IO par conversation ouverte : le client passe la conversation voulue dans `handshake.auth.conversation`, et deux middlewares (`authenticateSocket`, puis `authorizeConversation`) vérifient la session Better Auth et l’accès. La connexion rejoint la salle de la conversation (`direct:<idA>:<idB>` ou `group:<groupId>`) et la salle personnelle de l’utilisateur.',
        'Les messages sont gardés par conversation dans un `ConversationStore`, en mémoire (`ChatService`). Les pièces jointes ont leurs métadonnées en mémoire (`AttachmentsService`) et leurs fichiers sur disque (`UPLOAD_DIR`), avec une durée de vie calée sur celle de leur message. Les membres absents sont prévenus par la passerelle sociale (espace de noms `social`) et par notification push.',
      ],
      endpoints: [
        {
          method: 'POST',
          path: '/attachments',
          description:
            'Téléverse un fichier (`multipart`, champ `file`), écrit directement sur disque sous un nom aléatoire ; accepte les métadonnées d’image (`width`, `height`, `color`) et de vocal (`durationMs`, `waveform`). Renvoie l’`Attachment`.',
        },
        {
          method: 'GET',
          path: '/attachments/:id',
          description:
            'Sert une pièce jointe (requêtes partielles `Range` acceptées, `?download` force le téléchargement) ; 404 une fois expirée ou scellée.',
        },
      ],
      socketEvents: [
        {
          name: 'message:send',
          direction: 'client-to-server',
          description:
            'Envoie un message (`id` généré par le client, `content`, `attachmentIds` et options) ; l’accusé renvoie la version du serveur ou l’erreur.',
        },
        {
          name: 'message:new',
          direction: 'server-to-client',
          description:
            'Nouveau message, diffusé à la salle de la conversation (sauf à l’émetteur, qui le reçoit dans l’accusé).',
        },
        {
          name: 'conversation:ready',
          direction: 'server-to-client',
          description:
            'Accès vérifié : titre, droits, rôle et membres de la conversation, juste avant `chat:history`.',
        },
        {
          name: 'chat:history',
          direction: 'server-to-client',
          description:
            'Historique tel que le voit l’utilisateur (sans les messages dont son heure est passée).',
        },
        {
          name: 'messages:delivered',
          direction: 'client-to-server',
          description:
            'Le navigateur a reçu tous les messages jusqu’à ce `seq` inclus.',
        },
        {
          name: 'messages:read',
          direction: 'client-to-server',
          description:
            'L’utilisateur a vu à l’écran tous les messages jusqu’à ce `seq` inclus.',
        },
        {
          name: 'receipts:update',
          direction: 'server-to-client',
          description:
            'Accusés de réception et de lecture (tous à la connexion, puis seulement ceux qui changent).',
        },
        {
          name: 'activity',
          direction: 'client-to-server',
          description:
            '`typing`, `recording` ou `null` ; relayé aux autres, sauf si l’utilisateur n’a pas le droit d’envoyer ce qu’il prépare.',
        },
        {
          name: 'users:online',
          direction: 'server-to-client',
          description:
            'Personnes qui ont la conversation ouverte (dédoublonnées entre onglets).',
        },
        {
          name: 'friend:presence',
          direction: 'server-to-client',
          description:
            'Conversation privée : présence de l’ami dans l’application.',
        },
        {
          name: 'conversation:closed',
          direction: 'server-to-client',
          description: 'Accès retiré : la connexion va être fermée.',
        },
        {
          name: 'social:message',
          direction: 'server-to-client',
          description:
            'Espace de noms `social` : un message est arrivé dans une conversation de l’utilisateur (sans son contenu).',
        },
      ],
      models: ['Friendship', 'UserBlock', 'Group', 'GroupMember'],
      routes: ['/', '/amis/[userId]', '/groupes/[groupId]'],
      constants: [
        {
          name: 'MAX_MESSAGE_LENGTH',
          value: '2000',
          description: 'Longueur maximale du texte d’un message (caractères).',
        },
        {
          name: 'MAX_ATTACHMENTS_PER_MESSAGE',
          value: '10',
          description: 'Pièces jointes au plus par message.',
        },
        {
          name: 'MAX_FILE_SIZE',
          value: '10 Mo (10 × 1024 × 1024 octets)',
          description: 'Taille maximale d’un fichier téléversé.',
        },
        {
          name: 'HISTORY_LIMIT',
          value: '200',
          description:
            'Messages gardés au plus par conversation (`conversation-store.ts`) ; le plus ancien sort au-delà.',
        },
        {
          name: 'ACK_TIMEOUT_MS',
          value: '5000 ms',
          description:
            'Client : délai au-delà duquel un envoi sans accusé passe en échec.',
        },
        {
          name: 'TYPING_IDLE_MS',
          value: '2500 ms',
          description:
            'Client : inactivité après laquelle la fin de frappe est signalée.',
        },
        {
          name: 'UPLOAD_DIR',
          value: '`uploads` (dossier courant) par défaut',
          description:
            'Variable d’environnement : dossier où sont écrits les fichiers.',
        },
      ],
      security: [
        'Connexion refusée sans session valide (`UNAUTHORIZED`) ou sans accès à la conversation demandée (`FORBIDDEN`, `BAD_REQUEST`) ; le client n’insiste pas après un refus d’accès.',
        'Droits relus en base à chaque envoi (`ConversationAccessService.rights`) : l’amitié, l’appartenance au groupe ou une restriction ont pu changer depuis la connexion.',
        'Auteur, horodatage et numéro d’ordre sont fixés par le serveur, jamais par le client.',
        'Fichiers stockés sous un UUID sans extension ; `X-Content-Type-Options: nosniff` ; seuls les types de `INLINE_TYPES` sont servis en ligne, le reste en `application/octet-stream` pour empêcher toute exécution de contenu actif.',
        '`GET /attachments/:id` est public (`@AllowAnonymous`) : l’UUID aléatoire sert de clé, les balises `<img>`/`<audio>` restent indépendantes du cookie, et la réponse ne se met en cache que pour le temps de vie restant du fichier.',
        'CORS limité à `CLIENT_ORIGIN`, avec cookies.',
      ],
    },
    implementation: {
      overview: [
        'Côté serveur, `ChatGateway` valide le brouillon avec `parseMessageDraft` (longueur, pièces jointes, options), relit les droits, puis confie le message au `ConversationStore`, qui lui attribue son `seq` et son compte à rebours. Le message est diffusé à la salle, et `notifyNewMessage` prévient les autres membres sur leur accueil et par push.',
        'Côté client, `useChat` ouvre la connexion, applique chaque événement à l’état React et gère l’envoi **optimiste** : le message s’affiche aussitôt avec un identifiant généré localement, puis la version du serveur le remplace.',
      ],
      flow: [
        'Le client téléverse chaque fichier avec `XMLHttpRequest` (seul moyen de suivre la progression) ; le serveur l’écrit sur disque et renvoie l’`Attachment`, avec dimensions et couleur dominante pour une image, durée et forme d’onde pour un vocal.',
        '`sendMessage` ajoute le message local en statut `sending`, puis `deliver` émet `message:send` avec un délai d’accusé de 5 s.',
        'Le serveur valide le brouillon, résout les pièces jointes (`AttachmentsService.resolve`), relit les droits, puis appelle `addMessage`, idempotent par identifiant.',
        'Il aligne la fin de vie des fichiers sur celle du message (`expireAt`), émet `message:new` à la salle et prévient les absents (`social:message` et push).',
        'Chez le destinataire, `message:new` est aussitôt accusé par `messages:delivered` ; quand la liste est en bas et l’onglet visible, `messages:read` fait avancer son curseur de lecture, rediffusé par `receipts:update`.',
        'Toutes les 60 s, un ménage retire les messages et fichiers expirés, puis les conversations vides où plus personne n’est connecté.',
      ],
      decisions: [
        {
          choice: 'Tout en mémoire, rien en base ni sur l’appareil.',
          reason:
            'C’est la promesse du produit, une messagerie de l’instant : un redémarrage efface tout, et c’est assumé. Les fichiers suivent la vie de leur message et ne lui survivent jamais.',
        },
        {
          choice:
            'Accusés de lecture sous forme de curseurs (`deliveredSeq`, `readSeq`).',
          reason:
            'Un seul objet par participant, quel que soit le nombre de messages ; les curseurs ne reculent jamais et un message lu est forcément reçu.',
        },
        {
          choice: 'Une connexion Socket.IO par conversation ouverte.',
          reason:
            'Tout ce qui s’y passe reste dans sa salle, et l’accès n’est vérifié qu’une fois à l’ouverture (puis relu à chaque action sensible) au lieu d’être filtré message par message.',
        },
        {
          choice: 'Envoi idempotent par identifiant généré côté client.',
          reason:
            'Un renvoi après un délai dépassé confirme le message existant au lieu d’en créer un doublon.',
        },
        {
          choice: 'Téléversement séparé de l’envoi.',
          reason:
            'Le message reste léger sur le socket, et le fichier est écrit en flux sur disque, sans passer par la mémoire.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/chat/chat.gateway.ts',
          role: 'Passerelle Socket.IO : connexion, envoi, accusés, activité.',
        },
        {
          repo: 'backend',
          path: 'src/chat/conversation-store.ts',
          role: 'Messages d’une conversation en mémoire, numéros d’ordre et accusés.',
        },
        {
          repo: 'backend',
          path: 'src/chat/message-draft.ts',
          role: 'Règles d’un message : longueur, pièces jointes, options compatibles.',
        },
        {
          repo: 'backend',
          path: 'src/attachments/attachments.controller.ts',
          role: 'Téléversement et service des fichiers (plages d’octets, téléchargement).',
        },
        {
          repo: 'backend',
          path: 'src/attachments/attachments.service.ts',
          role: 'Registre éphémère des pièces jointes et ménage du disque.',
        },
        {
          repo: 'backend',
          path: 'src/social/conversation-access.service.ts',
          role: 'Accès à une conversation et droits de chacun, relus en base.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/hooks/use-chat.ts',
          role: 'Connexion à la conversation, état des messages, envoi optimiste.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/chat-room.tsx',
          role: 'Écran d’une conversation.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/chat-composer.tsx',
          role: 'Saisie, pièces jointes et options du prochain envoi.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/lib/attachments.ts',
          role: 'Téléversement avec progression et adresses des pièces jointes.',
        },
      ],
    },
    related: [
      'suppression-apres-lecture',
      'modifier-supprimer-avant-lecture',
      'compteur-non-lus',
      'notifications-push',
      'repondre-message',
      'reactions-emojis',
      'enregistrement-vocal',
      'amis',
      'organisation-groupe',
      'moderation-groupe',
    ],
  },

  // ─────────────────────────────────────────── Modifier / retirer avant lecture
  {
    slug: 'modifier-supprimer-avant-lecture',
    title: 'Modifier ou retirer un message avant qu’il soit vu',
    category: 'messaging',
    summary:
      'Corriger son texte, retirer une pièce jointe ou retirer tout le message tant que personne d’autre ne l’a vu.',
    status: 'stable',
    since: '2026-11-27',
    audience: ['user'],
    tags: ['modifier', 'supprimer', 'retirer', 'corriger', 'édition'],
    functional: {
      overview: [
        'Tant qu’aucun autre participant n’a vu son message, l’auteur peut **corriger son texte**, **retirer une pièce jointe** ou **retirer le message entier**, qui disparaît alors chez tous sans laisser de trace. Dès qu’un destinataire l’a vu, le message est figé.',
        'À ne pas confondre avec la suppression par un modérateur de groupe, possible à tout moment et qui laisse la mention « supprimé par … ».',
      ],
      rules: [
        'Seul l’auteur peut modifier ou retirer son message.',
        'Un message est « vu » dès qu’un autre participant l’a affiché à l’écran (son curseur de lecture atteint le `seq` du message), a écouté le vocal même en partie, ou a ouvert la vue unique. Dans un groupe, un seul membre suffit.',
        'Modifier ne change que le texte (2000 caractères au plus) ; le message porte ensuite la date de modification (`editedAt`). Vider le texte n’est permis que s’il reste des pièces jointes.',
        'Un message à vue unique ou un tour de table ne se modifie pas ; un tour de table se retire en entier, jamais pièce par pièce.',
        'Retirer une pièce jointe qui était le dernier contenu du message revient à retirer le message.',
        'Un message retiré disparaît chez tous, ses fichiers sont effacés du disque aussitôt, et les pastilles de non-lus de ses destinataires le décomptent.',
        'Corriger un texte exige le droit d’écrire dans la conversation ; retirer reste permis même à un utilisateur restreint.',
        'Le serveur tranche au moment même de la demande ; l’interface masque déjà les actions dès qu’elle sait le message vu.',
      ],
      scenarios: [
        {
          title: 'Corriger une faute',
          steps: [
            'À la souris, survoler son message et cliquer ✏️ ; au doigt, appui long puis « Modifier ».',
            'L’éditeur prend la place de la bulle : Entrée enregistre (clavier physique), Échap annule.',
            'Tous les participants voient le texte corrigé.',
          ],
        },
        {
          title: 'Retirer un message envoyé par erreur',
          steps: [
            'Cliquer 🗑️ et confirmer.',
            'Le message disparaît chez tout le monde ; un destinataire absent ne le voit plus compté sur son accueil, et son annonce s’efface.',
          ],
        },
      ],
      edgeCases: [
        'Le destinataire voit le message pendant que l’auteur le corrige : la demande est refusée avec « Ce message a déjà été vu : il ne peut plus être modifié ni supprimé ».',
        'Message expiré, supprimé par un modérateur ou trace d’appel : « Ce message a déjà disparu ».',
        'Mentions : celles déjà posées restent valables tant que leur « @Nom » reste dans le texte corrigé ; les nouvelles sont vérifiées comme à l’envoi.',
        'Retirer le vocal d’un message qui garde d’autres contenus : les réactions posées sur des moments du vocal sont ramenées à une seule réaction par personne, sur le message.',
        'Un message à vue unique pas encore ouvert peut être retiré, mais pas modifié.',
      ],
    },
    technical: {
      overview: [
        'Trois événements Socket.IO avec accusé (`MessageActionAck`), traités par `ChatGateway` puis par `ConversationStore` (`editMessage`, `unsendMessage`, `removeAttachment`). Les trois partagent la garde `findChangeable` : message présent, ni supprimé ni trace d’appel, écrit par le demandeur, et pas `isSeenByOthers`.',
      ],
      endpoints: [],
      socketEvents: [
        {
          name: 'message:edit',
          direction: 'client-to-server',
          description:
            '`{ messageId, content, mentions }` : corrige le texte ; accusé `{ ok }` ou l’erreur.',
        },
        {
          name: 'message:unsend',
          direction: 'client-to-server',
          description:
            'Identifiant du message à retirer ; accusé `{ ok }` ou l’erreur.',
        },
        {
          name: 'message:remove-attachment',
          direction: 'client-to-server',
          description:
            '`{ messageId, attachmentId }` : retire une pièce jointe.',
        },
        {
          name: 'message:updated',
          direction: 'server-to-client',
          description:
            'Message corrigé ou allégé d’une pièce jointe, diffusé à toute la salle.',
        },
        {
          name: 'message:unsent',
          direction: 'server-to-client',
          description: '`{ messageId }` : le message disparaît partout.',
        },
        {
          name: 'social:message-removed',
          direction: 'server-to-client',
          description:
            'Espace de noms `social` : le message annoncé n’est plus à lire, la pastille le décompte.',
        },
      ],
      models: [],
      routes: ['/amis/[userId]', '/groupes/[groupId]'],
      constants: [
        {
          name: 'MAX_MESSAGE_LENGTH',
          value: '2000',
          description: 'Longueur maximale du texte corrigé.',
        },
      ],
      security: [
        'L’auteur est vérifié par le serveur (`Vous ne pouvez changer que vos propres messages`), jamais déduit du client.',
        'Accès à la conversation et droit d’écrire relus en base avant chaque changement (`authorError`).',
        'La règle « déjà vu » est évaluée côté serveur au moment de la demande ; le calcul du client ne sert qu’à l’affichage.',
        'Les fichiers d’un message retiré sont effacés du disque immédiatement (`AttachmentsService.discard`).',
      ],
    },
    implementation: {
      overview: [
        'Côté client, `useMessageActions` calcule les actions permises avec la même règle `isSeenByOthers` que le serveur, d’après les accusés reçus. `ReactableMessage` les présente à part des réactions : boutons au survol à la souris, carte d’actions à l’appui long au doigt ; `MessageEditor` remplace la bulle pendant la correction.',
      ],
      flow: [
        '`editMessage` émet `message:edit` avec les membres mentionnés dans le texte corrigé.',
        'Le serveur retire les espaces, contrôle la longueur, vérifie l’accès et le droit d’écrire, puis revalide les mentions (anciennes et nouvelles) avec `parseMentions`.',
        '`ConversationStore.editMessage` applique la correction ; si le texte a changé, `message:updated` part vers toute la salle, auteur compris.',
        'Pour un retrait, `unsendMessage` retire le message et ce que le serveur gardait pour lui, `discard` efface ses fichiers, puis `message:unsent` part vers la salle.',
        '`notifyRemoved` envoie `social:message-removed` aux destinataires : leur accueil retire le message de ses non-lus et efface son annonce. De même, lire une conversation envoie `social:messages-read` à tous les écrans du lecteur : ses non-lus suivent sur ses autres appareils et onglets.',
      ],
      decisions: [
        {
          choice: 'La première vue par un autre participant comme frontière.',
          reason:
            'Tant que personne n’a rien lu, corriger ou retirer ne trompe personne ; après, le message appartient à l’échange.',
        },
        {
          choice: 'Retrait sans trace, contrairement à la modération.',
          reason:
            'Rien n’a été vu, il n’y a donc rien à signaler ; la modération, elle, laisse une mention parce que le message a pu être lu.',
        },
        {
          choice: 'Pas d’affichage optimiste pour ces actions.',
          reason:
            'Le serveur peut refuser au dernier moment (message vu entre-temps) : le changement ne s’affiche qu’à sa diffusion, et l’accusé ne sert qu’à afficher une erreur.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/chat/conversation-store.ts',
          role: '`editMessage`, `unsendMessage`, `removeAttachment` et la règle `isSeenByOthers`.',
        },
        {
          repo: 'backend',
          path: 'src/chat/chat.gateway.ts',
          role: 'Événements `message:edit`, `message:unsend`, `message:remove-attachment` et décompte des non-lus.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/message-actions.tsx',
          role: '`useMessageActions` : actions permises sur un message.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/message-reactions.tsx',
          role: '`ReactableMessage` : boutons au survol et appui long.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/message-menu.tsx',
          role: 'Carte des actions (modifier, retirer une pièce jointe, supprimer).',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/message-editor.tsx',
          role: 'Édition du texte à la place de la bulle.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/lib/receipts.ts',
          role: '`isSeenByOthers`, miroir de la règle du serveur.',
        },
      ],
    },
    related: [
      'conversations-texte',
      'compteur-non-lus',
      'moderation-groupe',
      'complement-vocal-10s',
      'vue-unique',
      'mentions',
    ],
  },

  // ─────────────────────────────────────────────────────────── Répondre
  {
    slug: 'repondre-message',
    title: 'Répondre à un message précis',
    category: 'messaging',
    summary:
      'Répondre à un message, ou à un passage précis d’un vocal, avec une citation qui ramène à l’original.',
    status: 'stable',
    since: '2026-11-27',
    audience: ['user'],
    tags: ['réponse', 'citation', 'reply', 'moment', 'vocal'],
    functional: {
      overview: [
        'Une réponse affiche au-dessus d’elle une **citation** du message d’origine (auteur et aperçu) ; un appui sur la citation fait défiler jusqu’au message cité, qui brille un instant.',
        'Sur un vocal, on peut citer un **moment** précis (« à 0:42 ») : la citation montre une mini forme d’onde marquée à cet instant, et l’appui lance l’écoute à partir de là.',
      ],
      rules: [
        'Une réponse porte une **référence** au message cité (`replyTo.messageId`), jamais une copie : chacun le retrouve dans sa propre conversation.',
        'Le message cité doit encore exister, sans être supprimé ni être une trace d’appel ; sinon l’envoi est refusé (« Le message auquel vous répondez n’est plus disponible »).',
        'Un moment (`atMs`) est un entier entre 0 et la durée du vocal cité. Un vocal à vue unique n’a pas de moments, ni un vocal à écouter ensemble pas encore lancé (son fichier n’est pas encore dans le message).',
        'Un tour de table ne se cite pas : on y répond par son propre bouton « Répondre ».',
        'Si le message cité disparaît ensuite (expiré, retiré, supprimé), la citation n’en garde que la mention, jamais le contenu.',
        'Un message à vue unique peut être cité : la citation ne dit que son genre (« Photo · vue unique »).',
        'Quand un envoi part en plusieurs messages (vue unique armée sur un texte et des fichiers), la référence n’accompagne que le premier.',
      ],
      scenarios: [
        {
          title: 'Répondre à un passage d’un vocal',
          steps: [
            'Écouter un vocal et le mettre en pause à 0:42 (ou toucher l’onde à cet endroit).',
            'Toucher la flèche « Répondre » à côté du message : la barre au-dessus de la saisie affiche la citation et la pastille « 0:42 ».',
            'Toucher la pastille pour élargir la citation au vocal entier, ou ✕ pour abandonner la réponse.',
            'Envoyer : la réponse s’affiche avec sa citation ; un appui ramène au vocal et l’écoute à partir de 0:42.',
          ],
        },
      ],
      edgeCases: [
        'Le message cité expire entre la préparation et l’envoi : le serveur refuse, la réponse passe en échec avec la raison.',
        'Moment hors du vocal : refusé (« Ce moment n’existe pas dans le vocal »).',
        'Citer un tour de table : refusé (« Un tour de table se répond avec son bouton « Répondre » »).',
        'Message cité qui n’est plus à l’écran : la citation reste, mais le saut vers lui n’a pas lieu.',
      ],
    },
    technical: {
      overview: [
        'La réponse est un champ du message (`ReplyRef` : `messageId` et `atMs` facultatif) envoyé avec `message:send`. Le serveur la vérifie avec `parseReplyTo` contre le `ConversationStore` de la conversation ; le client la prépare dans un contexte partagé entre la liste et la saisie (`ReplyProvider`).',
      ],
      endpoints: [],
      socketEvents: [
        {
          name: 'message:send',
          direction: 'client-to-server',
          description:
            'Champ `replyTo: { messageId, atMs? }`, vérifié par le serveur.',
        },
      ],
      models: [],
      routes: ['/amis/[userId]', '/groupes/[groupId]'],
      constants: [
        {
          name: 'MINI_WAVEFORM_BARS',
          value: '20',
          description:
            'Client : barres de la mini forme d’onde d’une citation.',
        },
      ],
      security: [
        'Le message cité est cherché dans la conversation de la connexion : impossible de citer, ni de faire fuiter, un message d’une autre conversation.',
        'Seule une référence est stockée : un message retiré ou supprimé ne réapparaît jamais à travers ses réponses.',
      ],
    },
    implementation: {
      overview: [
        '`replies.ts` existe des deux côtés avec les mêmes règles : `voiceDurationOf`/`voiceOf` (le vocal qu’on peut citer), `isMomentOf` (instant valide), et côté client `describeQuote` qui décrit le message cité (texte, vocal, photo, fichier, vue unique, ou disparu).',
      ],
      flow: [
        '`ReplyButton` prépare la réponse ; sur un vocal entamé (onde touchée, ou pause), il cite le moment courant.',
        '`ReplyDraftBar` affiche la réponse en préparation au-dessus de la saisie ; à la souris et au clavier, le champ texte prend aussitôt le focus.',
        'À l’envoi, `chat-composer.tsx` joint `replyTo` au premier message de l’envoi, puis referme la réponse.',
        'Le serveur appelle `parseReplyTo` avant d’ajouter le message ; un refus revient dans l’accusé.',
        '`ReplyQuote` affiche la citation ; un appui fait défiler jusqu’au message (`messageElementId`) et le fait briller (`data-flash`).',
      ],
      decisions: [
        {
          choice: 'Une référence plutôt qu’une copie du message cité.',
          reason:
            'Cohérent avec l’éphémère : ce qui a disparu ne survit pas dans ses réponses.',
        },
        {
          choice: 'Pouvoir citer un moment d’un vocal.',
          reason:
            'Sur un long vocal, répondre à un passage précis évite de tout réécouter pour comprendre la réponse.',
        },
        {
          choice: 'Au doigt, la voix reste au premier plan.',
          reason:
            'Sur écran tactile, préparer une réponse n’ouvre pas le clavier : on maintient l’orbe pour répondre en vocal.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/chat/replies.ts',
          role: '`parseReplyTo` et validation des moments.',
        },
        {
          repo: 'backend',
          path: 'src/chat/chat.gateway.ts',
          role: 'Vérifie la réponse à l’envoi.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/lib/replies.ts',
          role: 'Aperçu d’une citation, saut et mise en lumière du message cité.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/reply-provider.tsx',
          role: 'Réponse en préparation, partagée par la liste et la saisie.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/reply-button.tsx',
          role: 'Flèche « Répondre », avec le moment courant d’un vocal.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/reply-quote.tsx',
          role: 'Citation au-dessus d’une réponse et barre de réponse en préparation.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/chat-composer.tsx',
          role: 'Joint la réponse au premier message envoyé.',
        },
      ],
    },
    related: [
      'conversations-texte',
      'reactions-emojis',
      'enregistrement-vocal',
      'table-ronde',
      'vue-unique',
    ],
  },

  // ─────────────────────────────────────────────────────────── Réactions
  {
    slug: 'reactions-emojis',
    title: 'Réactions emoji',
    category: 'messaging',
    summary:
      'Réagir d’un emoji à un message reçu et, sur un vocal, à plusieurs moments précis ; jamais à ses propres messages.',
    status: 'stable',
    since: '2026-11-25',
    audience: ['user'],
    tags: ['réactions', 'emoji', 'moments', 'vocal'],
    functional: {
      overview: [
        'Un destinataire réagit à un message d’un emoji. Sur un vocal, il peut aussi réagir à des **moments** précis (« 🔥 à 0:42 »), en plus de sa réaction au message entier.',
        'Depuis le 2026-12-01, on peut réagir à plusieurs endroits d’un vocal, et l’auteur ne peut plus réagir à ses propres messages.',
      ],
      rules: [
        'Seuls les destinataires réagissent : l’auteur voit les réactions sans pouvoir réagir à ses propres messages (contrôlé par le client et par le serveur).',
        'Sur tout le message : une réaction par participant ; en choisir une autre la remplace, toucher la même la retire.',
        'Sur un vocal : une réaction par moment, jusqu’à **12 moments** par participant et par vocal ; elles coexistent avec la réaction au message entier.',
        'Le serveur accepte six emojis : ❤️ 😂 🔥 👏 😮 🙏.',
        'Pas de réaction sur un message supprimé par un modérateur, ni dans une conversation coupée (ami bloqué, groupe verrouillé).',
        'Les réactions s’affichent sous la bulle, regroupées par emoji, les plus partagées d’abord, avec qui et où (« Léa à 0:12, 0:42 »).',
        'Si le vocal est retiré du message, les réactions de moments sont ramenées à une seule réaction par personne sur le message (la sienne s’il en avait une, sinon la dernière posée).',
      ],
      scenarios: [
        {
          title: 'Réagir à un message',
          steps: [
            'À la souris, survoler le message et cliquer 😊 ; au doigt, appui long : la barre de réactions s’ouvre au-dessus du message.',
            'Choisir un emoji : il apparaît aussitôt sous la bulle, puis chez tous les participants.',
            'Toucher à nouveau le même emoji pour retirer sa réaction.',
          ],
        },
        {
          title: 'Réagir à un passage d’un vocal',
          steps: [
            'Pendant l’écoute d’un vocal reçu, réagir au moment voulu.',
            'La réaction est rattachée à cet instant du vocal ; on peut en poser d’autres à d’autres moments.',
          ],
        },
      ],
      edgeCases: [
        'Un emoji choisi dans le sélecteur « + » hors des six raccourcis s’affiche chez soi, mais le serveur l’ignore sans réponse : il n’est pas diffusé aux autres.',
        'Au-delà de 12 moments sur un même vocal, la nouvelle réaction est ignorée.',
        'Un vocal à vue unique n’a pas de moments : seule la réaction au message entier est possible.',
        'Réagir à son propre message (client modifié) : ignoré par le serveur.',
      ],
    },
    technical: {
      overview: [
        'Les réactions sont une liste (`Reaction[]`, chacune `user`, `emoji`, `atMs?`) portée par le message en mémoire. `message:react` est sans accusé : la liste complète mise à jour est rediffusée par `message:reactions` et fait foi.',
      ],
      endpoints: [],
      socketEvents: [
        {
          name: 'message:react',
          direction: 'client-to-server',
          description:
            '`{ messageId, emoji | null, atMs? }` : pose, remplace ou retire (`null`) une réaction, sur le message ou sur un moment.',
        },
        {
          name: 'message:reactions',
          direction: 'server-to-client',
          description:
            '`{ messageId, reactions }` : la liste à jour, diffusée à toute la salle.',
        },
      ],
      models: [],
      routes: ['/amis/[userId]', '/groupes/[groupId]'],
      constants: [
        {
          name: 'REACTION_EMOJIS',
          value: '❤️ 😂 🔥 👏 😮 🙏',
          description:
            'Emojis acceptés par le serveur ; raccourcis proposés par le client.',
        },
        {
          name: 'MAX_MOMENT_REACTIONS',
          value: '12',
          description: 'Moments au plus par participant sur un même vocal.',
        },
        {
          name: 'MAX_REACTION_EMOJI_LENGTH',
          value: '32',
          description:
            'Client : longueur maximale d’un emoji libre (séquences ZWJ comprises).',
        },
      ],
      security: [
        '`canReact` côté serveur : pas l’auteur, pas un message supprimé.',
        'Emoji vérifié par `isReactionEmoji` (un seul emoji Unicode, drapeaux et touches compris, même règle que le client) ; moment vérifié par `isMomentOf` contre la durée réelle du vocal.',
        'Conversation coupée (`isCutOff`) : la réaction est ignorée.',
      ],
    },
    implementation: {
      overview: [
        'Les règles vivent dans deux fichiers jumeaux, `reactions.ts` côté serveur et côté client (`applyReaction`, `canReact`), pour que l’affichage optimiste du client soit exactement ce que le serveur appliquera.',
      ],
      flow: [
        '`toggleReaction` (client) vérifie `canReact`, calcule la nouvelle liste avec `applyReaction`, l’affiche aussitôt, puis émet `message:react`.',
        'Le serveur valide l’identifiant, l’emoji, le type de `atMs` et l’absence de coupure, puis `ConversationStore.setReaction` applique la même règle.',
        'Si quelque chose a changé, `message:reactions` diffuse la liste complète, qui remplace celle de chaque client.',
        '`ReactableMessage` et `ReactionBar` présentent les raccourcis, `ReactionMorePicker` le sélecteur complet ; les pastilles sous la bulle regroupent par emoji.',
      ],
      decisions: [
        {
          choice: 'Réactions réservées aux destinataires.',
          reason:
            'Règle produit du 2026-12-01 : une réaction est un retour de celui qui reçoit ; elle est appliquée des deux côtés.',
        },
        {
          choice: 'Plafond de 12 moments par vocal et par participant.',
          reason:
            'Assez pour annoter un long vocal, pas de quoi le noyer ni saturer la diffusion (commentaire de `chat.constants.ts`).',
        },
        {
          choice: 'Diffusion de la liste complète plutôt que d’un delta.',
          reason:
            'Chaque client se recale sur l’état du serveur, même après un affichage optimiste divergent.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/chat/reactions.ts',
          role: 'Règles : qui réagit, une par place, plafond de moments.',
        },
        {
          repo: 'backend',
          path: 'src/chat/chat.constants.ts',
          role: '`REACTION_EMOJIS`, `MAX_MOMENT_REACTIONS`.',
        },
        {
          repo: 'backend',
          path: 'src/chat/conversation-store.ts',
          role: '`setReaction`, et `withoutMoments` au retrait d’un vocal.',
        },
        {
          repo: 'backend',
          path: 'src/chat/chat.gateway.ts',
          role: 'Événement `message:react`.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/lib/reactions.ts',
          role: 'Mêmes règles, pour l’affichage optimiste.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/lib/config.ts',
          role: 'Raccourcis et validation d’un emoji libre.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/message-reactions.tsx',
          role: 'Barre de réactions, appui long et pastilles sous la bulle.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/reaction-more-picker.tsx',
          role: 'Sélecteur d’emoji complet (« + »).',
        },
      ],
    },
    related: [
      'conversations-texte',
      'repondre-message',
      'enregistrement-vocal',
      'ecouter-ensemble',
    ],
  },

  // ─────────────────────────────────────────────────────────── Vue unique
  {
    slug: 'vue-unique',
    title: 'Lecture, écoute ou vue unique',
    category: 'messaging',
    summary:
      'Envoyer un texte, un vocal, une photo, une vidéo ou un fichier que chaque destinataire n’ouvre qu’une fois.',
    status: 'beta',
    since: '2026-11-27',
    audience: ['user'],
    tags: [
      'vue unique',
      'lecture unique',
      'écoute unique',
      'éphémère',
      'confidentialité',
      'photo',
      'vocal',
    ],
    functional: {
      overview: [
        'Un contenu que chaque destinataire ne peut ouvrir qu’**une seule fois**. Son nom suit le geste qu’il limite : **lecture unique** pour un texte (depuis le 2026-12-04), **écoute unique** pour un vocal, **vue unique** pour une photo ou une vidéo, **ouverture unique** pour un fichier.',
        'Le contenu ne circule jamais avec le message : la conversation n’en montre que l’annonce (« Vocal · 0:12 »). La restriction ne vaut que pour les destinataires : depuis le 2026-12-04, l’auteur rouvre son propre contenu autant qu’il veut, sans que cela compte comme une ouverture.',
      ],
      rules: [
        'Un message à vue unique contient un texte seul **ou** des pièces jointes seules ; avec la vue unique armée, un texte accompagné de fichiers part en deux messages à vue unique.',
        'La vue unique exclut « important » et « écouter ensemble » ; un message à vue unique ne se modifie pas.',
        'Chaque destinataire (membre au moment de l’envoi, hors auteur) l’ouvre une fois ; tous les participants voient ensuite qu’il l’a ouvert (« Photo vue »).',
        'Un membre arrivé dans le groupe après l’envoi ne peut pas l’ouvrir.',
        'Un texte ouvert se lit dans sa bulle, sans sélection ni copie, tant qu’on reste dans la conversation ; la quitter l’efface.',
        'Les fichiers s’ouvrent dans une visionneuse plein écran (comme des « stories »), aux commandes de l’application, sans menu « Enregistrer » ; rien n’est gardé hors mémoire.',
        'Un vocal à écoute unique n’a pas de moments (ni réponse ni réaction à un passage) et n’entre pas dans la file d’écoute de l’accueil.',
        'La notification ne dit que le genre : « 💬 Message à lecture unique », « 🎙️ Vocal à écoute unique », « 📷 Photo à vue unique », « 🎬 Vidéo à vue unique », « 📎 Fichier à ouverture unique ».',
      ],
      scenarios: [
        {
          title: 'Envoyer une photo à vue unique',
          steps: [
            'Joindre une photo, ouvrir les options d’envoi et armer « Vue unique » : la pastille armée reste visible au-dessus de la saisie.',
            'Envoyer : la conversation montre une carte « Photo · vue unique », jamais la photo.',
            'Quand l’ami l’ouvre, la carte de l’auteur indique qu’il l’a vue ; l’auteur peut toujours la rouvrir.',
          ],
        },
        {
          title: 'Recevoir un texte à lecture unique',
          steps: [
            'Toucher la carte « Message à lecture unique » : le texte sort du flou dans sa bulle.',
            'Le lire ; quitter la conversation l’efface, et il ne pourra plus être rouvert.',
          ],
        },
      ],
      edgeCases: [
        'Seconde ouverture par un destinataire : « Déjà ouvert : il ne s’ouvre qu’une fois ».',
        'Fermer la visionneuse pendant le téléchargement l’interrompt, mais l’ouverture est déjà comptée (le serveur l’enregistre en remettant le lien).',
        'Le lien de téléchargement remis à l’ouverture ne vaut qu’une minute.',
        'Un message à vue unique pas encore ouvert peut être retiré par son auteur ; supprimé par un modérateur, son contenu est effacé.',
        'Membre arrivé après l’envoi : « Envoyé avant votre arrivée : il ne vous est pas destiné ».',
      ],
    },
    technical: {
      overview: [
        'À l’envoi, `ConversationStore.addMessage` garde le vrai texte ou les vraies pièces jointes dans `viewOnceSecrets` et diffuse le message avec `content` et `attachments` vides et `viewOnce.items` (le genre de chaque contenu, la durée d’un vocal). Les fichiers sont **scellés** (`AttachmentsService.seal`) : leur adresse publique ne les sert plus.',
        'À l’ouverture, le serveur renvoie le texte dans l’accusé, ou, par fichier, un **ticket** aléatoire (32 octets, lié à l’utilisateur, valable 60 s) à présenter sur `GET /attachments/once/:ticket`.',
      ],
      endpoints: [
        {
          method: 'GET',
          path: '/attachments/once/:ticket',
          description:
            'Remet une pièce jointe à vue unique à celui qui vient de l’ouvrir (session exigée), en `application/octet-stream`, `Cache-Control: no-store`.',
        },
      ],
      socketEvents: [
        {
          name: 'message:send',
          direction: 'client-to-server',
          description:
            'Champ `viewOnce: true` (un texte seul, ou des pièces jointes seules).',
        },
        {
          name: 'view-once:open',
          direction: 'client-to-server',
          description:
            'Identifiant du message ; accusé `{ ok, text? , files }` (fichiers : nom, type, adresse `/attachments/once/<ticket>`, métadonnées d’un vocal).',
        },
        {
          name: 'view-once:opened',
          direction: 'server-to-client',
          description:
            '`{ messageId, user }` : un destinataire l’a ouvert (jamais émis quand l’auteur rouvre le sien).',
        },
      ],
      models: [],
      routes: ['/amis/[userId]', '/groupes/[groupId]'],
      constants: [
        {
          name: 'VIEW_ONCE_TICKET_TTL_MS',
          value: '60000 ms (1 min)',
          description: 'Validité d’un ticket de téléchargement.',
        },
        {
          name: 'PLAYABLE_VIDEO_TYPES',
          value: 'video/mp4, video/webm, video/ogg, video/quicktime',
          description:
            'Vidéos lues dans la visionneuse ; les autres sont des fichiers.',
        },
        {
          name: 'VIEWER_EXIT_GRACE_MS',
          value: '1500 ms',
          description:
            'Client : délai maximal entre la fermeture de la visionneuse et l’oubli de son contenu.',
        },
      ],
      security: [
        'Le contenu n’est jamais diffusé : même un client modifié ne reçoit que l’annonce tant qu’il n’a pas ouvert le message.',
        'Fichiers scellés : `findPublic` ne les sert plus, et `resolve` refuse de les rattacher à un autre message.',
        'Ticket aléatoire lié à l’utilisateur (vérifié avec sa session au téléchargement), valable une minute, servi en téléchargement sans cache.',
        'Ouverture réservée aux destinataires à l’envoi, une fois chacun ; l’auteur l’ouvre sans limite mais sans être compté.',
      ],
    },
    implementation: {
      overview: [
        '`view-once.ts` existe des deux côtés : `viewOnceKind` et `viewOnceItems` décrivent un contenu sans le dévoiler. Le client y ajoute les libellés selon le geste (`VIEW_ONCE_MODES` : lire, écouter, voir, ouvrir), repris à l’identique par les notifications du serveur.',
        '`ViewOnceMessage` affiche la carte ; `ViewOnceViewer` et `ViewOnceStage` présentent photo, vidéo, vocal ou fichier sans les commandes du navigateur.',
      ],
      flow: [
        'Le client envoie `message:send` avec `viewOnce: true` ; `parseMessageDraft` refuse un texte accompagné de pièces jointes.',
        '`addMessage` met le contenu de côté dans `viewOnceSecrets` (avec la liste des destinataires), le gateway scelle les fichiers et diffuse l’annonce.',
        'Le destinataire émet `view-once:open` ; `openViewOnce` vérifie qu’il est destinataire et ne l’a pas encore ouvert, l’inscrit dans `openedBy`, et le gateway émet `view-once:opened` à la salle.',
        'L’accusé apporte le texte (gardé dans `revealedTexts`, en mémoire, jusqu’à la sortie de la conversation) ou des tickets ; la visionneuse télécharge chaque fichier et ne le garde qu’en mémoire.',
        'Le contenu vit aussi longtemps que le message : `forgetSecrets` l’oublie à son expiration ou à son retrait, et ses fichiers suivent sa fin de vie.',
      ],
      decisions: [
        {
          choice: 'Annoncer sans transmettre le contenu.',
          reason:
            'La limite d’une ouverture ne tient que si le contenu n’est jamais déjà chez le client ; le serveur ne le remet qu’à l’ouverture.',
        },
        {
          choice: 'Ticket court et nominatif plutôt qu’adresse publique.',
          reason:
            'L’adresse d’une pièce jointe ordinaire est publique (clé UUID) ; pour la vue unique, le lien doit ne servir qu’à celui qui ouvre, le temps de télécharger.',
        },
        {
          choice: 'Restriction pour les seuls destinataires.',
          reason:
            'Commit du 2026-12-04 : l’auteur doit pouvoir revoir ce qu’il a envoyé ; ses ouvertures ne sont ni comptées ni annoncées.',
        },
        {
          choice: 'Nommer la vue unique selon ce qu’elle limite.',
          reason:
            'Refacto du 2026-12-04 : on lit un texte, on écoute un vocal, on voit une photo ; « vue unique » pour un vocal prêtait à confusion.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/chat/view-once.ts',
          role: 'Genre et annonce publique d’un contenu ; durée des tickets.',
        },
        {
          repo: 'backend',
          path: 'src/chat/conversation-store.ts',
          role: '`viewOnceSecrets` et `openViewOnce`.',
        },
        {
          repo: 'backend',
          path: 'src/chat/chat.gateway.ts',
          role: 'Scellement à l’envoi et événement `view-once:open`.',
        },
        {
          repo: 'backend',
          path: 'src/attachments/attachments.service.ts',
          role: '`seal`, `issueTicket`, `redeem`.',
        },
        {
          repo: 'backend',
          path: 'src/attachments/attachments.controller.ts',
          role: 'Route `GET /attachments/once/:ticket`.',
        },
        {
          repo: 'backend',
          path: 'src/chat/message-draft.ts',
          role: 'Texte ou pièces jointes, et options incompatibles.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/lib/view-once.ts',
          role: 'Annonces, libellés selon le geste.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/view-once-message.tsx',
          role: 'Carte dans la conversation, texte dévoilé sur place.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/view-once-viewer.tsx',
          role: 'Visionneuse plein écran.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/view-once-stages.tsx',
          role: 'Affichage d’une photo, d’une vidéo, d’un vocal ou d’un fichier.',
        },
      ],
    },
    related: [
      'conversations-texte',
      'message-important',
      'modifier-supprimer-avant-lecture',
      'notifications-push',
      'enregistrement-vocal',
      'suppression-apres-lecture',
    ],
  },

  // ─────────────────────────────────────────────────────── Message important
  {
    slug: 'message-important',
    title: 'Message important',
    category: 'messaging',
    summary:
      'Marquer un texte ou un vocal comme important : il se distingue dans la conversation et un vocal passe en tête de l’écoute.',
    status: 'stable',
    since: '2026-11-30',
    audience: ['user'],
    tags: ['important', 'priorité', 'mise en avant'],
    functional: {
      overview: [
        'Avant d’envoyer, l’auteur arme l’option **Important** (« Mis en avant pour tous »). Le message porte alors un badge « ! Important » ; un vocal important passe avant les autres dans la lecture enchaînée et dans la file d’écoute de l’accueil, et sa notification le dit.',
      ],
      rules: [
        'Seul un message contenant un texte ou un vocal peut être important ; une photo ou un fichier seuls ne le peuvent pas.',
        'Important et vue unique s’excluent ; un tour de table ne peut pas être marqué important.',
        'Le badge combine un signe « ! » et le mot « Important », avec la couleur `priority` : jamais la couleur seule.',
        'Les vocaux importants non écoutés sont lus en premier (« Écouter les 3 vocaux non écoutés à la suite, dont 1 important en premier ») ; sur l’accueil, la file d’écoute les place en tête.',
        'La notification l’annonce : « ❗ Message important » ou « ❗ Vocal important · 0:42 ».',
        'Il ne traverse ni les heures calmes (notification silencieuse) ni la sourdine d’un groupe.',
        'L’option se désarme une fois le message parti ; elle est conservée pour un envoi programmé.',
      ],
      scenarios: [
        {
          title: 'Envoyer un vocal important',
          steps: [
            'Ouvrir les options d’envoi et choisir « Important » : une pastille armée apparaît au-dessus de la saisie et de l’orbe.',
            'Enregistrer et envoyer le vocal : il s’affiche avec le badge « ! Important ».',
            'Le destinataire reçoit « ❗ Vocal important · 0:42 » et, en lançant l’écoute enchaînée, l’entend en premier.',
          ],
        },
      ],
      edgeCases: [
        'Important demandé sur une photo seule ou avec la vue unique (client modifié) : refusé (« Seuls un texte ou un vocal (hors vue unique) peuvent être marqués importants »).',
        'Armer la vue unique désarme « Important », et inversement.',
        'Texte accompagné de photos : la notification annonce un message important plutôt que les photos.',
      ],
    },
    technical: {
      overview: [
        'Un simple drapeau `important: true` sur le message, validé par `parseMessageDraft` (règles communes à l’envoi immédiat et programmé). Il est lu par `messagePreview` pour la notification, par la file d’écoute de l’accueil (`listen-queue.ts`) et, côté client, par la lecture enchaînée.',
      ],
      endpoints: [],
      socketEvents: [
        {
          name: 'message:send',
          direction: 'client-to-server',
          description: 'Champ `important: true`, vérifié par le serveur.',
        },
      ],
      models: [],
      routes: ['/', '/amis/[userId]', '/groupes/[groupId]'],
      constants: [],
      security: [
        'Validé côté serveur : le client ne peut marquer important qu’un texte ou un vocal hors vue unique.',
        'La notification reste sans contenu : seul le genre et la mention « important » sont transmis.',
      ],
    },
    implementation: {
      overview: [
        'Le compositeur gère les options du prochain envoi (`ComposerOptions`, `ArmedSendOptions`) et leurs exclusions ; `ImportantBadge` et `ImportantMark` (`important-flag.tsx`) l’affichent ; `voice-playback.tsx` trie la file de lecture.',
      ],
      flow: [
        'Le compositeur n’applique « important » qu’à un envoi contenant du texte ou un vocal, jamais à une vue unique.',
        '`parseMessageDraft` revérifie la règle ; le gateway ajoute `important: true` au message.',
        '`messagePreview` produit l’annonce « important » pour la notification.',
        'Côté client, la lecture enchaînée place les vocaux importants non écoutés avant les autres, chacun dans l’ordre d’arrivée ; côté serveur, la file de l’accueil fait de même.',
      ],
      decisions: [
        {
          choice: 'Important ne contourne pas les heures calmes.',
          reason:
            'Seul le texte de la notification change (commentaire de `push.notifications.ts`) : l’auteur ne peut pas forcer le réveil de quelqu’un qui a demandé le calme.',
        },
        {
          choice: 'Exclusif avec la vue unique.',
          reason:
            'Un contenu à vue unique n’est pas annoncé en détail ni mis en tête d’une écoute ; les deux options se contrediraient.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/chat/message-draft.ts',
          role: 'Règle : texte ou vocal, jamais à vue unique.',
        },
        {
          repo: 'backend',
          path: 'src/push/push.notifications.ts',
          role: 'Annonce « Message important » / « Vocal important ».',
        },
        {
          repo: 'backend',
          path: 'src/chat/listen-queue/listen-queue.ts',
          role: 'File d’écoute de l’accueil : importants d’abord.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/chat-composer.tsx',
          role: 'Option du prochain envoi et exclusions.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/important-flag.tsx',
          role: 'Badge « ! Important ».',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/voice-playback.tsx',
          role: 'Lecture enchaînée : importants en premier.',
        },
      ],
    },
    related: [
      'lecture-enchainee',
      'file-ecoute-accueil',
      'messages-programmes',
      'notifications-push',
      'ne-pas-deranger',
      'vue-unique',
    ],
  },

  // ─────────────────────────────────────────────────────────── Mentions
  {
    slug: 'mentions',
    title: 'Mentionner un membre avec @',
    category: 'messaging',
    summary:
      'Interpeller un membre d’un groupe en tapant « @Nom » : il en est prévenu, même s’il a mis le groupe en sourdine.',
    status: 'stable',
    since: '2026-12-02',
    audience: ['user'],
    tags: ['mention', '@', 'groupe', 'notification', 'autocomplétion'],
    functional: {
      overview: [
        'Dans un groupe, taper « @ » propose la liste des membres ; choisir un nom insère « @Nom » dans le texte. Le membre mentionné voit son nom surligné, reçoit une notification « X vous a mentionné » même si le groupe est en sourdine, et la ligne du groupe sur son accueil affiche un « @ » tant que la mention n’est pas lue.',
      ],
      rules: [
        'Uniquement dans les groupes : entre amis, la liste des membres est vide et « @ » reste un simple caractère.',
        '« @ » en début de mot ouvre la liste de tous les membres sauf soi, filtrée sans tenir compte des accents ni des majuscules : d’abord les noms qui commencent par la saisie, puis ceux dont un autre mot commence ainsi (« @dia » trouve Aboubacar Diallo).',
        'Le serveur ne garde que les membres du groupe, autres que l’auteur, dont le « @Nom » complet figure dans le texte ; une adresse e-mail n’est pas une mention, et à une même place le nom le plus long l’emporte.',
        'Au plus **20** mentions par message.',
        'La notification du mentionné passe la sourdine du groupe, avec un regroupement à part (`mention:`) pour ne pas être noyée par les messages suivants ; elle reste silencieuse en heures calmes.',
        'Le nom affiché est celui que connaît le serveur : impossible de mentionner quelqu’un d’extérieur au groupe ou d’afficher un nom inventé.',
      ],
      scenarios: [
        {
          title: 'Mentionner un membre',
          steps: [
            'Dans un groupe, taper « @Ab » : la liste propose Aboubacar, Abou, Abdoulaye…',
            'Choisir avec ↑ ↓ puis Entrée ou Tab, ou d’un toucher (le clavier reste ouvert).',
            'Envoyer : « @Aboubacar » est mis en valeur dans le message.',
            'Aboubacar reçoit « X vous a mentionné » et voit un « @ » sur la ligne du groupe.',
          ],
        },
      ],
      edgeCases: [
        'Un identifiant qui ne désigne plus personne (membre parti, nom effacé du texte) est ignoré sans erreur : le message part quand même.',
        'Plus de 20 mentions, ou format invalide : « Mentions invalides ».',
        'Texte corrigé : les mentions déjà posées restent tant que leur « @Nom » reste dans le texte.',
        'Mention accompagnant un vocal ou des photos : « X vous a mentionné · 🎙️ Message vocal · 0:42 ».',
      ],
    },
    technical: {
      overview: [
        'Le client envoie les identifiants des membres mentionnés (`mentions`) ; `parseMentions` les recoupe avec les membres de la conversation et les noms réellement présents dans le texte (`mentionedNames`). Le message garde `mentions: ChatUser[]`. `notifyNewMessage` sépare les destinataires mentionnés pour leur envoyer une annonce `mentioned: true`.',
      ],
      endpoints: [
        {
          method: 'GET',
          path: '/conversations/unread',
          description:
            'Chaque message non lu porte `mentioned: true` s’il vous mentionne.',
        },
      ],
      socketEvents: [
        {
          name: 'message:send',
          direction: 'client-to-server',
          description:
            'Champ `mentions` : identifiants des membres mentionnés.',
        },
        {
          name: 'message:edit',
          direction: 'client-to-server',
          description:
            'Champ `mentions` : nouvelles mentions du texte corrigé.',
        },
        {
          name: 'conversation:ready',
          direction: 'server-to-client',
          description:
            '`members` : les membres qu’on peut mentionner (vide entre amis).',
        },
        {
          name: 'social:message',
          direction: 'server-to-client',
          description:
            'Annonce avec `mentioned: true` pour les membres mentionnés.',
        },
      ],
      models: ['GroupMember'],
      routes: ['/', '/groupes/[groupId]'],
      constants: [
        {
          name: 'MAX_MENTIONS_PER_MESSAGE',
          value: '20',
          description: 'Mentions au plus par message.',
        },
        {
          name: 'MAX_QUERY_LENGTH',
          value: '40',
          description:
            'Client : au-delà, ce qui suit « @ » n’est plus une saisie de nom.',
        },
      ],
      security: [
        'Mentions filtrées par le serveur : membres du groupe seulement, jamais l’auteur, nom réellement présent dans le texte.',
        'Le nom stocké est celui du serveur, pas celui envoyé par le client.',
        'Plafond de 20 mentions : de quoi interpeller un petit groupe, pas de quoi en faire un outil de spam.',
      ],
    },
    implementation: {
      overview: [
        '`mentions.ts` existe des deux côtés avec la même détection de « @Nom ». Côté client, `useMentionAutocomplete` gère la saisie (motif « combobox », focus gardé dans le champ), `MentionSuggestions` affiche la liste, `MessageText` met les mentions en valeur avec `segmentMentions`.',
      ],
      flow: [
        'À la saisie, `findMentionQuery` repère un « @ » en cours au curseur, `suggestMembers` filtre, `insertMention` insère le nom choisi.',
        'À l’envoi, `mentionedMembers` relève les membres dont le « @Nom » figure dans le texte.',
        'Le serveur appelle `parseMentions` puis enregistre les mentions validées sur le message.',
        '`notifyNewMessage` envoie l’annonce ordinaire aux autres destinataires et l’annonce `mentioned` aux mentionnés ; `SocialGateway.notifyMessage` ne retient pas ces derniers pour la sourdine.',
        'L’accueil marque le non-lu `mentioned` et affiche le badge « @ » (`hasUnreadMention`).',
      ],
      decisions: [
        {
          choice:
            'Le client désigne par identifiant, le serveur confirme par le texte.',
          reason:
            'Deux membres peuvent avoir des noms proches : l’identifiant lève l’ambiguïté, et le texte empêche de notifier quelqu’un qui n’est pas vraiment interpellé.',
        },
        {
          choice: 'Une mention traverse la sourdine du groupe.',
          reason:
            'Couper un groupe bavard ne doit pas faire manquer ce qui vous est adressé personnellement.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/chat/mentions.ts',
          role: '`mentionedNames`, `parseMentions`, `isMentioned`.',
        },
        {
          repo: 'backend',
          path: 'src/chat/message-audience.ts',
          role: 'Annonce séparée pour les mentionnés.',
        },
        {
          repo: 'backend',
          path: 'src/social/social.gateway.ts',
          role: 'Notification push, sourdine ignorée pour une mention.',
        },
        {
          repo: 'backend',
          path: 'src/push/push.notifications.ts',
          role: 'Texte « X vous a mentionné » et regroupement `mention:`.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/lib/mentions.ts',
          role: 'Détection, suggestions, insertion et découpage du texte.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/hooks/use-mention-autocomplete.ts',
          role: 'Saisie d’une mention au clavier et au toucher.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/mention-suggestions.tsx',
          role: 'Liste des membres au-dessus du champ.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/message-text.tsx',
          role: 'Mise en valeur des mentions dans un message.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/lib/unread.ts',
          role: 'Non-lus marqués `mentioned` et badge « @ ».',
        },
      ],
    },
    related: [
      'sourdine-groupe',
      'notifications-push',
      'compteur-non-lus',
      'organisation-groupe',
      'modifier-supprimer-avant-lecture',
    ],
  },

  // ───────────────────────────────────────────── Suppression après lecture
  {
    slug: 'suppression-apres-lecture',
    title: 'Disparition une heure après lecture',
    category: 'messaging',
    summary:
      'Chaque message disparaît une heure après que son destinataire l’a vu, avec le temps restant affiché.',
    status: 'stable',
    since: '2026-11-30',
    audience: ['user'],
    tags: ['éphémère', 'expiration', 'compte à rebours', 'disparition', 'TTL'],
    functional: {
      overview: [
        'Chaque message disparaît **une heure après que son destinataire l’a vu**, pour lui. Un absent ne rate rien : tant qu’il n’a pas vu le message, son heure ne démarre pas, dans la limite d’une semaine.',
        'Sous chaque suite de messages, un compte à rebours indique le temps restant avant que le premier d’entre eux disparaisse. Ce décompte existe depuis le 2026-11-27 ; jusqu’au 2026-11-30, l’heure partait de l’envoi.',
      ],
      rules: [
        'Le compte à rebours d’un destinataire démarre quand il voit le message à l’écran, ou quand il écoute un vocal jusqu’au bout depuis la file de l’accueil ; une fois parti, il ne repart jamais de zéro.',
        'Le message quitte l’écran de chacun à la fin de sa propre heure, à la seconde près ; il est effacé du serveur, avec ses fichiers, à la fin de l’heure du dernier destinataire.',
        '**Limite de garde** : un message jamais vu disparaît quand même 7 jours après l’envoi.',
        'Sans destinataire (seul dans le groupe), l’heure part dès l’envoi.',
        'Un membre qui quitte le groupe n’est plus attendu : la fin de vie du message est recalculée.',
        'L’auteur voit « en attente » tant qu’un destinataire n’a pas vu le message ; un destinataire qui ne l’a pas encore vu voit l’heure entière promise (« 1 h »).',
        'Le libellé est discret (« 42 min »), devient pressant sous 10 minutes (« disparaît dans 4 min »), puis compte les secondes la dernière minute, pendant laquelle le message se dissout visuellement.',
      ],
      scenarios: [
        {
          title: 'Un ami lit le message le lendemain',
          steps: [
            'Envoyer un message à un ami hors ligne : sous la bulle, « en attente ».',
            'Le lendemain, l’ami ouvre la conversation et voit le message : son heure démarre.',
            'Chez les deux, le compte à rebours s’affiche ; 50 minutes plus tard, « disparaît dans 10 min ».',
            'À l’échéance, le message se dissout et disparaît de l’écran ; le serveur l’efface au ménage suivant.',
          ],
        },
      ],
      edgeCases: [
        'Membre arrivé dans le groupe après l’envoi : il n’est pas attendu et suit la fin de vie globale du message.',
        'Plusieurs destinataires dans un groupe : chacun a sa propre heure ; le message reste sur le serveur jusqu’à la fin de la dernière.',
        'Plusieurs onglets ouverts : le curseur de lecture est partagé, l’heure ne démarre qu’une fois.',
        'Redémarrage du serveur : tous les messages disparaissent, quel que soit leur compte à rebours.',
        'Un fichier n’est plus servi (404) dès que son message a expiré, et le navigateur ne le garde pas en cache au-delà.',
      ],
    },
    technical: {
      overview: [
        'Chaque message porte un `countdown` (`waitingFor` : destinataires qui ne l’ont pas vu ; `endsAt` : la fin d’heure de chacun) et un `expiresAt` global. `messages:read` démarre l’heure de l’utilisateur pour tous les messages jusqu’au `seq` lu ; `settleExpiry` recale `expiresAt` et les fichiers suivent (`AttachmentsService.expireAt`). Les changements sont diffusés par `messages:countdown`.',
      ],
      endpoints: [],
      socketEvents: [
        {
          name: 'messages:read',
          direction: 'client-to-server',
          description:
            'Démarre l’heure de l’utilisateur pour les messages qu’il attendait, jusqu’à ce `seq`.',
        },
        {
          name: 'messages:countdown',
          direction: 'server-to-client',
          description:
            '`{ messageId, expiresAt, countdown }[]` : comptes à rebours démarrés ou recalculés.',
        },
        {
          name: 'chat:history',
          direction: 'server-to-client',
          description:
            'Historique sans les messages dont l’heure de l’utilisateur est passée.',
        },
      ],
      models: [],
      routes: ['/amis/[userId]', '/groupes/[groupId]'],
      constants: [
        {
          name: 'MESSAGE_TTL_MS',
          value: '3600000 ms (1 h)',
          description: 'Vie d’un message une fois vu (serveur et client).',
        },
        {
          name: 'UNSEEN_MESSAGE_TTL_MS',
          value: '604800000 ms (7 jours)',
          description: 'Limite de garde d’un message pas encore vu.',
        },
        {
          name: 'CLEANUP_INTERVAL_MS',
          value: '60000 ms',
          description: 'Fréquence du ménage des messages et fichiers expirés.',
        },
        {
          name: 'EXPIRY_SOON_MS',
          value: '600000 ms (10 min)',
          description:
            'Client : en deçà, le compte à rebours devient pressant.',
        },
        {
          name: 'EXPIRY_FINAL_MS',
          value: '60000 ms (1 min)',
          description:
            'Client : dernière minute, à la seconde, avec dissolution.',
        },
        {
          name: 'EXPIRY_CHECK_INTERVAL_MS',
          value: '15000 ms',
          description:
            'Client : fréquence de retrait des non-lus expirés sur l’accueil.',
        },
      ],
      security: [
        'Rien n’est écrit en base ni sur l’appareil : un message expiré n’existe plus nulle part.',
        'Les fichiers ne survivent jamais à leur message : leur fin de vie est alignée à chaque recalcul et le ménage efface le disque.',
        'L’historique remis à un utilisateur exclut ce qui a expiré pour lui (`historyFor`).',
      ],
    },
    implementation: {
      overview: [
        'Côté serveur, `ConversationStore` tient le compte à rebours (`startCountdown`, `settleExpiry`, `retainRecipients`) et `ChatService` lance le ménage. Côté client, `lifetimeFor` calcule la vie d’un message vue par l’utilisateur, `earliestLifetime` celle d’une suite, et `useChat` tient un seul minuteur réglé sur la prochaine disparition.',
      ],
      flow: [
        'À l’envoi, `addMessage` met tous les destinataires dans `waitingFor` et fixe `expiresAt` à l’envoi + 7 jours (ou + 1 h sans destinataire).',
        'Quand le message est à l’écran, le client émet `messages:read` ; `markSeen` retire l’utilisateur de `waitingFor` et lui donne `endsAt` = maintenant + 1 h.',
        '`settleExpiry` recalcule `expiresAt` : la dernière fin d’heure une fois tous passés, sinon le maximum entre la limite de garde et les heures déjà en cours.',
        '`applyCountdowns` aligne les fichiers et diffuse `messages:countdown` ; chaque client met à jour ses bulles.',
        '`ExpiryCountdown` affiche le temps restant, rafraîchi par `useRemainingTime` seulement quand le libellé change ; `useDissolve` anime la dernière minute.',
        'Le minuteur du client retire le message à son échéance ; le ménage serveur (60 s) l’efface ensuite.',
      ],
      decisions: [
        {
          choice: 'Une heure par destinataire, démarrée à la vue.',
          reason:
            'Changement de règle du 2026-11-30 : avec une heure depuis l’envoi, un absent ratait les messages ; désormais il ne rate rien.',
        },
        {
          choice: 'Limite de garde de 7 jours.',
          reason:
            'Le message attend son destinataire, mais pas indéfiniment : la mémoire du serveur reste bornée.',
        },
        {
          choice:
            'Un seul minuteur côté client, libellé rafraîchi au changement.',
          reason:
            'Le message disparaît à la seconde près sous les yeux de l’utilisateur sans réveiller l’écran inutilement.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/chat/chat.constants.ts',
          role: '`MESSAGE_TTL_MS`, `UNSEEN_MESSAGE_TTL_MS`, `CLEANUP_INTERVAL_MS`.',
        },
        {
          repo: 'backend',
          path: 'src/chat/conversation-store.ts',
          role: 'Compte à rebours par destinataire et fin de vie du message.',
        },
        {
          repo: 'backend',
          path: 'src/chat/chat.gateway.ts',
          role: '`messages:read`, `applyCountdowns`, membres partis.',
        },
        {
          repo: 'backend',
          path: 'src/chat/chat.service.ts',
          role: 'Ménage périodique des conversations.',
        },
        {
          repo: 'backend',
          path: 'src/attachments/attachments.service.ts',
          role: 'Fichiers alignés sur la fin de vie de leur message.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/lib/expiry.ts',
          role: 'Vie d’un message vue par l’utilisateur, phases et libellés.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/expiry-countdown.tsx',
          role: 'Compte à rebours sous une suite de messages.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/hooks/use-remaining-time.ts',
          role: 'Temps restant, rafraîchi au changement de libellé.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/hooks/use-dissolve.ts',
          role: 'Dissolution visuelle pendant la dernière minute.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/hooks/use-chat.ts',
          role: 'Minuteur unique de disparition des messages.',
        },
      ],
    },
    related: [
      'conversations-texte',
      'compteur-non-lus',
      'vue-unique',
      'file-ecoute-accueil',
      'groupe-ephemere',
    ],
  },

  // ─────────────────────────────────────────────────────────── Non-lus
  {
    slug: 'compteur-non-lus',
    title: 'Compteur de messages non lus',
    category: 'notifications',
    summary:
      'Le nombre de messages non lus de chaque conversation, tenu à jour en temps réel et retrouvé après une absence.',
    status: 'stable',
    since: '2026-11-27',
    audience: ['user'],
    tags: ['non-lus', 'pastille', 'badge', 'temps réel', 'hors connexion'],
    functional: {
      overview: [
        'Sur l’accueil, chaque ami et chaque groupe affiche le nombre de messages pas encore vus, en temps réel : +1 à l’arrivée d’un message, −1 quand son auteur le retire ou qu’un modérateur le supprime, et remise à zéro à l’ouverture de la conversation. Depuis le 2026-12-01, les messages reçus pendant la déconnexion sont comptés dès le retour.',
        'Dans une conversation ouverte, une pastille sur le bouton « aller aux derniers messages » et le titre de l’onglet (« (3) … ») comptent les messages arrivés pendant qu’on lisait plus haut.',
      ],
      rules: [
        'Seuls comptent les messages dont l’utilisateur est destinataire (membre à l’envoi), non vus, non supprimés et non expirés ; jamais ses propres messages.',
        'À la connexion et à chaque reconnexion, l’accueil charge les non-lus du serveur, qui font foi ; s’y ajoutent les messages annoncés pendant ce chargement.',
        'Un nouveau message incrémente la conversation, sauf si elle est ouverte à l’écran.',
        'Un message retiré ou supprimé avant lecture est décompté, et son annonce à l’écran s’efface.',
        'Un message expiré cesse d’être compté (vérification toutes les 15 secondes).',
        'Ouvrir une conversation, ou la quitter, remet son compteur à zéro.',
        'Groupe en sourdine : le message est compté, sans annonce ni son, sauf s’il vous mentionne ; une mention non lue ajoute un badge « @ ».',
        'Un vocal écouté jusqu’au bout depuis la file de l’accueil est décompté.',
        'Au-delà de 99, la pastille affiche « 99+ ».',
      ],
      scenarios: [
        {
          title: 'Retour après une absence',
          steps: [
            'Pendant la déconnexion, un ami envoie 3 messages.',
            'À l’ouverture de l’application, l’accueil affiche aussitôt « 3 » sur la ligne de l’ami.',
            'L’ami retire l’un des messages avant qu’on l’ait lu : la pastille passe à « 2 » sans recharger.',
            'Ouvrir la conversation : le compteur revient à zéro.',
          ],
        },
      ],
      edgeCases: [
        'Un même message n’est jamais compté deux fois, et le total ne devient jamais négatif (comptage par identifiant).',
        'Messages lus sur un autre appareil : l’accueil de cet appareil se recale sur le serveur à son prochain chargement (connexion ou reconnexion).',
        'Redémarrage du serveur : les messages ont disparu, les compteurs repartent de zéro.',
        'Annonce reçue pendant le chargement des non-lus : conservée et ajoutée à la réponse du serveur, qui a pu la manquer.',
      ],
    },
    technical: {
      overview: [
        'Les non-lus ne sont pas stockés : `ChatService.unreadFor` les dérive des messages en mémoire dont l’utilisateur figure encore dans `countdown.waitingFor`. L’accueil les charge par `GET /conversations/unread`, puis suit les annonces de la passerelle sociale (espace de noms `social`).',
      ],
      endpoints: [
        {
          method: 'GET',
          path: '/conversations/unread',
          description:
            'Vos messages pas encore vus, par conversation (`{ conversation, messages: { id, expiresAt, mentioned? }[] }[]`), y compris ceux reçus pendant votre absence.',
        },
      ],
      socketEvents: [
        {
          name: 'social:message',
          direction: 'server-to-client',
          description:
            '`{ conversation, from, messageId, expiresAt, mentioned? }` : un message à compter (sans contenu).',
        },
        {
          name: 'social:message-removed',
          direction: 'server-to-client',
          description:
            '`{ conversation, messageId }` : à décompter (retiré, supprimé, ou écouté depuis l’accueil).',
        },
        {
          name: 'messages:read',
          direction: 'client-to-server',
          description:
            'Lecture dans la conversation : le message cesse d’être attendu, donc non lu.',
        },
      ],
      models: [],
      routes: ['/', '/amis/[userId]', '/groupes/[groupId]'],
      constants: [
        {
          name: 'EXPIRY_CHECK_INTERVAL_MS',
          value: '15000 ms',
          description: 'Client : retrait des non-lus expirés.',
        },
        {
          name: 'MAX_DISPLAYED',
          value: '99',
          description: 'Client : au-delà, la pastille affiche « 99+ ».',
        },
      ],
      security: [
        'Route réservée aux utilisateurs connectés (garde globale de Better Auth), calculée pour la seule session.',
        'Une conversation privée n’est renvoyée que si l’utilisateur en est l’un des deux membres (`refFor`), et seuls ses destinataires attendent un message.',
        'Les annonces partent dans la salle personnelle de chaque destinataire et ne contiennent jamais le texte du message.',
      ],
    },
    implementation: {
      overview: [
        'Côté client, `useSocial` tient les non-lus comme des listes d’identifiants par conversation (`UnreadByConversation`), manipulées par des fonctions pures (`fromServer`, `addUnread`, `removeUnread`, `clearUnread`, `withoutExpired`) qui renvoient le même objet quand rien ne change.',
      ],
      flow: [
        'À la connexion de la passerelle sociale, `reload` charge en parallèle amis, groupes, invitations et non-lus ; les annonces arrivées entre-temps (`liveDuringLoadRef`) sont rajoutées à la réponse.',
        'À chaque envoi, `notifyNewMessage` émet `social:message` (avec `kind` : texte, vocal ou autre) aux destinataires ; l’accueil appelle `addUnread`, puis annonce le message avec une tonalité douce distincte (`message` / `voice-note`, coupée en heures calmes).',
        'Au retrait par l’auteur ou à la suppression par un modérateur, `notifyRemoved` émet `social:message-removed` ; l’accueil appelle `removeUnread`.',
        'Un vocal écouté en entier depuis l’accueil démarre l’heure de ce seul message (`markMessageSeen`) et l’auditeur reçoit `social:message-removed`.',
        'Dans la conversation, `countUnread` compte les messages reçus au-delà du curseur de lecture, et `useUnreadTitle` préfixe le titre de l’onglet.',
      ],
      decisions: [
        {
          choice: 'Garder les identifiants plutôt qu’un simple nombre.',
          reason:
            'Un message retiré, supprimé ou expiré est décompté exactement, sans doublon ni total négatif.',
        },
        {
          choice:
            'Le serveur fait foi au chargement, complété par les annonces en vol.',
          reason:
            'Corrige ce qui a été lu ailleurs, sans perdre un message annoncé pendant la requête.',
        },
        {
          choice: 'Non-lus dérivés des messages en mémoire, sans table dédiée.',
          reason:
            'Cohérent avec l’éphémère : un message expiré ou disparu cesse d’exister, et son non-lu avec lui.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/chat/unread.controller.ts',
          role: 'Route `GET /conversations/unread`.',
        },
        {
          repo: 'backend',
          path: 'src/chat/chat.service.ts',
          role: '`unreadFor` : non-lus par conversation.',
        },
        {
          repo: 'backend',
          path: 'src/chat/conversation-store.ts',
          role: '`unseenBy` : messages attendus par un utilisateur.',
        },
        {
          repo: 'backend',
          path: 'src/chat/chat.gateway.ts',
          role: '`notifyRemoved` et décompte après écoute depuis l’accueil.',
        },
        {
          repo: 'backend',
          path: 'src/social/social.gateway.ts',
          role: '`notifyMessage`, `notifyMessageRemoved`.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/lib/unread.ts',
          role: 'Fonctions pures de comptage.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/hooks/use-social.ts',
          role: 'État des non-lus de l’accueil, rechargement et événements.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/hooks/use-social-events.ts',
          role: 'Écoute de `social:message` et `social:message-removed`.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/unread-badge.tsx',
          role: 'Pastille animée et badge « @ ».',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/hooks/use-unread-title.ts',
          role: 'Nombre de non-lus dans le titre de l’onglet.',
        },
      ],
    },
    related: [
      'conversations-texte',
      'modifier-supprimer-avant-lecture',
      'mentions',
      'sourdine-groupe',
      'notifications-push',
      'file-ecoute-accueil',
    ],
  },

  // ─────────────────────────────────────────────────────────── Push
  {
    slug: 'notifications-push',
    title: 'Notifications push web',
    category: 'notifications',
    summary:
      'Être prévenu des messages, appels et invitations même application fermée, sans que le contenu ne quitte le serveur.',
    status: 'stable',
    since: '2026-11-27',
    audience: ['user'],
    tags: [
      'push',
      'notification',
      'service worker',
      'web-push',
      'VAPID',
      'PWA',
    ],
    functional: {
      overview: [
        'Une fois activées sur un appareil, les notifications système annoncent les nouveaux messages, les appels et les événements sociaux (demande d’ami, ajout à un groupe…) même quand l’application est fermée. Elles ne disent jamais le contenu : qui, où, et quel genre (« 🎙️ Message vocal · 0:42 », « 📷 2 photos »).',
      ],
      rules: [
        'Activation sur demande uniquement : bouton « Activer » de l’invitation de l’accueil ou réglage du profil ; jamais de demande d’autorisation au chargement. « Plus tard » masque l’invitation 7 jours.',
        'Sur iPhone et iPad, il faut d’abord ajouter l’application à l’écran d’accueil ; l’invitation l’explique.',
        'L’abonnement vaut pour un appareil et sa session : se déconnecter, même à distance, le supprime.',
        'Rien ne s’affiche si l’application est visible à l’écran : elle annonce déjà tout elle-même.',
        'Une seule notification par conversation, qui compte (« Rando · 3 messages ») ; une mention a sa propre notification.',
        'Un appel reste affiché jusqu’à ce qu’on y réponde, avec une vibration longue, et n’est plus livré au-delà de 30 secondes.',
        'Toucher une notification ouvre la conversation, dans la fenêtre déjà ouverte si elle existe (sans rechargement) ; ouvrir une conversation efface ses notifications.',
        'Heures calmes : la notification arrive sans son ni vibration. Groupe en sourdine : pas de notification de message, sauf mention.',
      ],
      scenarios: [
        {
          title: 'Activer les notifications',
          steps: [
            'Sur l’accueil, toucher « Activer » dans l’invitation.',
            'Accepter la demande du navigateur : l’appareil s’abonne et le réglage passe à « activé ».',
            'Application fermée, un ami envoie un vocal : « Léa — 🎙️ Message vocal · 0:42 ».',
            'Toucher la notification ouvre la conversation avec Léa.',
          ],
        },
      ],
      edgeCases: [
        'Clés VAPID changées côté serveur : l’ancien abonnement du navigateur est désabonné, le réglage repasse à « désactivé ».',
        'Abonnement mort (réponse 404 ou 410 du service push) : effacé à la première tentative.',
        'Navigateur déjà abonné pour un autre compte : l’abonnement passe au compte connecté.',
        'Permission refusée dans le navigateur : état « bloquées », à rétablir dans ses réglages.',
        'Serveur sans clés VAPID : notifications désactivées (état « indisponible »).',
      ],
    },
    technical: {
      overview: [
        'Web Push standard : le navigateur s’abonne auprès de son service push avec la clé publique VAPID du serveur, puis transmet l’abonnement (`endpoint`, `p256dh`, `auth`), stocké dans `PushSubscription` et rattaché à la session. Le serveur envoie avec la bibliothèque `web-push` une charge chiffrée jusqu’au navigateur ; le service worker `public/sw.js` l’affiche.',
        'Les envois sont déclenchés par la passerelle sociale (`notifyMessage`, `notifyChange`, appels) ; `PushService` consulte les heures calmes pour marquer la charge `silent`.',
      ],
      endpoints: [
        {
          method: 'GET',
          path: '/push/public-key',
          description:
            'Clé publique VAPID à donner au navigateur ; `null` si les notifications sont désactivées.',
        },
        {
          method: 'POST',
          path: '/push/subscriptions',
          description:
            'Abonne ce navigateur pour la session courante (idempotent).',
        },
        {
          method: 'DELETE',
          path: '/push/subscriptions',
          description:
            'Désabonne ce navigateur (`{ endpoint }`), seulement s’il appartient à l’utilisateur.',
        },
      ],
      socketEvents: [],
      models: ['PushSubscription', 'Session', 'QuietMode'],
      routes: ['/', '/profil'],
      constants: [
        {
          name: 'VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY',
          value: 'à générer (`npx web-push generate-vapid-keys`)',
          description:
            'Variables d’environnement ; sans elles, le push est désactivé. En changer désabonne tous les navigateurs.',
        },
        {
          name: 'VAPID_SUBJECT',
          value: 'mailto:notifications@localhost (par défaut)',
          description: 'Contact de l’expéditeur, exigé par Apple.',
        },
        {
          name: 'MESSAGE_PUSH_TTL_S',
          value: '604800 s (7 jours)',
          description:
            'Durée de livraison d’une notification de message, alignée sur la limite de garde.',
        },
        {
          name: 'CALL_PUSH_TTL_S',
          value: '30 s',
          description: 'Au-delà, inutile d’annoncer l’appel.',
        },
        {
          name: 'SOCIAL_PUSH_TTL_S',
          value: '86400 s (24 h)',
          description: 'Demande d’ami, ajout à un groupe.',
        },
        {
          name: 'PUSH_SERVICE_HOSTS',
          value:
            'fcm.googleapis.com, push.services.mozilla.com, notify.windows.com, push.apple.com',
          description: 'Seuls services push acceptés pour un abonnement.',
        },
        {
          name: 'SNOOZE_MS',
          value: '7 jours',
          description:
            'Client : « Plus tard » masque l’invitation pendant cette durée.',
        },
      ],
      security: [
        'Charge chiffrée de bout en bout jusqu’au navigateur (clés `p256dh`/`auth`) et sans contenu de message : le service push tiers ne voit que qui écrit et quel genre de message.',
        'Abonnement accepté seulement vers un service push connu en HTTPS (`PUSH_SERVICE_HOSTS`) : empêche de faire appeler une adresse interne par le serveur.',
        'Abonnement lié à la session (`onDelete: Cascade`) : une session fermée coupe ses notifications ; une déconnexion partout efface tous les abonnements de l’utilisateur.',
        'Désabonnement limité aux abonnements de l’utilisateur ; navigation demandée par le service worker acceptée seulement vers la même origine.',
      ],
    },
    implementation: {
      overview: [
        'Côté serveur, `push.notifications.ts` rédige les notifications (`messagePreview`, `messageNotification`, `callNotification`, `socialNotification`) et `PushService` les livre en tâche de fond. Côté client, `push-store.ts` est un magasin externe lu par `useSyncExternalStore`, partagé par l’invitation de l’accueil et le réglage du profil.',
      ],
      flow: [
        'Au chargement connecté, `initialize` enregistre `/sw.js`, lit la clé publique et l’état de la permission ; déjà abonné, l’abonnement est renvoyé au serveur (changement de compte, renouvellement).',
        '`enable`, appelé dans un clic, demande la permission, abonne le navigateur avec la clé VAPID et l’envoie à `POST /push/subscriptions`.',
        'À un nouveau message, `SocialGateway.notifyMessage` écarte les membres qui ont mis le groupe en sourdine (sauf mention) et appelle `PushService.send`.',
        '`deliver` lit les abonnements et les heures calmes, puis envoie à chaque appareil la version normale ou `silent` ; un abonnement 404/410 est effacé.',
        'Le service worker n’affiche rien si une fenêtre est visible ; sinon il regroupe par `tag` et compte les messages. Au toucher, il focalise une fenêtre existante et lui demande de naviguer (`PushNavigationListener`), ou en ouvre une.',
        'À la déconnexion, `disable` désabonne d’abord côté serveur (la session l’authentifie encore), puis côté navigateur.',
      ],
      decisions: [
        {
          choice: 'Jamais le contenu dans la notification.',
          reason:
            'Le texte d’un message éphémère ne doit pas transiter par un service tiers ni rester dans le centre de notifications après sa disparition.',
        },
        {
          choice: 'Envoi non bloquant, échecs seulement journalisés.',
          reason:
            'Un service push lent ou en panne ne doit jamais retarder un message ou un appel.',
        },
        {
          choice: 'Abonnement rattaché à la session.',
          reason:
            'Déconnecter un appareil, même depuis un autre, doit aussi couper ses notifications ; un appareil partagé ne reçoit plus rien du compte.',
        },
        {
          choice: 'Pas de notification quand l’application est visible.',
          reason:
            'L’application annonce déjà elle-même (pastille, son, annonce) : éviter le double signal.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/push/push.service.ts',
          role: 'Abonnements, envoi en tâche de fond, heures calmes, nettoyage.',
        },
        {
          repo: 'backend',
          path: 'src/push/push.controller.ts',
          role: 'Routes `/push/public-key` et `/push/subscriptions`.',
        },
        {
          repo: 'backend',
          path: 'src/push/push.notifications.ts',
          role: 'Texte des notifications, sans contenu.',
        },
        {
          repo: 'backend',
          path: 'src/push/push.config.ts',
          role: 'Clés VAPID, services push acceptés, durées de vie.',
        },
        {
          repo: 'backend',
          path: 'src/push/push.schemas.ts',
          role: 'Validation d’un abonnement.',
        },
        {
          repo: 'backend',
          path: 'src/social/social.gateway.ts',
          role: 'Déclenche les notifications, sourdine des groupes.',
        },
        {
          repo: 'frontend',
          path: 'public/sw.js',
          role: 'Service worker : affichage, regroupement, ouverture au toucher.',
        },
        {
          repo: 'frontend',
          path: 'src/features/push/lib/push-store.ts',
          role: 'État, activation, désactivation, effacement par conversation.',
        },
        {
          repo: 'frontend',
          path: 'src/features/push/components/push-invite.tsx',
          role: 'Invitation de l’accueil (et explication iPhone).',
        },
        {
          repo: 'frontend',
          path: 'src/features/push/components/push-navigation-listener.tsx',
          role: 'Navigation sans rechargement au toucher d’une notification.',
        },
      ],
    },
    related: [
      'ne-pas-deranger',
      'compteur-non-lus',
      'mentions',
      'sourdine-groupe',
      'appels-audio-video',
      'deconnexion-propre',
      'appareils-connectes',
    ],
  },

  // ──────────────────────────────────────────────────── Ne pas déranger
  {
    slug: 'ne-pas-deranger',
    title: 'Ne pas déranger et heures calmes',
    category: 'notifications',
    summary:
      'Faire taire l’application à la demande ou chaque jour à heure fixe, sans rien manquer.',
    status: 'stable',
    since: '2026-11-27',
    audience: ['user'],
    tags: [
      'ne pas déranger',
      'heures calmes',
      'silence',
      'mode calme',
      'quiet mode',
    ],
    functional: {
      overview: [
        'Deux façons d’être au calme : **Ne pas déranger** activé à la main depuis la cloche de l’accueil (pendant 1 heure, jusqu’au matin, ou jusqu’à le désactiver), et des **heures calmes** quotidiennes réglées dans le profil (par défaut de 22:00 à 07:00).',
        'En mode calme, rien ne sonne : les notifications arrivent sans son ni vibration, les sons de l’application se taisent, et le talkie-walkie comme l’écoute ensemble ne vous joignent plus en direct ; vous recevez le vocal, à écouter plus tard.',
      ],
      rules: [
        'Ne pas déranger manuel : jusqu’à une date dans les 7 prochains jours, ou sans fin ; « jusqu’au matin » propose 8:00, aujourd’hui si ce n’est pas encore passé, sinon demain.',
        'Heures calmes : début et fin en minutes (0 à 1439), dans le fuseau horaire de l’appareil qui les a réglées ; une plage qui passe minuit couvre deux jours, une plage vide (début = fin) ne couvre rien.',
        'Notifications push : toujours livrées, mais silencieuses ; messages importants et mentions ne font pas exception.',
        'Sons de l’application : l’annonce d’un message et la sonnerie d’un appel entrant se taisent.',
        'Talkie-walkie : un participant au calme n’entend pas la prise de parole en direct ; si tous les présents le sont, la parole est refusée et l’orateur envoie un vocal classique.',
        'Écouter ensemble : refusé si tous les présents sont au calme ; un participant au calme qui arrive ne rejoint pas l’écoute en cours.',
        'Les changements s’affichent aussitôt et sont annulés si le serveur les refuse.',
        'En mode simplifié, la cloche n’apparaît que lorsque le mode calme est actif, pour pouvoir le couper.',
      ],
      scenarios: [
        {
          title: 'Couper les sons pour une heure',
          steps: [
            'Sur l’accueil, toucher la cloche endormie et choisir « Pendant 1 heure ».',
            'La cloche s’allume et la barre de compte affiche « Mode calme jusqu’à 15:30 ».',
            'Les messages continuent d’arriver, sans son ni vibration.',
          ],
        },
        {
          title: 'Régler des heures calmes',
          steps: [
            'Depuis la cloche, « Heures calmes chaque jour… » mène au profil.',
            'Activer et choisir 23:00 → 07:30 : l’horaire est enregistré dans le fuseau de l’appareil.',
          ],
        },
      ],
      edgeCases: [
        'Base de données indisponible : personne n’est considéré au calme (mieux vaut un son de trop qu’un message qui n’arrive pas).',
        'Réglages pas encore chargés côté client : les sons sont joués.',
        'Date de fin passée ou au-delà de 7 jours : refusée (« Choisissez une fin dans les 7 prochains jours »).',
        'Fuseau horaire inconnu : refusé ; un fuseau enregistré devenu invalide désactive l’horaire.',
        'Voyage : l’horaire reste dans le fuseau du dernier réglage, jusqu’à ce qu’on le règle à nouveau.',
      ],
    },
    technical: {
      overview: [
        'Une ligne `QuietMode` par utilisateur (créée au premier réglage ; sans elle, valeurs par défaut). Les règles pures (`isQuietAt`, `isInRange`, `minuteOfDay`) sont dupliquées côté client. `QuietModeService.quietUserIds` est consulté par `PushService`, `TalkieGateway` et `TogetherGateway`.',
      ],
      endpoints: [
        {
          method: 'GET',
          path: '/quiet-mode',
          description:
            'Ses réglages : `schedule` (activé, début, fin, fuseau) et `manual` (activé, jusqu’à).',
        },
        {
          method: 'PUT',
          path: '/quiet-mode/schedule',
          description:
            '`{ enabled, startMinute, endMinute, timeZone }` : heures calmes chaque jour.',
        },
        {
          method: 'PUT',
          path: '/quiet-mode/manual',
          description:
            '`{ on, until }` : ne pas déranger maintenant, jusqu’à `until` ou sans fin (`null`).',
        },
      ],
      socketEvents: [],
      models: ['QuietMode'],
      routes: ['/', '/profil'],
      constants: [
        {
          name: 'DEFAULT_QUIET_SETTINGS',
          value: '22:00 → 07:00, UTC, désactivé',
          description: 'Réglages d’un utilisateur qui n’a encore rien choisi.',
        },
        {
          name: 'MAX_MANUAL_DURATION_MS',
          value: '604800000 ms (7 jours)',
          description: 'Fin maximale d’un « ne pas déranger » daté.',
        },
        {
          name: 'MINUTES_PER_DAY',
          value: '1440',
          description: 'Un horaire va de 0 (minuit) à 1439 (23:59).',
        },
      ],
      security: [
        'Chacun ne lit et ne modifie que ses propres réglages (identifiant tiré de la session Better Auth).',
        'Entrées validées par Zod : minutes entières, fuseau IANA connu, fin dans les 7 jours.',
        'Les autres utilisateurs ne voient jamais vos réglages ; seul l’effet est visible (talkie refusé, vocal reçu à la place).',
      ],
    },
    implementation: {
      overview: [
        'Côté client, `quietStore` charge les réglages une fois et les partage (bouton de l’accueil, profil, sons) ; `isQuietNow` est appelé au moment de jouer un son. `QuietModeButton` propose les durées, `QuietModeSettings` règle l’horaire quotidien.',
      ],
      flow: [
        'L’utilisateur choisit une durée : `quietStore.setManual` applique le changement localement puis appelle `PUT /quiet-mode/manual` ; en cas de refus, l’état précédent revient.',
        'Le serveur valide puis fait un `upsert` sur `QuietMode`.',
        'À chaque notification, `PushService.deliver` demande `quietUserIds` et envoie la charge `silent: true` aux utilisateurs au calme ; le service worker l’affiche sans son ni vibration.',
        'Au talkie-walkie et à l’écoute ensemble, les présents au calme sont écartés du direct ; s’il n’en reste aucun, la demande est refusée.',
      ],
      decisions: [
        {
          choice: 'Livrer quand même, mais en silence.',
          reason:
            'On retrouve tout au réveil, rien n’est retenu ni perdu ; seul le bruit disparaît.',
        },
        {
          choice: 'En cas de panne, personne n’est au calme.',
          reason:
            'Mieux vaut un son de trop qu’un message qui n’arrive pas (commentaire de `quietUserIds`).',
        },
        {
          choice: 'Horaire enregistré avec le fuseau de l’appareil.',
          reason:
            'Le serveur décide pour les notifications : il doit connaître l’heure qu’il est chez l’utilisateur, celle où il vit ses journées.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/quiet-mode/quiet-mode.service.ts',
          role: 'Réglages, `quietUserIds`, `isQuiet`.',
        },
        {
          repo: 'backend',
          path: 'src/quiet-mode/quiet-mode.rules.ts',
          role: 'Règles pures : plage horaire, fuseau, mode manuel.',
        },
        {
          repo: 'backend',
          path: 'src/quiet-mode/quiet-mode.controller.ts',
          role: 'Routes `/quiet-mode`.',
        },
        {
          repo: 'backend',
          path: 'src/quiet-mode/quiet-mode.schemas.ts',
          role: 'Validation des entrées.',
        },
        {
          repo: 'backend',
          path: 'src/push/push.service.ts',
          role: 'Notifications silencieuses en heures calmes.',
        },
        {
          repo: 'backend',
          path: 'src/talkie/talkie.gateway.ts',
          role: 'Talkie-walkie : écarte les participants au calme.',
        },
        {
          repo: 'frontend',
          path: 'src/features/quiet-mode/lib/quiet-store.ts',
          role: 'Réglages partagés, changements optimistes, `isQuietNow`.',
        },
        {
          repo: 'frontend',
          path: 'src/features/quiet-mode/lib/rules.ts',
          role: 'Mêmes règles que le serveur, libellés « jusqu’à… ».',
        },
        {
          repo: 'frontend',
          path: 'src/features/quiet-mode/components/quiet-mode-button.tsx',
          role: 'Cloche de l’accueil.',
        },
        {
          repo: 'frontend',
          path: 'src/features/quiet-mode/components/quiet-mode-settings.tsx',
          role: 'Heures calmes dans le profil.',
        },
      ],
    },
    related: [
      'notifications-push',
      'talkie-walkie',
      'ecouter-ensemble',
      'sourdine-groupe',
      'mode-simplifie',
      'page-profil',
    ],
  },
];
