import type { FeatureDoc } from '../feature-catalog.types';

/** Fiches du domaine « Appels ». */
export const callsFeatures: FeatureDoc[] = [
  {
    slug: 'appels-audio-video',
    title: 'Appels audio et vidéo',
    category: 'calls',
    summary:
      'Appeler un ami ou lancer le direct d’un groupe, en audio puis en vidéo si l’on veut, sans que l’appel s’arrête quand on navigue dans l’application.',
    status: 'stable',
    since: '2026-11-25',
    audience: ['user'],
    tags: [
      'appel',
      'direct',
      'audio',
      'vidéo',
      'WebRTC',
      'caméra',
      'micro',
      'réactions',
      'mini-appel',
      'rejoindre',
    ],
    functional: {
      overview: [
        'Chaque conversation a son appel. **Entre amis**, c’est d’abord un appel à deux : il sonne chez l’autre, qui répond ou refuse, et il prend fin pour les deux dès que l’un raccroche. Une fois décroché, chacun peut **ajouter des amis** à l’appel : il s’élargit le temps qu’il dure, **sans créer de groupe** et **sans amitié** entre l’invité et l’autre interlocuteur. On peut aussi **appeler plusieurs amis d’un coup** depuis l’accueil (`POST /call-invites/adhoc`) : salle éphémère `adhoc:…`, sans fil de messages, chacun sonne via un jeton. **En groupe**, c’est un **direct** ouvert : chaque membre le rejoint ou le quitte librement, et il s’arrête quand plus aucun membre n’y est.',
        'On entre toujours **micro ouvert et caméra éteinte** : la voix d’abord. La caméra s’allume ensuite d’un geste, et chacun peut envoyer des réactions emoji qui s’envolent de son orbe. En appel à deux, chacun ne voit que **l’autre** : son orbe seul au centre en audio ; dès qu’une caméra s’allume, l’autre occupe la scène et soi-même passe en vignette (toucher la vignette intervertit les deux, la vue principale peut passer en plein écran). À plusieurs, la grille du direct s’affiche.',
        'Une fois lancé, l’appel ne dépend plus de la page : quitter la conversation pour aller ailleurs dans l’application le laisse continuer (son toujours joué, **mini-appel flottant** pour y revenir, couper son micro ou raccrocher). Un direct en cours s’annonce dans la conversation et sur l’accueil, où l’on peut le **rejoindre** d’un geste.',
      ],
      rules: [
        'Lancer un appel (personne n’y est encore) exige le droit d’appeler dans la conversation (restriction `call` du groupe, groupe non verrouillé, amis non bloqués) ; rejoindre un appel déjà en cours exige seulement d’être membre (ou invité d’un appel entre amis élargi).',
        'Un appel entre amis accueille 2 personnes tant qu’il n’est pas élargi ; une fois élargi, ou en groupe, au plus `MAX_GROUP_CALL_PARTICIPANTS` (8) personnes. Les invités d’un appel entre amis passent par un jeton (`/call-invitees`), sans accès à la conversation privée.',
        'Entre amis, sans réponse au bout de 30 secondes (`RING_TIMEOUT_MS`), l’appel cesse de sonner et prend fin ; un refus l’arrête aussitôt chez l’appelant. Élargi, il se termine quand plus aucun des deux interlocuteurs d’origine n’y est.',
        'Une même personne ne peut être dans l’appel qu’une fois : depuis un second onglet ou appareil, l’entrée est refusée (« Vous êtes déjà dans cet appel depuis un autre onglet ou appareil »), pour éviter l’écho.',
        'Le micro est indispensable pour entrer : s’il est refusé ou introuvable, l’entrée échoue avec une phrase qui explique pourquoi.',
        'Naviguer dans l’application ne coupe pas l’appel ; fermer ou recharger l’onglet, si : le navigateur demande alors confirmation.',
        'On ne participe qu’à un appel à la fois : en lancer ou en rejoindre un autre raccroche le précédent.',
        'Un appel de groupe s’arrête pour tous si le groupe est verrouillé ; un appel entre amis s’arrête si l’un bloque l’autre.',
      ],
      scenarios: [
        {
          title: 'Appeler un ami',
          steps: [
            'Dans la conversation, l’utilisateur touche le bouton d’appel de l’en-tête ; le navigateur demande l’accès au micro.',
            'L’ami reçoit la sonnerie (bandeau dans l’application, notification push si elle est fermée) et touche « Répondre ».',
            'La liaison s’établit ; chacun voit l’orbe de l’autre, qui s’anime avec sa voix. L’un allume sa caméra : l’autre le voit en grand, et lui-même en vignette.',
            'L’un raccroche : l’appel prend fin pour les deux, et sa trace apparaît dans la conversation.',
          ],
        },
        {
          title: 'Ajouter quelqu’un à un appel entre amis',
          steps: [
            'Une fois l’appel décroché, l’un des deux touche « Ajouter » et coche des amis.',
            'Ceux-ci reçoivent une sonnerie (« vous invite à rejoindre son appel ») et ouvrent `/appel-invite/<jeton>`.',
            'Ils rejoignent l’appel : la grille à plusieurs s’affiche ; aucun groupe ni amitié n’est créé avec l’autre interlocuteur.',
            'Quand les deux interlocuteurs d’origine ont quitté, l’appel prend fin pour tous.',
          ],
        },
        {
          title: 'Appeler plusieurs amis d’un coup',
          steps: [
            'Sur l’accueil, dès deux amis joignables, l’utilisateur touche « Appeler », coche au moins deux amis, puis lance.',
            'Chacun reçoit une sonnerie et un jeton `/appel-invite/<jeton>` ; l’hôte entre aussitôt dans la même salle éphémère.',
            'La grille à plusieurs s’affiche ; aucun groupe ni conversation n’est créé.',
            'L’hôte peut toucher « Ajouter » pour faire sonner d’autres amis. Quand il part, l’appel prend fin pour tous.',
          ],
        },
        {
          title: 'Rejoindre un direct de groupe en cours',
          steps: [
            'Sur l’accueil, le groupe affiche « En appel » avec les participants et la durée ; l’utilisateur touche « Rejoindre ».',
            'La conversation s’ouvre (`?rejoindre=appel`) et l’entrée dans le direct se fait dès que la liste des participants est connue.',
            'Il quitte la conversation pour lire un autre fil : le direct continue dans un mini-appel flottant, d’où il revient d’un geste.',
          ],
        },
      ],
      edgeCases: [
        'L’appel s’est terminé entre le geste « Rejoindre » et l’ouverture de la conversation : aucun nouvel appel n’est lancé, la conversation s’ouvre simplement.',
        'L’appel se termine alors que sa page est fermée : une annonce brève le dit pendant 3 secondes (`ENDED_NOTICE_MS`).',
        'Le direct est complet : l’entrée est refusée avec « Le direct est complet (8 personnes) » ; entre amis, « Un appel est déjà en cours ».',
        'Changement de réseau (Wi-Fi vers 4G) : la liaison relance sa recherche de chemin (`restartIce`) sans quitter l’appel.',
        'La connexion au serveur est perdue : l’appel se ferme localement avec « Connexion perdue : vous avez quitté le direct ».',
        'En groupe, quand le dernier membre part, l’appel prend fin même s’il y reste des invités externes.',
      ],
    },
    technical: {
      overview: [
        'Le son et l’image passent **directement d’un navigateur à l’autre** (WebRTC, maillage : une liaison par autre participant). Le serveur ne fait que tenir la liste des participants, en mémoire, et relayer les messages de mise en relation (offres, réponses, candidats ICE) entre participants du même appel, sans jamais les inspecter.',
        'La signalisation des membres passe par la connexion Socket.IO du chat (espace principal, session et accès à la conversation vérifiés par ses middlewares) ; l’accueil (appel en cours, sonnerie, refus) passe par l’espace `/social`. Les serveurs ICE sont un STUN public par défaut, ou la liste JSON de `NEXT_PUBLIC_ICE_SERVERS` (pour un TURN derrière un pare-feu strict).',
      ],
      endpoints: [
        {
          method: 'POST',
          path: '/call-invites/adhoc',
          description:
            'Session requise : lance un appel à plusieurs amis `{ friendIds }` (2 à `MAX_CALL_INVITEES`), sans groupe ; renvoie `{ token, title }` pour l’hôte et fait sonner les amis.',
        },
        {
          method: 'GET',
          path: '/call-invites/:token',
          description:
            'Session requise : aperçu d’une invitation (ou jeton hôte adhoc) ; 410 si expirée ou appel terminé.',
        },
      ],
      socketEvents: [
        {
          name: 'call:join',
          direction: 'client-to-server',
          description:
            'Lance l’appel ou y entre (`{ audio, video, flashMinutes? }`) ; l’accusé liste les participants déjà là, à qui se connecter, et `mutedOnArrival`.',
        },
        {
          name: 'call:leave',
          direction: 'client-to-server',
          description:
            'Quitte le direct ; entre amis, raccroche pour les deux.',
        },
        {
          name: 'call:decline',
          direction: 'client-to-server',
          description:
            'Refuse l’appel d’un ami qui sonne (depuis la conversation, ou depuis l’accueil sur l’espace `/social` avec `{ userId }`).',
        },
        {
          name: 'call:media',
          direction: 'client-to-server',
          description: 'Micro ouvert ou coupé, caméra allumée ou éteinte.',
        },
        {
          name: 'call:signal',
          direction: 'client-to-server',
          description:
            'Message WebRTC `{ peerId, data }` pour un autre participant ; relayé en `call:signal` (server-to-client) avec l’expéditeur.',
        },
        {
          name: 'call:react',
          direction: 'client-to-server',
          description:
            'Réaction emoji, rediffusée en `call:reaction` à tous les participants.',
        },
        {
          name: 'call:participants',
          direction: 'server-to-client',
          description:
            'Liste à jour des participants (rôle, micro, caméra, micro bloqué, arrivée), à la connexion puis à chaque changement.',
        },
        {
          name: 'call:ended',
          direction: 'server-to-client',
          description:
            'L’appel est terminé pour vous (l’autre a raccroché ou refusé, sonnerie expirée, plus aucun membre).',
        },
        {
          name: 'call:changed',
          direction: 'server-to-client',
          description:
            'Espace `/social` : l’appel d’une conversation commence, change de participants ou prend fin, pour l’accueil.',
        },
      ],
      models: [],
      routes: ['/amis/[userId]', '/groupes/[groupId]', '/'],
      constants: [
        {
          name: 'MAX_GROUP_CALL_PARTICIPANTS',
          value: '8',
          description:
            'Participants au plus dans un direct de groupe : au-delà, le maillage sature les réseaux mobiles.',
        },
        {
          name: 'RING_TIMEOUT_MS',
          value: '30_000',
          description:
            'Sans réponse au bout de ce délai, un appel entre amis cesse de sonner (serveur).',
        },
        {
          name: 'JOIN_TIMEOUT_MS',
          value: '8000',
          description:
            'Délai d’attente de l’accusé de `call:join` côté front, avant « Le direct ne répond pas, réessayez ».',
        },
        {
          name: 'NEXT_PUBLIC_ICE_SERVERS',
          value:
            'JSON de `RTCIceServer[]` (défaut : `stun:stun.l.google.com:19302`)',
          description: 'Serveurs ICE utilisés par chaque liaison WebRTC.',
        },
        {
          name: 'ENDED_NOTICE_MS',
          value: '3000',
          description:
            'Durée d’affichage de la fin d’un appel survenue hors de sa page.',
        },
      ],
      security: [
        'Les membres signalent sur la connexion du chat, dont les middlewares ont vérifié la session et l’accès à la conversation ; le droit de lancer un appel est relu en base à chaque lancement (`restrictionError` sur l’action `call`).',
        'Un message WebRTC n’est relayé que si l’expéditeur et le destinataire sont tous deux dans l’appel de la même conversation : la signalisation ne sort jamais de l’appel.',
        'Le serveur ne voit ni le son ni l’image : seuls transitent par lui la liste des participants et les messages de mise en relation.',
        'Les appels sont en mémoire seulement : un redémarrage du serveur les termine, aucune donnée d’appel n’est stockée hors de sa trace dans la conversation.',
      ],
    },
    implementation: {
      overview: [
        'Côté serveur, `CallService` garde une `CallRoom` par conversation (participants, histoire, retraits, micros bloqués, tour de parole) ; `CallCoordinator` en orchestre le déroulement, commun aux membres et aux invités ; `CallGateway` expose les événements aux membres ; `CallTransport` achemine les événements vers l’espace principal et vers `/call-guests`. Chaque changement est aussi poussé à `OngoingCallsService`, qui alimente l’accueil.',
        'Côté front, `CallSession` est une classe sans React (lue par `useSyncExternalStore`) qui gère micro, caméra, une `PeerLink` par participant et les mesures de volume. Le magasin `activeCall`, indépendant des pages, garde l’appel actif et sa connexion vivants quand on quitte la conversation ; `ActiveCallLayer`, monté à la racine, joue le son et affiche le mini-appel.',
      ],
      flow: [
        'L’utilisateur touche « Appeler » : `CallProvider.enter` appelle `CallSession.join`, qui crée l’`AudioContext` dans le geste, ouvre le micro, puis émet `call:join`.',
        '`CallGateway.handleJoin` vérifie le droit de lancer (si personne n’est là), puis `CallCoordinator.join` contrôle retrait, doublon d’onglet et capacité avant `CallRoom.join`.',
        'Le coordinateur diffuse `call:participants` à la conversation et met à jour `OngoingCallsService`, qui fait sonner les autres membres via l’espace `/social`.',
        'Le nouvel arrivant ouvre une `PeerLink` vers chaque présent (`initiator`) ; les messages `call:signal` sont relayés ; la négociation parfaite résout les offres croisées (le pair « poli » est celui dont l’identifiant est le plus grand).',
        'À chaque départ, `CallCoordinator.afterDeparture` met fin à l’appel entre amis, ou en groupe s’il n’y reste plus de membre ; la salle vidée produit sa trace (`endIfEmpty`) et la conversation est libérée.',
        'Quand la page de la conversation se ferme, `activeCall.retainSocket` garde sa connexion ouverte ; elle est fermée à la fin de l’appel (`finish`).',
      ],
      decisions: [
        {
          choice:
            'WebRTC en maillage, sans serveur média, avec une limite de 8 participants.',
          reason:
            'Le son ne passe jamais par le serveur (confidentialité, coût nul) ; au-delà de 8, chacun envoyant à chacun, les réseaux mobiles saturent. Un SFU a été écarté pour rester simple.',
        },
        {
          choice:
            'Un émetteur audio et un émetteur vidéo créés une fois pour toutes par liaison.',
          reason:
            'Couper le micro ou allumer la caméra remplace simplement la piste envoyée (`replaceTrack`), sans renégociation ni coupure.',
        },
        {
          choice:
            'La session d’appel et sa connexion vivent hors des pages (`activeCall`).',
          reason:
            'Naviguer dans l’application ne doit pas couper un appel ; la page qui l’a lancé peut se fermer, la session reste jusqu’au raccrochage.',
        },
        {
          choice: 'Un seul onglet par personne dans un même appel.',
          reason:
            'Deux onglets du même utilisateur dans l’appel s’entendraient en écho ; le second est refusé plutôt que de couper le premier.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/call/call.service.ts',
          role: 'La salle d’un appel (`CallRoom`) : participants, capacité, histoire, et le registre des appels en mémoire.',
        },
        {
          repo: 'backend',
          path: 'src/call/call.coordinator.ts',
          role: 'Déroulement commun aux membres et aux invités : entrée, départ, sonnerie, fin, relais WebRTC et trace.',
        },
        {
          repo: 'backend',
          path: 'src/call/call.gateway.ts',
          role: 'Événements Socket.IO des membres et contrôle du droit de lancer un appel.',
        },
        {
          repo: 'backend',
          path: 'src/call/call-transport.ts',
          role: 'Acheminement des événements vers l’espace principal et l’espace des invités.',
        },
        {
          repo: 'backend',
          path: 'src/social/ongoing-calls.service.ts',
          role: 'Appels en cours vus depuis l’accueil, et relais des invitations et des refus.',
        },
        {
          repo: 'frontend',
          path: 'src/features/call/lib/call-session.ts',
          role: 'Session d’appel côté navigateur : micro, caméra, liaisons, volume, état affiché.',
        },
        {
          repo: 'frontend',
          path: 'src/features/call/lib/peer-link.ts',
          role: 'Liaison WebRTC avec un participant, selon la négociation parfaite.',
        },
        {
          repo: 'frontend',
          path: 'src/features/call/lib/active-call.ts',
          role: 'L’appel actif de l’application, indépendant des pages.',
        },
        {
          repo: 'frontend',
          path: 'src/features/call/components/active-call-layer.tsx',
          role: 'Son de l’appel, mini-appel flottant hors de la conversation, et confirmation avant de fermer l’onglet.',
        },
        {
          repo: 'frontend',
          path: 'src/features/call/components/direct-call-view.tsx',
          role: 'Vue de l’appel à deux : on ne voit que l’autre, vignette et plein écran en vidéo.',
        },
      ],
    },
    related: [
      'sonnerie-appel-entrant',
      'trace-appel',
      'invites-externes-appel',
      'moderation-micros-appel',
      'appel-eclair',
      'indicateur-mauvaise-connexion',
      'verrouillage-groupe',
      'bloquer-ami',
    ],
  },
  {
    slug: 'sonnerie-appel-entrant',
    title: 'Sonnerie et refus d’un appel',
    category: 'calls',
    summary:
      'Un appel qui commence sonne chez les autres membres, partout dans l’application ou par notification, et un ami peut le refuser d’un geste.',
    status: 'stable',
    since: '2026-11-25',
    audience: ['user'],
    tags: ['sonnerie', 'appel entrant', 'refuser', 'notification', 'accueil'],
    functional: {
      overview: [
        'Quand un appel commence, il **sonne** chez les autres membres de la conversation : un bandeau en haut de l’écran, sur toutes les pages, avec « Répondre » ou « Rejoindre », et, si l’application est fermée, une **notification push** qui ouvre la conversation et entre dans l’appel.',
        'Entre amis, **refuser** arrête l’appel chez l’appelant aussi. En groupe, ignorer la sonnerie ne fait rien : le direct reste visible sur l’accueil et dans la conversation, où l’on peut le rejoindre plus tard.',
      ],
      rules: [
        'La sonnerie se répète toutes les 2,5 secondes (`RING_INTERVAL_MS`) et le bandeau se retire de lui-même au bout de 30 secondes (`RING_DURATION_MS`).',
        'Un groupe mis en sourdine ne fait pas sonner le début d’un direct : celui-ci reste visible, sans sonnerie. Une invitation explicite à rejoindre le direct sonne toujours.',
        'Pendant les heures calmes, le bandeau s’affiche sans son.',
        'La notification push d’un appel vit 30 secondes (`CALL_PUSH_TTL_S`), avec une urgence haute ; elle mène à la conversation avec `?rejoindre=appel`.',
        'Un appel éclair annonce sa durée dès la sonnerie (« ⚡ Appel éclair · 10 min »).',
        'On ne peut refuser qu’un appel qui vous est destiné : la conversation est déduite de la session, pas fournie par le client.',
      ],
      scenarios: [
        {
          title: 'Refuser l’appel d’un ami',
          steps: [
            'Léa appelle Tom ; le bandeau « Léa vous appelle » apparaît chez Tom, sur la page où il se trouve.',
            'Tom touche « Refuser » : le bandeau disparaît, et l’appel prend fin aussitôt chez Léa.',
            'La trace « refusé » apparaît dans leur conversation.',
          ],
        },
      ],
      edgeCases: [
        'L’utilisateur ouvre la conversation pendant que ça sonne : le bandeau de sonnerie s’efface, le bandeau du direct de la conversation prend le relais.',
        'L’appel est rejoint depuis un autre appareil, ou se termine : la sonnerie cesse.',
        'Un refus arrive alors que l’appel ne sonne plus (déjà décroché) : il est ignoré.',
      ],
    },
    technical: {
      overview: [
        '`OngoingCallsService` reçoit chaque changement de participants et émet `changes$` ; `SocialGateway` en fait `call:changed` pour chaque membre, et `call:started` (plus une notification push) chez ceux qu’il faut faire sonner. Les refus venus de l’accueil remontent par `declines$` jusqu’à `CallCoordinator.decline`.',
      ],
      endpoints: [],
      socketEvents: [
        {
          name: 'call:started',
          direction: 'server-to-client',
          description:
            'Espace `/social` : un appel sonne pour vous (`reason` : `started`, `invited` ou `scheduled`, avec `flashMs` pour un appel éclair).',
        },
        {
          name: 'call:changed',
          direction: 'server-to-client',
          description:
            'Espace `/social` : l’appel d’une conversation commence, change ou prend fin (`call: null`).',
        },
        {
          name: 'call:decline',
          direction: 'client-to-server',
          description:
            'Espace `/social` (`{ userId }` de l’ami) ou connexion du chat : refuse l’appel d’un ami qui sonne.',
        },
      ],
      models: [],
      routes: ['/'],
      constants: [
        {
          name: 'CALL_PUSH_TTL_S',
          value: '30',
          description: 'Durée de vie de la notification push d’un appel.',
        },
        {
          name: 'RING_INTERVAL_MS',
          value: '2500',
          description: 'Rythme de répétition de la sonnerie (front).',
        },
        {
          name: 'RING_DURATION_MS',
          value: '30_000',
          description: 'Durée d’affichage du bandeau de sonnerie (front).',
        },
      ],
      security: [
        'Un refus ne vaut que si l’appel sonne encore, que le refusant n’y est pas et qu’il est membre de la conversation (`CallCoordinator.decline`).',
        'Sur l’espace `/social`, la conversation refusée est calculée à partir de la session (`directKey`), jamais fournie telle quelle.',
      ],
    },
    implementation: {
      overview: [
        'La sonnerie est dérivée de l’état de l’appel : `OngoingCallsService.update` repère le début d’un appel (`startedBy`) ; `SocialGateway.notifyCall` exclut les membres qui ont mis le groupe en sourdine et appelle `ring`, qui émet `call:started` et envoie la notification push construite par `callNotification`.',
      ],
      flow: [
        'Le premier participant entre : `CallCoordinator.broadcastParticipants` appelle `OngoingCallsService.update`.',
        '`changes$` émet avec `startedBy` ; `SocialGateway.notifyCall` envoie `call:changed` à chaque membre et fait sonner les autres.',
        'Côté front, `useIncomingCall` reçoit `call:started` ; `IncomingCallNotifier` affiche le bandeau et joue la sonnerie (sauf heures calmes).',
        'Refus : `declineFriendCall` émet `call:decline` sur `/social` ; `declines$` déclenche `CallCoordinator.decline`, qui note le refus et termine l’appel.',
      ],
      decisions: [
        {
          choice:
            'Faire sonner depuis l’espace `/social`, toujours connecté, plutôt que depuis la conversation.',
          reason:
            'L’appelé n’a pas la conversation ouverte : seule la connexion de l’accueil le joint partout dans l’application.',
        },
        {
          choice: 'Pas de refus en groupe, seulement ignorer.',
          reason:
            'Un direct de groupe ne dépend pas d’une personne : le refus d’un membre n’a pas à l’arrêter.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/social/social.gateway.ts',
          role: 'Annonce des appels sur l’accueil, sonnerie et réception des refus.',
        },
        {
          repo: 'backend',
          path: 'src/social/ongoing-calls.service.ts',
          role: 'Appels en cours, invitations et refus relayés entre l’accueil et le module d’appel.',
        },
        {
          repo: 'backend',
          path: 'src/push/push.notifications.ts',
          role: 'Texte de la notification push d’un appel (`callNotification`).',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/incoming-call.tsx',
          role: 'Bandeau de sonnerie, avec répondre, rejoindre ou refuser.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/hooks/use-incoming-call.ts',
          role: 'L’appel qui sonne pour l’utilisateur connecté, et quand il cesse.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/ongoing-call.tsx',
          role: 'Appel en cours affiché sur l’accueil, avec « Rejoindre » ou « Répondre ».',
        },
      ],
    },
    related: [
      'appels-audio-video',
      'notifications-push',
      'ne-pas-deranger',
      'sourdine-groupe',
      'appel-eclair',
    ],
  },
  {
    slug: 'trace-appel',
    title: 'Trace des appels dans la conversation',
    category: 'calls',
    summary:
      'Chaque appel terminé laisse une trace dans la conversation : audio, vidéo ou éclair, manqué, refusé ou sans réponse, sa durée et qui y était.',
    status: 'stable',
    since: '2026-11-25',
    audience: ['user'],
    tags: ['historique', 'appel manqué', 'durée', 'rappeler'],
    functional: {
      overview: [
        'Quand un appel se termine, une **trace** est déposée dans la conversation, au nom de celui qui l’a lancé. Elle dit s’il était audio, vidéo ou éclair, ce qui s’est passé pour vous (vous y étiez, vous l’avez **manqué**, il a été **refusé**, personne n’a répondu) et sa durée ; en groupe, elle montre aussi qui y était.',
      ],
      rules: [
        'Entre amis, la durée est le temps de conversation, compté depuis la réponse (0 si personne n’a répondu) ; en groupe, c’est la durée du direct.',
        'Les participants sont listés par ordre d’arrivée, le premier étant celui qui a lancé l’appel ; les invités externes y figurent.',
        'Un appel éclair arrivé au bout de son minuteur est indiqué « terminé à l’heure ».',
        'Seule la dernière trace du fil propose de rappeler.',
        'La trace est éphémère comme tout message : un appel manqué attend les absents, puis disparaît après avoir été vu.',
      ],
      scenarios: [
        {
          title: 'Voir un appel manqué',
          steps: [
            'Léa lance le direct du groupe pendant que Tom est absent ; Paul la rejoint.',
            'Le direct se termine ; la trace apparaît dans le fil, à gauche chez Tom, marquée « manqué » avec Léa et Paul.',
          ],
        },
      ],
      edgeCases: [
        'L’appelant raccroche avant toute réponse : la trace est « sans réponse » pour lui, « manqué » pour l’autre.',
        'Un appel coupé par un blocage ou un verrouillage laisse aussi sa trace.',
      ],
    },
    technical: {
      overview: [
        'La trace est un message de la conversation dont le champ `call` porte un `CallSummary` (`startedAt`, `endedAt`, `durationMs`, `participants`, `hadVideo`, `declined`, `flash`). Il est diffusé en `message:new` aux seuls membres de la conversation.',
      ],
      endpoints: [],
      socketEvents: [
        {
          name: 'message:new',
          direction: 'server-to-client',
          description:
            'Trace d’un appel terminé, déposée dans la conversation (membres seulement, jamais aux invités).',
        },
      ],
      models: [],
      routes: ['/amis/[userId]', '/groupes/[groupId]'],
      constants: [],
      security: [
        'La trace n’est envoyée que sur l’espace principal, aux membres de la conversation : les invités externes ne reçoivent aucun message.',
      ],
    },
    implementation: {
      overview: [
        '`CallRoom` tient l’histoire de l’appel tant qu’il dure (début, réponse, personnes passées, vidéo, refus, appel éclair) ; `endIfEmpty` la transforme une seule fois en `CallSummary` quand la salle se vide, et `CallCoordinator.postSummary` l’ajoute à la conversation.',
      ],
      flow: [
        'Le dernier participant part, ou l’appel est terminé pour tous : `CallCoordinator.refresh` appelle `CallRoom.endIfEmpty`.',
        'La salle remet à zéro retraits, micros bloqués, sonneries et tour de parole, et renvoie la trace.',
        '`postSummary` ajoute le message au nom du premier participant, avec ses destinataires (`recipientsOf`), puis l’émet en `message:new`.',
        'Côté front, `CallLogEntry` calcule le ressenti de l’utilisateur (`attended`, `missed`, `alone`, `declined`) et l’affiche.',
      ],
      decisions: [
        {
          choice: 'Une trace par appel, plutôt qu’un journal d’appels séparé.',
          reason:
            'L’appel fait partie de la conversation : il se lit dans le fil, au moment où il a eu lieu, et suit ses règles de durée de vie.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/call/call.service.ts',
          role: 'Histoire de l’appel et production de sa trace (`endIfEmpty`).',
        },
        {
          repo: 'backend',
          path: 'src/call/call.coordinator.ts',
          role: 'Dépôt de la trace dans la conversation (`postSummary`).',
        },
        {
          repo: 'backend',
          path: 'src/call/call.types.ts',
          role: 'Forme de la trace (`CallSummary`).',
        },
        {
          repo: 'frontend',
          path: 'src/features/call/components/call-log-entry.tsx',
          role: 'Affichage de la trace dans le fil, et « rappeler ».',
        },
      ],
    },
    related: [
      'appels-audio-video',
      'appel-eclair',
      'suppression-apres-lecture',
    ],
  },
  {
    slug: 'invites-externes-appel',
    title: 'Inviter une personne externe à un appel',
    category: 'calls',
    summary:
      'Le propriétaire ou un administrateur fait entrer dans le direct du groupe une personne sans compte, par un lien à usage unique valable le temps de l’appel.',
    status: 'stable',
    since: '2026-11-27',
    audience: ['group-owner', 'group-admin', 'guest'],
    tags: [
      'invité',
      'externe',
      'sans compte',
      'lien',
      'QR code',
      'appel de groupe',
    ],
    functional: {
      overview: [
        'Pendant le direct d’un groupe, le propriétaire ou un administrateur peut y inviter **quelqu’un d’extérieur**, même sans compte. Il génère un **lien** (et son QR code) à usage unique ; l’invité l’ouvre (`/appel/<lien>`), voit quel groupe l’invite et qui, choisit le nom sous lequel il apparaîtra, puis entre dans l’appel.',
        'L’invité n’a accès **qu’à l’appel** : ni messages, ni membres, ni rien du groupe. Il apparaît avec la mention « (invité) ». Son accès prend fin avec l’appel ; il peut aussi en être retiré à tout moment.',
      ],
      rules: [
        'Seuls le propriétaire et les administrateurs, **présents dans l’appel**, peuvent créer un lien.',
        'Un lien ne sert qu’une fois ; inutilisé, il expire au bout de 15 minutes (`GUEST_LINK_TTL_MS`), et de toute façon à la fin de l’appel.',
        'Un appel compte au plus 3 invités (`MAX_GUESTS_PER_CALL`), présents et liens en attente confondus.',
        'Le nom de l’invité est obligatoire, de 40 caractères au plus (`GUEST_NAME_MAX_LENGTH`), nettoyé de ses caractères invisibles.',
        'L’auteur d’un lien peut le retirer tant qu’il n’a pas servi.',
        'Quand le dernier membre quitte l’appel, celui-ci prend fin, et ses invités sont déconnectés.',
        'Un invité prend part au tour de parole et aux réactions, mais ne gère rien du direct.',
        'Un invité retiré perd son accès et ne peut plus revenir dans cet appel.',
      ],
      scenarios: [
        {
          title: 'Faire venir un intervenant extérieur',
          steps: [
            'Dans le direct, l’administrateur touche « Ajouter », puis « Inviter quelqu’un d’extérieur » : un lien et son QR code s’affichent.',
            'Il l’envoie à l’intervenant, qui l’ouvre dans son navigateur et voit « Café · invité par Léa » avec le nombre de personnes présentes.',
            'L’intervenant tape son nom et entre : tous le voient dans le direct, marqué « (invité) ».',
            'Le direct se termine : l’intervenant voit un écran de fin qui l’invite à créer son compte.',
          ],
        },
      ],
      edgeCases: [
        'Le lien est déjà utilisé, expiré, inconnu ou l’appel terminé : la même réponse « Ce lien n’est plus valable » est donnée, rien à deviner.',
        'L’invité recharge la page : il revient dans l’appel grâce à son laissez-passer gardé le temps de l’onglet (`sessionStorage`), alors que le lien a déjà servi. Un autre onglet ou appareil n’en hérite pas.',
        'L’invité ouvre l’appel dans un deuxième onglet : l’ancienne connexion cède la place.',
        'Deux personnes ouvrent le même lien en même temps : une seule obtient le laissez-passer.',
        'L’appel est complet au moment d’utiliser le lien : « L’appel est complet pour le moment ».',
      ],
    },
    technical: {
      overview: [
        'Les liens et laissez-passer sont tenus **en mémoire** par `GuestPassStore`, jamais en base. Le lien s’échange, une fois, contre un **laissez-passer** (secret aléatoire de 192 bits) qui identifie l’invité (`guest:<uuid>`, `isGuest: true`) et l’appel auquel il donne accès.',
        'L’invité se connecte à un espace Socket.IO à part, `/call-guests`, en présentant son laissez-passer (`auth.pass`) : cet espace ne connaît que l’appel, alors que le chat, le talkie-walkie et l’accueil sont sur l’espace principal, réservé aux sessions.',
      ],
      endpoints: [
        {
          method: 'POST',
          path: '/call-guests',
          description:
            'Session requise (propriétaire ou administrateur dans l’appel) : crée un lien à usage unique pour l’appel en cours du groupe `{ groupId }`.',
        },
        {
          method: 'GET',
          path: '/call-guests/:token',
          description:
            'Public : aperçu de l’appel (groupe, qui invite, nombre de participants) ; 410 si le lien n’est plus valable.',
        },
        {
          method: 'POST',
          path: '/call-guests/:token/claim',
          description:
            'Public : utilise le lien sous le nom choisi `{ name }` et renvoie le laissez-passer, l’identité d’invité et le groupe.',
        },
        {
          method: 'DELETE',
          path: '/call-guests/:token',
          description: 'Session requise : son auteur retire un lien inutilisé.',
        },
      ],
      socketEvents: [
        {
          name: 'call:join',
          direction: 'client-to-server',
          description:
            'Espace `/call-guests` : entre dans l’appel, laissez-passer revérifié à chaque entrée.',
        },
        {
          name: 'call:removed',
          direction: 'server-to-client',
          description:
            'L’invité a été retiré : il est prévenu, puis sa connexion est fermée.',
        },
        {
          name: 'call:participants',
          direction: 'server-to-client',
          description:
            'Mêmes événements d’appel que les membres (`call:signal`, `call:floor`, `call:flash`…), sur l’espace des invités.',
        },
      ],
      models: [],
      routes: ['/appel/[token]'],
      constants: [
        {
          name: 'GUEST_LINK_TTL_MS',
          value: '15 * 60 * 1000',
          description: 'Durée de validité d’un lien inutilisé (15 minutes).',
        },
        {
          name: 'MAX_GUESTS_PER_CALL',
          value: '3',
          description: 'Invités au plus par appel, liens en attente compris.',
        },
        {
          name: 'GUEST_NAME_MAX_LENGTH',
          value: '40',
          description: 'Longueur maximale du nom de l’invité.',
        },
        {
          name: 'GUEST_TOKEN_BYTES',
          value: '24',
          description:
            'Aléa des jetons (lien et laissez-passer) : 192 bits, 32 caractères en base64url (`GUEST_TOKEN_PATTERN`).',
        },
        {
          name: 'GUEST_NAMESPACE',
          value: '/call-guests',
          description: 'Espace Socket.IO des invités, isolé de celui du chat.',
        },
      ],
      security: [
        'Les deux routes publiques ne donnent accès qu’à l’appel, jamais au groupe ni à ses messages ; l’espace `/call-guests` n’expose que les événements de l’appel, par construction.',
        'Créer un lien exige d’être propriétaire ou administrateur (`assertCanInvite`) **et** présent dans l’appel ; seul son auteur peut le retirer.',
        'Le format des jetons est vérifié (`GUEST_TOKEN_PATTERN`) avant toute recherche ; un lien inconnu, utilisé, expiré ou un appel terminé reçoivent la même réponse (410).',
        'La connexion d’invité refuse tout laissez-passer inconnu, retiré ou dont l’appel est terminé (`CALL_ENDED`) ; la page `/appel/[token]` n’est pas indexée et n’envoie pas de `Referer`.',
        'À la fin de l’appel, liens et laissez-passer sont effacés et les connexions des invités fermées.',
      ],
    },
    implementation: {
      overview: [
        '`CallGuestsService` crée et échange les liens, authentifie les laissez-passer et retire les invités ; `GuestCallGateway` expose l’appel sur `/call-guests` en déléguant au même `CallCoordinator` que les membres. Côté front, `GuestCallPage` enchaîne aperçu (`GuestLobby`), appel (`GuestCallRoom`, même scène que les membres) et écrans de fin (`GuestCallOutcome`) ; `GuestInviteDialog` produit le lien et son QR code.',
      ],
      flow: [
        'L’administrateur dans l’appel ouvre l’invitation : `POST /call-guests` vérifie son rôle, sa présence, le plafond d’invités, et renvoie `{ token, expiresAt }`.',
        'L’invité ouvre `/appel/<token>` : `GET /call-guests/:token` renvoie l’aperçu.',
        'Il choisit son nom : `POST /call-guests/:token/claim` supprime le lien et crée le laissez-passer, que le front garde dans `sessionStorage`.',
        'Le front ouvre une connexion sur `/call-guests` avec `auth.pass` ; le middleware la rattache à la conversation de l’appel et le gateway envoie l’état courant.',
        'L’invité émet `call:join` ; le laissez-passer est revérifié, puis `CallCoordinator.join` l’ajoute comme tout participant.',
        'À la fin de l’appel, `ended$` déclenche `revokeConversation` et `dismissGuests`.',
      ],
      decisions: [
        {
          choice: 'Lien à usage unique échangé contre un laissez-passer.',
          reason:
            'Le lien peut circuler (message, capture) : une fois utilisé, il ne sert plus à personne, tandis que le laissez-passer permet à l’invité de revenir après une coupure.',
        },
        {
          choice: 'Un espace Socket.IO séparé pour les invités.',
          reason:
            'L’isolement est garanti par construction : rien de ce qui vit sur l’espace principal (messages, accueil, talkie-walkie) n’est joignable sans session.',
        },
        {
          choice: 'Tout en mémoire, comme les appels.',
          reason:
            'Un accès d’invité n’a pas de sens hors de l’appel en cours ; un redémarrage efface appels et accès ensemble.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/call/guests/call-guests.controller.ts',
          role: 'Routes de création, aperçu, utilisation et retrait des liens.',
        },
        {
          repo: 'backend',
          path: 'src/call/guests/call-guests.service.ts',
          role: 'Règles des invités : droits, plafond, échange du lien, retrait, fin d’appel.',
        },
        {
          repo: 'backend',
          path: 'src/call/guests/guest-pass-store.ts',
          role: 'Liens et laissez-passer en mémoire, expiration et usage unique.',
        },
        {
          repo: 'backend',
          path: 'src/call/guests/guest-call.gateway.ts',
          role: 'Espace `/call-guests` : authentification par laissez-passer et événements de l’appel.',
        },
        {
          repo: 'backend',
          path: 'src/call/guests/call-guests.constants.ts',
          role: 'Durée des liens, plafond d’invités, format des jetons.',
        },
        {
          repo: 'frontend',
          path: 'src/features/call-guests/components/guest-call-page.tsx',
          role: 'Page de l’invité : aperçu, appel, fin.',
        },
        {
          repo: 'frontend',
          path: 'src/features/call-guests/components/guest-invite-dialog.tsx',
          role: 'Création du lien et de son QR code par l’administrateur.',
        },
        {
          repo: 'frontend',
          path: 'src/features/call-guests/lib/claim-storage.ts',
          role: 'Laissez-passer gardé le temps de l’onglet, pour revenir après un rechargement.',
        },
        {
          repo: 'frontend',
          path: 'src/app/appel/[token]/page.tsx',
          role: 'Route publique `/appel/[token]`, non indexée.',
        },
      ],
    },
    related: [
      'appels-audio-video',
      'moderation-micros-appel',
      'file-prise-de-parole',
      'ajout-membre-non-ami',
    ],
  },
  {
    slug: 'moderation-micros-appel',
    title: 'Gestion du direct : micros, ajouts et retraits',
    category: 'calls',
    summary:
      'Le propriétaire et les administrateurs coupent un micro ou tous, qu’eux seuls peuvent réactiver, font venir des membres ou une personne externe, et retirent qui ils veulent du direct.',
    status: 'stable',
    since: '2026-12-01',
    audience: ['group-owner', 'group-admin', 'call-host'],
    tags: [
      'modération',
      'couper le micro',
      'tout couper',
      'retirer',
      'rajouter',
      'faire sonner',
    ],
    functional: {
      overview: [
        'Pendant le direct d’un groupe, le **propriétaire** et les **administrateurs** présents le gèrent. Ils peuvent **couper le micro** d’un participant, ou **tous les micros** d’un geste : le micro coupé est **bloqué**, son propriétaire ne peut pas le rallumer, et seul quelqu’un qui gère le direct, et pas moins haut que celui qui l’a coupé, peut le réactiver.',
        'Ils peuvent aussi **faire venir** des membres absents (ça sonne chez eux, ils rejoignent d’un toucher : personne n’entre de force) ou inviter une **personne externe**. Enfin, ils peuvent **retirer** quelqu’un du direct : il n’y revient pas de lui-même tant que l’appel dure ; seuls le propriétaire ou un administrateur peuvent l’y rajouter, en le faisant sonner.',
      ],
      rules: [
        'Il faut être dans le direct pour le gérer ; les droits sont relus en base à chaque action.',
        'Nul n’agit sur plus haut ou égal à lui : propriétaire, puis administrateurs, puis hôte, puis membres, puis invités ; nul ne gère le propriétaire, et on n’agit pas sur soi-même.',
        'Un micro bloqué le reste même si la personne revient ou passe par un autre onglet, jusqu’à ce qu’on le réactive ou que l’appel se termine.',
        'Réactiver un micro exige de ne pas être moins haut que celui qui l’a coupé : un hôte ne lève pas le blocage posé par un administrateur.',
        '« Tout couper » et « tout réactiver » ne touchent que les participants sur lesquels on a la main.',
        'Faire venir des membres est réservé au propriétaire et aux administrateurs (pas à l’hôte) ; un membre ne resonne pas avant 30 secondes (`RING_AGAIN_AFTER_MS`), ni s’il est déjà dans le direct.',
        'Un membre retiré voit toujours que le direct a lieu, avec « Retiré par Léa », mais rien ne lui propose d’y entrer ; le faire sonner lève son retrait.',
        'Un invité externe retiré perd sa connexion et son accès, définitivement pour cet appel.',
      ],
      scenarios: [
        {
          title: 'Faire taire tout le monde, puis redonner la parole',
          steps: [
            'L’administrateur touche « Tout couper » : chacun voit « Léa a coupé votre micro », la touche micro indique « Micro bloqué ».',
            'Un membre tente de rallumer son micro : rien ne se passe, l’explication s’affiche.',
            'L’administrateur réactive le micro d’un participant depuis son orbe : celui-ci se rouvre chez lui, avec « Léa a réactivé votre micro ».',
          ],
        },
        {
          title: 'Retirer puis rajouter un membre',
          steps: [
            'Le propriétaire retire Tom du direct : Tom en sort aussitôt, sur tous ses onglets.',
            'Tom voit le direct continuer, sans bouton « Rejoindre ».',
            'Plus tard, le propriétaire ouvre « Ajouter » et fait sonner Tom : son retrait est levé, il peut rejoindre.',
          ],
        },
      ],
      edgeCases: [
        'La cible a quitté le direct entre-temps : « Cette personne a déjà quitté le direct ».',
        'Un administrateur tente d’agir sur un autre administrateur : « Seul le propriétaire peut agir sur un administrateur ».',
        'Le rôle d’un participant change dans le groupe en plein direct : les droits et l’affichage suivent aussitôt.',
        'Un hôte qui a retiré quelqu’un ne peut pas le rajouter lui-même : il faut le propriétaire ou un administrateur.',
        'L’appel se termine : retraits et micros bloqués sont oubliés, le prochain appel repart de zéro.',
      ],
    },
    technical: {
      overview: [
        'Les actions passent par `CallGateway` : `moderatorOf` vérifie la présence dans le direct, relit les rôles du groupe (`ConversationAccessService.group`) et calcule l’autorité (`callAuthority`) ; `canModerateCall` et `canOverrule` (`group-rights.ts`) tranchent ensuite cible par cible. La salle garde `micLocks` et `removedBy` par identifiant d’utilisateur, pas par connexion.',
      ],
      endpoints: [],
      socketEvents: [
        {
          name: 'call:mute',
          direction: 'client-to-server',
          description: 'Coupe et bloque le micro d’un participant (`peerId`).',
        },
        {
          name: 'call:unmute',
          direction: 'client-to-server',
          description:
            'Réactive un micro bloqué, sauf s’il a été coupé de plus haut.',
        },
        {
          name: 'call:mute-all',
          direction: 'client-to-server',
          description: 'Coupe et bloque tous les micros que l’on peut gérer.',
        },
        {
          name: 'call:unmute-all',
          direction: 'client-to-server',
          description: 'Réactive tous les micros bloqués que l’on peut lever.',
        },
        {
          name: 'call:remove',
          direction: 'client-to-server',
          description:
            'Retire un participant ; pour un invité, retire aussi son laissez-passer.',
        },
        {
          name: 'call:ring',
          direction: 'client-to-server',
          description:
            'Fait sonner des membres (`userIds`) pour le direct ; l’accusé renvoie `rungIds`. Lève le retrait des personnes rajoutées.',
        },
        {
          name: 'call:muted',
          direction: 'server-to-client',
          description: 'Votre micro a été coupé et bloqué par `by`.',
        },
        {
          name: 'call:unmuted',
          direction: 'server-to-client',
          description: 'Votre micro a été réactivé par `by`.',
        },
        {
          name: 'call:removed',
          direction: 'server-to-client',
          description:
            'Vous avez été retiré du direct par `by` (reçu par tous vos onglets, et à la connexion tant que l’appel dure).',
        },
        {
          name: 'call:readmitted',
          direction: 'server-to-client',
          description:
            '`by` vous a rajouté : vous pouvez de nouveau rejoindre.',
        },
      ],
      models: ['GroupMember'],
      routes: ['/groupes/[groupId]'],
      constants: [
        {
          name: 'RING_AGAIN_AFTER_MS',
          value: '30_000',
          description:
            'Délai avant de pouvoir refaire sonner un même membre (serveur et front).',
        },
        {
          name: 'GROUP_MAX_MEMBERS',
          value: '50',
          description:
            'Nombre maximal d’identifiants acceptés par `call:ring`.',
        },
      ],
      security: [
        'Chaque action relit les rôles en base ; l’interface n’affiche les commandes que pour adapter l’écran, le serveur revérifie tout.',
        'Il faut être participant du direct (`room.has(client.id)`) pour le gérer ; un propriétaire absent de l’appel ne peut rien y faire.',
        'Un retrait est attaché à l’utilisateur : il bloque l’entrée depuis tout onglet ou appareil (`joinError`).',
        'Seuls de vrais membres du groupe peuvent être appelés par `call:ring`.',
      ],
    },
    implementation: {
      overview: [
        '`CallGateway.moderateOne` et `moderateAll` factorisent les contrôles (présence, autorité, cible) et délèguent l’effet au coordinateur (`mute`, `unmute`, `remove`, `ring`). `CallRoom` applique le blocage au calcul du micro (`mayTalk`) : un micro bloqué reste coupé, quoi que demande le client.',
        'Côté front, `CallSession` réagit aux événements (micro coupé localement, notice sur la scène), `ParticipantOrb` affiche le menu de gestion selon `canModerateCall`, et `AddToCallDialog` liste les membres absents à faire sonner, avec l’accès à l’invitation externe.',
      ],
      flow: [
        'L’administrateur touche « Couper le micro » sur un orbe : le front émet `call:mute` avec le `peerId`.',
        '`moderatorOf` relit le groupe, met à jour la salle et vérifie que l’auteur gère le direct ; `targetError` vérifie la cible.',
        '`CallCoordinator.mute` enregistre le blocage, prévient la cible (`call:muted`) et rediffuse les participants avec `micLockedBy`.',
        'Retrait : `CallRoom.remove` note `removedBy`, le transport prévient tous les onglets de la personne, et l’accueil la voit « retirée ».',
        'Rajout : `call:ring` appelle `room.readmit`, émet `call:readmitted` et fait sonner via `OngoingCallsService.invite`.',
      ],
      decisions: [
        {
          choice: 'Faire sonner plutôt que faire entrer de force un membre.',
          reason:
            'Le micro de chacun est à lui : être rajouté ouvre la porte, mais c’est la personne qui décide d’entrer.',
        },
        {
          choice:
            'Blocages et retraits attachés à l’utilisateur, pas à la connexion.',
          reason:
            'Sinon il suffirait de recharger la page ou d’ouvrir un autre onglet pour y échapper.',
        },
        {
          choice: 'Rangs stricts pour agir, rang égal suffisant pour lever.',
          reason:
            'Deux administrateurs ne se coupent pas l’un l’autre, mais l’un peut lever le micro bloqué par l’autre ; un hôte ne défait jamais ce qu’un administrateur a imposé.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/call/call.gateway.ts',
          role: 'Contrôles de droits et événements de gestion du direct.',
        },
        {
          repo: 'backend',
          path: 'src/social/group-rights.ts',
          role: 'Rangs d’appel et règles `canModerateCall`, `canOverrule`, `callAuthority`.',
        },
        {
          repo: 'backend',
          path: 'src/call/call.service.ts',
          role: 'Micros bloqués, retraits et rajouts dans la salle.',
        },
        {
          repo: 'backend',
          path: 'src/call/call-transport.ts',
          role: 'Envoi des événements de modération à la bonne connexion ou à tous les onglets.',
        },
        {
          repo: 'frontend',
          path: 'src/features/call/components/participant-orb.tsx',
          role: 'Orbe d’un participant et son menu de gestion.',
        },
        {
          repo: 'frontend',
          path: 'src/features/call/components/add-to-call-dialog.tsx',
          role: '« Ajouter au direct » : membres à faire sonner et invitation externe.',
        },
        {
          repo: 'frontend',
          path: 'src/features/call/lib/participants.ts',
          role: 'Mêmes règles de rang côté front, pour n’afficher que les bonnes actions.',
        },
        {
          repo: 'frontend',
          path: 'src/features/call/components/live-banner.tsx',
          role: 'Bandeau du direct : retiré par qui, rajouté par qui.',
        },
      ],
    },
    related: [
      'hote-appel',
      'invites-externes-appel',
      'file-prise-de-parole',
      'moderation-groupe',
      'appels-audio-video',
    ],
  },
  {
    slug: 'file-prise-de-parole',
    title: 'Tour de parole dans un direct',
    category: 'calls',
    summary:
      'Organiser un direct de groupe : une seule personne parle à la fois, les autres demandent la parole et l’obtiennent dans l’ordre, et on peut la retirer à qui la monopolise.',
    status: 'stable',
    since: '2026-12-01',
    audience: ['group-owner', 'group-admin', 'call-host', 'user', 'guest'],
    tags: [
      'tour de parole',
      'file d’attente',
      'main levée',
      'orateur',
      'retirer la parole',
    ],
    functional: {
      overview: [
        'Celui qui gère le direct peut **organiser la parole** : tous les micros se coupent, et chacun **demande la parole** (main levée). Libre, on l’obtient aussitôt ; sinon on prend place dans la **file**, et à la fin du tour, la parole passe au premier de la file sans que personne n’ait à agir.',
        'Le gestionnaire peut aussi **donner la parole** à quelqu’un de précis, hors de la file, ou la **retirer** à l’orateur qui la monopolise : elle passe alors au suivant, et l’orateur voit qui la lui a retirée. Le propriétaire, au sommet, peut toujours la retirer.',
      ],
      rules: [
        'Activer ou désactiver le tour de parole est réservé à qui gère le direct (propriétaire, administrateur, ou hôte en leur absence) ; jamais entre amis.',
        'À l’activation, la parole est libre et tous les micros se coupent ; seul l’orateur peut ouvrir le sien, son micro s’ouvre tout seul quand la parole lui revient.',
        'Chacun, invités compris, peut demander la parole, retirer sa demande, ou rendre la parole s’il l’a.',
        'L’orateur qui quitte le direct passe la parole au suivant ; celui qui part sort de la file.',
        'Retirer ou reprendre la parole n’est possible que sur un orateur moins haut que soi : le propriétaire peut toujours, un administrateur pas sur un autre administrateur.',
        'Donner la parole à quelqu’un dont le micro est bloqué le réactive, sauf si le blocage vient de plus haut que soi.',
        'Une personne dont le micro est bloqué ne peut pas demander la parole : seul qui gère le direct peut la lui donner.',
        'Désactiver le tour de parole laisse les micros coupés, chacun les gère de nouveau ; on ne peut pas libérer une parole organisée par plus haut que soi.',
      ],
      scenarios: [
        {
          title: 'Réunion à tour de rôle',
          steps: [
            'L’administratrice active le tour de parole : tous voient « Léa organise la parole : demandez-la pour parler ».',
            'Paul demande la parole, libre : « Vous avez la parole », son micro s’ouvre. Tom et Inès demandent ensuite : ils sont 1er et 2e de la file.',
            'Paul rend la parole : elle passe à Tom, dont le micro s’ouvre ; celui de Paul se coupe.',
          ],
        },
        {
          title: 'Reprendre la parole à qui la monopolise',
          steps: [
            'Tom parle depuis longtemps ; le propriétaire touche « Retirer la parole » sur la barre du tour.',
            'Le micro de Tom se coupe, avec « Marc vous a retiré la parole » ; la parole passe à Inès.',
          ],
        },
      ],
      edgeCases: [
        'Un hôte tente de reprendre la parole à un administrateur : « Tom a la parole : attendez la fin de son tour ».',
        'Une demande alors que le tour n’est pas activé : « Le tour de parole n’est pas activé dans ce direct ».',
        'Rendre la parole sans l’avoir : « Vous n’avez pas la parole ».',
        'L’hôte qui a activé le tour perd la main à l’arrivée d’un administrateur ; celui-ci peut le désactiver.',
      ],
    },
    technical: {
      overview: [
        'Le tour de parole est un objet `SpeakingFloor` porté par la salle (`CallRoom`) : orateur, file d’attente ordonnée (identifiants d’utilisateurs) et auteur de l’activation. Après chaque changement, la salle coupe le micro de quiconque n’a plus la parole (`silenceWhoMayNotTalk`), et l’état est diffusé à tous (`call:floor`), membres et invités.',
      ],
      endpoints: [],
      socketEvents: [
        {
          name: 'call:floor-mode',
          direction: 'client-to-server',
          description:
            'Active (`true`) ou désactive (`false`) le tour de parole.',
        },
        {
          name: 'call:floor-request',
          direction: 'client-to-server',
          description:
            'Demande la parole (aussitôt si libre, sinon en file) ; aussi sur `/call-guests`.',
        },
        {
          name: 'call:floor-cancel',
          direction: 'client-to-server',
          description: 'Retire sa demande.',
        },
        {
          name: 'call:floor-release',
          direction: 'client-to-server',
          description: 'Rend la parole : elle passe au premier de la file.',
        },
        {
          name: 'call:floor-give',
          direction: 'client-to-server',
          description:
            'Donne la parole à un participant (`peerId`), hors de la file.',
        },
        {
          name: 'call:floor-revoke',
          direction: 'client-to-server',
          description: 'Retire la parole à l’orateur ; elle passe au suivant.',
        },
        {
          name: 'call:floor',
          direction: 'server-to-client',
          description:
            'État du tour (`enabledBy`, `speakerId`, `queue`) ; `null` : parole libre.',
        },
        {
          name: 'call:floor-revoked',
          direction: 'server-to-client',
          description: '`by` vous a retiré la parole.',
        },
      ],
      models: [],
      routes: ['/groupes/[groupId]', '/appel/[token]'],
      constants: [],
      security: [
        'Le serveur applique la règle au micro lui-même : un participant qui n’a pas la parole reste coupé, quoi que demande son client (`CallRoom.setMedia`).',
        'Activer, donner, retirer : droits relus en base et rangs vérifiés (`floorTakeoverError`, `canOverrule`).',
      ],
    },
    implementation: {
      overview: [
        '`SpeakingFloor` est une petite classe pure (`request`, `cancel`, `endTurn`, `give`, `forget`) dont chaque méthode dit si quelque chose a changé ; `CallRoom.updateFloor` l’applique et coupe les micros, `CallCoordinator` diffuse et prévient l’orateur dépossédé. Côté front, `FloorBar` montre l’orateur, la file et les gestes possibles ; `CallSession.handleFloor` ouvre ou coupe le micro local selon l’état reçu.',
      ],
      flow: [
        'Le gestionnaire émet `call:floor-mode` à `true` ; `CallRoom.enableFloor` crée le tour et coupe tous les micros.',
        'Un participant émet `call:floor-request` ; `CallCoordinator.floorForSelf` vérifie qu’il est là, que le tour est actif et que son micro n’est pas bloqué.',
        'Le tour change, la salle coupe qui n’a plus la parole, puis `call:participants` et `call:floor` sont diffusés.',
        'Chez le nouvel orateur, `handleFloor` rallume le micro et annonce « Vous avez la parole ».',
        'Retrait : `call:floor-revoke` termine le tour (`endTurn`) et envoie `call:floor-revoked` à l’ancien orateur.',
      ],
      decisions: [
        {
          choice: 'La parole passe toute seule au suivant.',
          reason:
            'Personne n’a à arbitrer chaque tour : le gestionnaire n’intervient que pour une exception (donner hors file, retirer).',
        },
        {
          choice: 'File tenue par identifiant d’utilisateur.',
          reason:
            'Un rechargement de page ou un changement d’onglet ne fait pas perdre sa place.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/call/speaking-floor.ts',
          role: 'Règles du tour de parole : demande, file, fin de tour, don.',
        },
        {
          repo: 'backend',
          path: 'src/call/call.coordinator.ts',
          role: 'Actions sur le tour, diffusion et avertissement de l’orateur.',
        },
        {
          repo: 'backend',
          path: 'src/call/call.gateway.ts',
          role: 'Événements du tour de parole et contrôle des droits.',
        },
        {
          repo: 'backend',
          path: 'src/call/guests/guest-call.gateway.ts',
          role: 'Demandes de parole des invités.',
        },
        {
          repo: 'frontend',
          path: 'src/features/call/components/floor-bar.tsx',
          role: 'Barre du tour : orateur, file, demander, rendre, donner, retirer.',
        },
        {
          repo: 'frontend',
          path: 'src/features/call/lib/call-session.ts',
          role: 'Micro local ouvert ou coupé selon le tour reçu.',
        },
      ],
    },
    related: ['moderation-micros-appel', 'hote-appel', 'table-ronde'],
  },
  {
    slug: 'hote-appel',
    title: 'Hôte du direct',
    category: 'calls',
    summary:
      'Le simple membre qui lance le direct en est l’hôte : il le gère tant que ni le propriétaire ni un administrateur n’y sont, et perd la main dès que l’un d’eux arrive.',
    status: 'stable',
    since: '2026-12-01',
    audience: ['call-host'],
    tags: ['hôte', 'privilèges', 'gestion du direct', 'rôle'],
    functional: {
      overview: [
        'Quand un simple membre lance le direct d’un groupe, il en devient l’**hôte** (une étoile sur son orbe). En l’absence du propriétaire et des administrateurs, il **gère le direct** à leur place : couper ou réactiver des micros, retirer quelqu’un, organiser la parole. Dès que le propriétaire ou un administrateur est présent, il redevient un participant comme un autre, et retrouve la main s’ils repartent.',
      ],
      rules: [
        'Seul un simple membre peut être hôte ; un propriétaire ou administrateur qui lance le direct garde son propre rôle.',
        'L’hôte reste celui qui a lancé l’appel jusqu’à sa fin, même s’il sort et revient ; personne d’autre ne le devient.',
        'L’hôte gère le direct seulement si aucun propriétaire ni administrateur n’y est présent ; sinon, toute action de gestion est refusée (« Le propriétaire ou un administrateur est dans le direct : c’est lui qui le gère »).',
        'L’hôte agit sur les membres et les invités, jamais sur un administrateur ni le propriétaire.',
        'L’hôte ne peut pas faire venir des membres ni inviter de personne externe : c’est réservé au propriétaire et aux administrateurs.',
        'L’hôte ne lève pas un micro bloqué ni ne libère une parole organisée par un administrateur ou le propriétaire.',
        'L’hôte est prévenu quand il prend ou perd la main (« Vous êtes l’hôte : vous gérez le direct »).',
      ],
      scenarios: [
        {
          title: 'L’hôte cède la main',
          steps: [
            'Paul, simple membre, lance le direct : il en est l’hôte et coupe le micro bruyant de Tom.',
            'L’administratrice Léa arrive : Paul voit « Le propriétaire ou un administrateur est là : il gère le direct », ses commandes disparaissent.',
            'Léa repart : Paul reprend la main.',
          ],
        },
      ],
      edgeCases: [
        'L’hôte a retiré quelqu’un : il ne peut pas le rajouter, seul le propriétaire ou un administrateur le peut.',
        'L’hôte devient administrateur en plein direct : son rôle de groupe prend le dessus aussitôt.',
        'Un invité ne peut jamais être hôte (il ne peut pas lancer d’appel).',
      ],
    },
    technical: {
      overview: [
        'L’histoire de la salle retient `hostId` (le premier entré, s’il n’est ni invité ni dans un appel entre amis). `CallRoom.roleOf` renvoie `host` pour lui s’il est simple membre ; `CallRoom.authorityOf` applique `callAuthority`, qui ramène l’hôte au rang de `member` dès qu’un `owner` ou `admin` est présent.',
      ],
      endpoints: [],
      socketEvents: [
        {
          name: 'call:participants',
          direction: 'server-to-client',
          description:
            'Chaque participant porte son `role` (`owner`, `admin`, `host`, `member`, `guest`), d’où le front déduit qui gère le direct.',
        },
      ],
      models: ['GroupMember'],
      routes: ['/groupes/[groupId]'],
      constants: [],
      security: [
        'L’autorité est recalculée côté serveur à chaque action à partir des rôles relus en base et des présents ; le front ne s’en sert que pour l’affichage.',
        '`call:ring` et la création de liens d’invité refusent explicitement l’hôte (`RING_RESERVED`, `assertCanInvite`).',
      ],
    },
    implementation: {
      overview: [
        'Le rang `host` (2) s’intercale entre `member` (1) et `admin` (3) dans `CALL_RANK` ; tous les contrôles de gestion (`managesCall`, `canModerateCall`, `canOverrule`) le traitent comme les autres gestionnaires, une fois `callAuthority` appliqué. Côté front, `callAuthorityOf` reproduit ce calcul, `ParticipantOrb` affiche l’étoile de l’hôte, et `CallSession` annonce les changements de main.',
      ],
      flow: [
        'Le premier membre entre : `CallRoom.join` fixe `hostId`.',
        'Pour toute action de gestion, `CallGateway.moderatorOf` calcule `room.authorityOf(user)`.',
        'Si un propriétaire ou un administrateur est présent, l’hôte vaut `member` et l’action est refusée avec `HOST_OUTRANKED`.',
        'Côté front, à chaque `call:participants`, `CallSession.handleParticipants` compare l’ancienne et la nouvelle autorité de l’hôte et affiche la notice.',
      ],
      decisions: [
        {
          choice:
            'Une autorité dépendant de qui est présent, pas un rôle figé.',
          reason:
            'Un direct lancé par un membre doit pouvoir être tenu en l’absence des responsables, sans jamais leur faire concurrence quand ils sont là.',
        },
        {
          choice: 'Pas de rajout ni d’invitation externe pour l’hôte.',
          reason:
            'Faire entrer quelqu’un (ou lever un retrait) engage le groupe : cela reste au propriétaire et aux administrateurs.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/social/group-rights.ts',
          role: 'Rang de l’hôte et calcul de l’autorité (`callAuthority`).',
        },
        {
          repo: 'backend',
          path: 'src/call/call.service.ts',
          role: '`hostId`, `roleOf` et `authorityOf` de la salle.',
        },
        {
          repo: 'backend',
          path: 'src/call/call.gateway.ts',
          role: 'Refus des actions de l’hôte en présence d’un responsable, et des rajouts.',
        },
        {
          repo: 'frontend',
          path: 'src/features/call/lib/participants.ts',
          role: 'Calcul de l’autorité côté front (`callAuthorityOf`).',
        },
        {
          repo: 'frontend',
          path: 'src/features/call/components/participant-orb.tsx',
          role: 'Étoile de l’hôte et menu de gestion.',
        },
      ],
    },
    related: [
      'moderation-micros-appel',
      'file-prise-de-parole',
      'organisation-groupe',
    ],
  },
  {
    slug: 'micro-coupe-a-l-arrivee',
    title: 'Micro coupé à l’arrivée',
    category: 'calls',
    summary:
      'Dans un direct de groupe qui compte déjà 3 personnes, qui arrive entre micro coupé : son arrivée n’interrompt personne.',
    status: 'stable',
    since: '2026-12-03',
    audience: ['user', 'guest'],
    tags: ['micro', 'arrivée', 'brouhaha', 'direct de groupe'],
    functional: {
      overview: [
        'Arriver dans un direct déjà animé, micro ouvert, coupe la parole aux autres. Dès que **3 personnes** sont déjà dans le direct, celui qui arrive y entre donc **micro coupé**, avec la notice « 3 personnes déjà là : vous entrez micro coupé ». Il reste libre de l’ouvrir quand il veut parler.',
      ],
      rules: [
        'La règle s’applique en direct de groupe, à partir de 3 personnes déjà présentes (`MUTED_ARRIVAL_FROM`) ; jamais entre amis. On compte des personnes, pas des appareils, et jamais soi-même.',
        'Le micro est coupé avant toute liaison avec les autres : pas un mot ne part par mégarde.',
        'L’arrivant peut rouvrir son micro aussitôt, sauf s’il est bloqué ou que ce n’est pas son tour de parole.',
        'Revenir avec la même connexion (déjà dans le direct) ne recoupe pas le micro.',
        'Le bandeau « En direct » prévient avant d’entrer : « Vous entrerez micro coupé ».',
      ],
      scenarios: [
        {
          title: 'Rejoindre un direct déjà animé',
          steps: [
            'Trois membres discutent dans le direct du groupe.',
            'Inès touche « Rejoindre » : elle entre micro coupé, avec la notice qui explique pourquoi.',
            'Elle touche la touche micro pour intervenir.',
          ],
        },
      ],
      edgeCases: [
        'Micro déjà bloqué ou tour de parole actif : l’arrivant entre coupé pour ces raisons-là, et la notice d’arrivée n’est pas affichée.',
        'Les invités externes comptent parmi les personnes présentes et sont soumis à la même règle.',
      ],
    },
    technical: {
      overview: [
        '`CallRoom.join` calcule `mutedOnArrival` (micro demandé, droit de parler, nouvelle connexion, au moins `MUTED_ARRIVAL_FROM` autres personnes distinctes, `peopleAmong`) et enregistre le participant micro coupé ; l’accusé de `call:join` le renvoie au client, qui coupe sa piste locale avant d’ouvrir les liaisons.',
      ],
      endpoints: [],
      socketEvents: [
        {
          name: 'call:join',
          direction: 'client-to-server',
          description:
            'L’accusé contient `mutedOnArrival: true` quand l’arrivant entre micro coupé.',
        },
      ],
      models: [],
      routes: ['/groupes/[groupId]', '/appel/[token]'],
      constants: [
        {
          name: 'MUTED_ARRIVAL_FROM',
          value: '3 (serveur) ; 4 (front, `src/features/call/lib/config.ts`)',
          description:
            'Personnes déjà présentes à partir desquelles on entre micro coupé. Le serveur applique 3 ; le front n’utilise sa valeur que pour l’annonce du bandeau, et diverge (voir décisions).',
        },
      ],
      security: [
        'Le serveur enregistre lui-même le micro coupé : l’état diffusé aux autres est juste même si le client ignore l’indication.',
      ],
    },
    implementation: {
      overview: [
        'La décision est prise par le serveur, au moment de l’entrée, à partir du nombre de présents ; le front se contente de l’appliquer à sa piste (`CallSession.muteOnArrival`) et de l’annoncer.',
      ],
      flow: [
        'Le client émet `call:join` micro ouvert.',
        '`CallRoom.join` compte les autres présents et, en groupe, à partir de 3, enregistre `audio: false` et renvoie `mutedOnArrival`.',
        'Le client reçoit l’accusé, désactive sa piste micro, affiche la notice, puis ouvre les liaisons.',
      ],
      decisions: [
        {
          choice: 'Décision côté serveur, renvoyée dans l’accusé.',
          reason:
            'Un seul arbitre du nombre de présents au moment exact de l’entrée, même si deux personnes arrivent en même temps.',
        },
        {
          choice:
            'Seuil dupliqué côté front pour l’annonce du bandeau, compté de la même façon.',
          reason:
            'Les deux comptent des personnes distinctes, hors soi-même (`peopleAmong` côté serveur, `otherPeopleInCall` côté client) : une personne présente sur deux appareils compte une fois, et le bandeau annonce exactement ce que le serveur appliquera.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/call/call.service.ts',
          role: 'Seuil `MUTED_ARRIVAL_FROM` et calcul de `mutedOnArrival`.',
        },
        {
          repo: 'backend',
          path: 'src/call/call.types.ts',
          role: 'Accusé `CallJoinAck` avec `mutedOnArrival`.',
        },
        {
          repo: 'frontend',
          path: 'src/features/call/lib/call-session.ts',
          role: 'Coupure de la piste locale et notice à l’entrée.',
        },
        {
          repo: 'frontend',
          path: 'src/features/call/components/live-banner.tsx',
          role: 'Annonce « Vous entrerez micro coupé » avant d’entrer.',
        },
        {
          repo: 'frontend',
          path: 'src/features/call/lib/config.ts',
          role: 'Seuil côté front pour l’annonce.',
        },
      ],
    },
    related: ['appels-audio-video', 'file-prise-de-parole'],
  },
  {
    slug: 'appel-eclair',
    title: 'Appel éclair',
    category: 'calls',
    summary:
      'Un appel dont on choisit la durée avant de le lancer (1 h au plus), avec un minuteur visible de tous, une alerte sonore à l’approche de la fin, et qui se termine tout seul.',
    status: 'stable',
    since: '2026-12-03',
    audience: ['user'],
    tags: [
      'appel éclair',
      'minuteur',
      'durée',
      'chronométré',
      'alerte',
      'fin automatique',
    ],
    functional: {
      overview: [
        'L’**appel éclair** est un point rapide : on choisit sa durée (5, 10, 15, 30 min ou 1 h ; 10 min d’office), puis on appelle. Un **minuteur** visible de tous décompte le temps restant ; à l’heure dite, l’appel **se termine tout seul** pour tout le monde. Moins engageant qu’un appel ordinaire, on ose plus facilement le lancer.',
        'Une minute avant la fin, le minuteur passe à l’ambre, trois notes descendantes retentissent et la scène affiche « Plus qu’une minute : pensez à conclure » ; les 3 dernières secondes, un top sonne chaque seconde. Ces alertes sont jouées chez chacun, elles ne passent pas dans l’appel.',
      ],
      rules: [
        'La durée est un nombre entier de minutes entre 1 et 60 (`FLASH_CALL_MIN_MINUTES`, `FLASH_CALL_MAX_MINUTES`) ; l’interface propose 5, 10, 15, 30 et 60.',
        'Seul celui qui lance l’appel en choisit la durée : rejoindre un appel en cours ne la change pas.',
        'Entre amis, le minuteur part à la réponse ; avant, on affiche la durée prévue. En groupe, il part au lancement.',
        'C’est le serveur qui met fin à l’appel à l’heure dite, quoi que montrent les appareils.',
        'L’appel éclair n’est pas proposé pendant un appel, quand un direct est déjà en cours, quand appeler est interdit, ni en mode simplifié.',
        'La sonnerie et la notification annoncent la durée (« ⚡ Appel éclair · 10 min ») ; sur l’accueil et le bandeau du direct, le temps restant s’affiche.',
        'La trace d’un appel éclair allé au bout est marquée « terminé à l’heure ».',
      ],
      scenarios: [
        {
          title: 'Point rapide de 10 minutes',
          steps: [
            'Léa ouvre l’appel éclair dans le groupe, garde 10 min et lance : tous voient le direct avec son minuteur.',
            'À 1 minute de la fin, chacun entend l’alerte et lit « Plus qu’une minute : pensez à conclure ».',
            '3, 2, 1 : trois tops, puis l’appel se termine tout seul pour tous ; la trace « éclair, terminé à l’heure » apparaît.',
          ],
        },
      ],
      edgeCases: [
        'On rejoint l’appel à moins d’une minute de la fin : l’alerte dont l’heure est passée ne sonne pas après coup.',
        'Durée hors bornes envoyée par un client : « Un appel éclair dure de 1 à 60 minutes ».',
        'L’appel se termine avant l’heure (tous partis) : le minuteur serveur est annulé ; un nouvel appel lancé entre-temps n’est jamais coupé par l’ancien minuteur.',
        'Scène réduite pendant l’annonce : elle ne réapparaît pas, périmée, plus tard (elle s’efface après 10 secondes).',
      ],
    },
    technical: {
      overview: [
        'La durée est passée dans `call:join` (`flashMinutes`), validée par `parseFlashMinutes` et retenue dans l’histoire de la salle (`flashMs`). `CallRoom.flash` en déduit `endsAt` (début, ou réponse entre amis, plus la durée) ; `CallCoordinator.updateFlashTimer` programme la fin côté serveur et `call:flash` diffuse l’état à tous les participants, membres et invités, ainsi qu’à l’accueil.',
      ],
      endpoints: [],
      socketEvents: [
        {
          name: 'call:join',
          direction: 'client-to-server',
          description:
            '`flashMinutes` (entier de 1 à 60) : fait de l’appel lancé un appel éclair.',
        },
        {
          name: 'call:flash',
          direction: 'server-to-client',
          description:
            'Appel éclair en cours `{ durationMs, endsAt }` (`endsAt` à `null` tant que ça sonne), ou `null`.',
        },
        {
          name: 'call:started',
          direction: 'server-to-client',
          description:
            'Espace `/social` : la sonnerie porte `flashMs` pour annoncer la durée.',
        },
      ],
      models: [],
      routes: ['/amis/[userId]', '/groupes/[groupId]'],
      constants: [
        {
          name: 'FLASH_CALL_MIN_MINUTES',
          value: '1',
          description: 'Durée la plus courte acceptée par le serveur.',
        },
        {
          name: 'FLASH_CALL_MAX_MINUTES',
          value: '60',
          description: 'Durée la plus longue acceptée par le serveur.',
        },
        {
          name: 'FLASH_CALL_DURATIONS',
          value: '[5, 10, 15, 30, 60]',
          description: 'Durées proposées par l’interface (minutes).',
        },
        {
          name: 'DEFAULT_FLASH_CALL_MINUTES',
          value: '10',
          description: 'Durée choisie d’office.',
        },
        {
          name: 'FLASH_WARNING_MS',
          value: '60_000',
          description:
            'Avant la fin : minuteur ambre, alerte sonore et annonce.',
        },
        {
          name: 'FLASH_FINAL_MS',
          value: '10_000',
          description: 'Les dernières secondes : le minuteur palpite.',
        },
        {
          name: 'FLASH_PIP_SECONDS',
          value: '[3, 2, 1]',
          description: 'Secondes avant la fin où un top retentit.',
        },
      ],
      security: [
        'La durée est validée côté serveur (entier, bornes) ; une valeur invalide refuse l’entrée.',
        'Le serveur fait foi pour la fin : un client qui ignorerait son minuteur est tout de même sorti de l’appel.',
      ],
    },
    implementation: {
      overview: [
        'Le serveur détient la vérité (heure de fin, minuteur `setTimeout` par conversation) ; le front affiche le décompte (`FlashCountdown` en grand sur la scène, `FlashTimer` compact ailleurs, via `useFlashCountdown`) et programme localement les alertes sonores (`CallSession.scheduleFlashAlerts`).',
      ],
      flow: [
        'L’utilisateur choisit la durée dans `FlashCallSheet` ; `startFlashCall` appelle `CallSession.join(minutes)`, qui émet `call:join` avec `flashMinutes`.',
        '`CallGateway.handleJoin` valide la durée ; `CallRoom.join` la retient à la création de l’histoire.',
        'À chaque rafraîchissement, `updateFlashTimer` programme la fin dès que `endsAt` est connu (entre amis : à la réponse) et `call:flash` est diffusé.',
        'Chaque client recale ses alertes sur `endsAt` (son « ending » à −60 s, « pip » à −3, −2, −1 s).',
        'À l’heure dite, si c’est toujours le même appel, `markRanOut` puis `end` terminent l’appel pour tous ; la trace porte `flash.ranOut`.',
      ],
      decisions: [
        {
          choice: 'Fin décidée par le serveur.',
          reason:
            'Les horloges des appareils divergent et un onglet peut être en veille : seule une fin centrale garantit que l’appel s’arrête pour tous en même temps.',
        },
        {
          choice: 'Alertes jouées localement, hors de l’appel.',
          reason:
            'Chacun entend l’alerte chez soi sans la diffuser dans le son de l’appel ni gêner les autres.',
        },
        {
          choice: 'Entre amis, minuteur à partir de la réponse.',
          reason:
            'La sonnerie ne doit pas consommer le temps de conversation choisi.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/call/flash-call.ts',
          role: 'Bornes et validation de la durée.',
        },
        {
          repo: 'backend',
          path: 'src/call/call.coordinator.ts',
          role: 'Minuteur de fin côté serveur (`updateFlashTimer`).',
        },
        {
          repo: 'backend',
          path: 'src/call/call.service.ts',
          role: 'Durée retenue et calcul de l’heure de fin (`CallRoom.flash`).',
        },
        {
          repo: 'frontend',
          path: 'src/features/call/lib/flash-call.ts',
          role: 'Durées proposées et seuils d’alerte.',
        },
        {
          repo: 'frontend',
          path: 'src/features/call/components/flash-call-sheet.tsx',
          role: 'Choix de la durée avant de lancer l’appel.',
        },
        {
          repo: 'frontend',
          path: 'src/features/call/components/flash-countdown.tsx',
          role: 'Grand minuteur de la scène, avec la piste du temps.',
        },
        {
          repo: 'frontend',
          path: 'src/features/call/lib/call-session.ts',
          role: 'Alertes sonores et annonce de fin (`scheduleFlashAlerts`).',
        },
      ],
    },
    related: [
      'appels-audio-video',
      'sonnerie-appel-entrant',
      'trace-appel',
      'mode-simplifie',
    ],
  },
  {
    slug: 'indicateur-mauvaise-connexion',
    title: 'Indicateur de mauvaise connexion',
    category: 'calls',
    summary:
      'Un badge « Réseau faible » sous l’orbe de l’interlocuteur dont la voix arrive mal, ou « Votre réseau est faible » quand le problème vient de chez soi.',
    status: 'stable',
    since: '2026-11-30',
    audience: ['user', 'guest'],
    tags: ['réseau', 'qualité', 'connexion faible', 'getStats', 'signal'],
    functional: {
      overview: [
        'Pendant un appel, quand la voix d’un participant arrive mal (elle hache, arrive en retard), une petite icône de signal faible et la mention **« Réseau faible »** apparaissent sous son orbe : on comprend pourquoi, au lieu de demander « tu m’entends ? ». Si toutes les liaisons faiblissent à la fois, c’est votre propre réseau : la mention **« Votre réseau est faible »** s’affiche alors une seule fois, sur votre orbe.',
      ],
      rules: [
        'La qualité de chaque liaison est mesurée toutes les 2 secondes (`QUALITY_INTERVAL_MS`).',
        'Une liaison est faible si le son reconstitué dépasse 6 %, les pertes 5 %, la gigue 80 ms ou l’aller-retour 500 ms.',
        'Le badge apparaît après 2 mesures faibles d’affilée et disparaît après 3 bonnes : pas de clignotement.',
        'Une liaison coupée (chemin réseau perdu) compte d’emblée comme faible.',
        'Si toutes vos liaisons, deux au moins, faiblissent ensemble, seul « Votre réseau est faible » est affiché.',
        'L’indicateur ne repose que sur ce que reçoit votre navigateur : chacun voit sa propre perception.',
      ],
      scenarios: [
        {
          title: 'Comprendre une voix qui hache',
          steps: [
            'Pendant le direct, la voix de Tom se met à hacher.',
            'Quelques secondes plus tard, « Réseau faible » apparaît sous son orbe ; une infobulle explique que sa voix peut hacher.',
            'Le réseau de Tom se rétablit : le badge s’efface en douceur.',
          ],
        },
      ],
      edgeCases: [
        'Appel à deux : une seule liaison, donc jamais « Votre réseau est faible » ; seul le badge de l’autre peut apparaître.',
        'Première mesure d’une liaison : elle ne sert que de point de départ et ne déclenche rien.',
        'Liaison fermée pendant une mesure : la mesure est ignorée, la suivante reprend.',
      ],
    },
    technical: {
      overview: [
        'Entièrement côté front, sans échange avec le serveur : `CallSession` lit périodiquement `RTCPeerConnection.getStats()` de chaque `PeerLink`, et `LinkQuality` en déduit l’état (faible ou non) avec une hystérésis. L’état affiché (`weakPeerIds`, `isOwnNetworkWeak`) ne change que si l’état change.',
      ],
      endpoints: [],
      socketEvents: [],
      models: [],
      routes: ['/amis/[userId]', '/groupes/[groupId]', '/appel/[token]'],
      constants: [
        {
          name: 'QUALITY_INTERVAL_MS',
          value: '2000',
          description: 'Intervalle de mesure de chaque liaison.',
        },
        {
          name: 'THRESHOLDS',
          value:
            '{ concealment: 0.06, loss: 0.05, jitter: 0.08, roundTrip: 0.5 }',
          description:
            'Seuils de son reconstitué, de pertes, de gigue (s) et d’aller-retour (s) au-delà desquels la mesure est faible.',
        },
        {
          name: 'WEAK_AFTER',
          value: '2',
          description: 'Mesures faibles d’affilée avant d’afficher le badge.',
        },
        {
          name: 'GOOD_AFTER',
          value: '3',
          description: 'Mesures bonnes d’affilée avant de le retirer.',
        },
      ],
      security: [
        'Aucune donnée de qualité n’est envoyée au serveur ni aux autres participants.',
      ],
    },
    implementation: {
      overview: [
        '`link-quality.ts` regroupe des fonctions et une classe pures, sans React ni WebRTC, faciles à tester : `readLinkSample` lit l’audio entrant (`inbound-rtp`) et la paire de candidats en service, en ne gardant que l’écart avec la mesure précédente ; `isWeakSample` applique les seuils ; `LinkQuality` ajoute l’hystérésis.',
      ],
      flow: [
        'À l’entrée dans l’appel, `CallSession.join` lance `measureLinks` toutes les `QUALITY_INTERVAL_MS`.',
        'Pour chaque liaison, `getStats` est lu ; une liaison interrompue est notée faible directement (`observe(true)`), sinon la mesure est enregistrée (`record`).',
        'Si un état a changé, `updateNetwork` recalcule `weakPeerIds` et `isOwnNetworkWeak`.',
        '`WeakNetworkBadge` (dans `participant-orb.tsx`) apparaît ou disparaît sous l’orbe concerné.',
      ],
      decisions: [
        {
          choice:
            'Mesurer ce qu’on entend vraiment (son reconstitué) plutôt que le seul débit.',
          reason:
            'Le son « rebouché » par le navigateur faute de paquets est ce qui fait hacher la voix : c’est le symptôme perçu.',
        },
        {
          choice: 'Hystérésis (2 mauvaises, 3 bonnes).',
          reason:
            'Un badge qui clignote à chaque à-coup inquiète plus qu’il n’informe.',
        },
        {
          choice:
            'Attribuer la faiblesse à soi quand toutes les liaisons faiblissent.',
          reason:
            'Mieux vaut un seul message juste sur son propre orbe que d’accuser chacun des autres.',
        },
      ],
      files: [
        {
          repo: 'frontend',
          path: 'src/features/call/lib/link-quality.ts',
          role: 'Lecture des statistiques, seuils et hystérésis.',
        },
        {
          repo: 'frontend',
          path: 'src/features/call/lib/call-session.ts',
          role: 'Mesure périodique des liaisons et état affiché.',
        },
        {
          repo: 'frontend',
          path: 'src/features/call/lib/peer-link.ts',
          role: 'Accès aux statistiques et à l’état d’interruption de la liaison.',
        },
        {
          repo: 'frontend',
          path: 'src/features/call/components/participant-orb.tsx',
          role: 'Badge « Réseau faible » sous l’orbe.',
        },
        {
          repo: 'frontend',
          path: 'src/features/call/components/direct-call-view.tsx',
          role: 'Badge sur la vue de l’appel à deux.',
        },
      ],
    },
    related: ['appels-audio-video'],
  },
  {
    slug: 'vocal-pendant-appel',
    title: 'Écouter un vocal pendant un appel',
    category: 'calls',
    summary:
      'En plein appel, on écoute un vocal reçu : l’appel baisse le temps de la lecture, sans que les autres l’entendent, puis reprend son volume.',
    status: 'stable',
    since: '2026-12-08',
    audience: ['user'],
    tags: ['appel', 'vocal', 'atténuation', 'volume', 'écouteur', 'mini-appel'],
    functional: {
      overview: [
        'Pendant un appel ou un direct, on peut lancer n’importe quel vocal (conversation, file de l’accueil, note d’invitation, réécoute avant envoi…). Le son de l’appel **baisse en fondu** le temps de la lecture, sans se couper : on suit le vocal tout en gardant une oreille sur l’appel. À la fin, ou en pause, l’appel **remonte en douceur**.',
        'Le vocal joue **pour soi seul** : il n’est jamais envoyé dans l’appel. Il sort là où sort l’appel : à l’oreille si l’appel est à l’écouteur, sur le haut-parleur sinon. Le mini-appel affiche « **Vocal en cours · appel baissé** » (ou « direct baissé ») tant que dure la lecture.',
      ],
      rules: [
        'L’appel baisse à 25 % de son volume (`DUCKED_LEVEL`) pendant la lecture ; il n’est jamais coupé, et le micro reste tel quel.',
        'La baisse se fait en 250 ms, la remontée en 600 ms ; entre deux vocaux enchaînés (tonalité, annonce du podcast), l’appel reste baissé.',
        'L’appel remonte 800 ms après la fin du dernier vocal (`RELEASE_DELAY_MS`), pour ne pas « pomper » d’un vocal à l’autre.',
        'Le vocal suit la sortie de l’appel (haut-parleur ou écouteur) et son volume à l’oreille ; hors appel, il retrouve la sortie par défaut.',
      ],
      scenarios: [
        {
          title: 'Écouter un vocal reçu en plein appel',
          steps: [
            'Léa est en appel avec Tom ; elle réduit l’appel en mini-appel et ouvre la conversation du groupe Rando.',
            'Elle lance le vocal de Sam : la voix de Tom baisse en fondu, le mini-appel affiche « Vocal en cours · appel baissé ».',
            'Tom n’entend pas le vocal. Léa entend toujours Tom, plus bas, et peut lui répondre.',
            'Le vocal se termine : la voix de Tom remonte en douceur.',
          ],
        },
      ],
      edgeCases: [
        'Un vocal déjà en cours au moment où l’appel commence : l’appel démarre déjà baissé.',
        'L’appel se termine pendant le vocal : la lecture continue normalement, sur la sortie par défaut.',
        'Haut-parleur sans casque : l’annulation d’écho du navigateur retire du micro ce que l’appareil joue ; un casque reste la garantie la plus sûre.',
        'Safari iOS impose le volume des lecteurs : l’appel n’y baisse pas, le reste fonctionne.',
        'Onglet caché ou écran verrouillé : le fondu, réglé sur l’horloge, aboutit quand même.',
      ],
    },
    technical: {
      overview: [
        'Entièrement côté navigateur, sans échange avec le serveur. Un petit magasin partagé, `callAudioFocus`, relie la couche de l’appel (qui publie sa sortie et suit l’état « baissé ») aux lecteurs audio (qui tiennent la baisse le temps de leur lecture).',
      ],
      endpoints: [],
      socketEvents: [],
      models: [],
      routes: [],
      constants: [
        {
          name: 'DUCKED_LEVEL',
          value: '0.25',
          description: 'Part du volume de l’appel gardée pendant un vocal.',
        },
        {
          name: 'DUCK_FADE_MS / RESTORE_FADE_MS',
          value: '250 / 600',
          description: 'Durées du fondu de baisse et de remontée.',
        },
        {
          name: 'RELEASE_DELAY_MS',
          value: '800',
          description:
            'Délai avant que l’appel remonte après le dernier vocal (enchaînements).',
        },
      ],
      security: [
        'Le vocal n’entre jamais dans la connexion WebRTC : seule la piste du micro est envoyée, la lecture reste locale.',
      ],
    },
    implementation: {
      overview: [
        'Tous les lecteurs audio passent par `useAudioPlayer`, qui appelle `useVoiceOverCall` : la fonctionnalité couvre donc chaque vocal de l’application sans toucher à chacun. Le son de l’appel reste porté par un `<audio>` par participant (`RemoteAudio`), dont le volume suit un fondu réglé sur l’horloge (`fadeVolume`).',
      ],
      flow: [
        '`CallAudio` calcule la sortie de l’appel (`resolveCallOutput` : appareil et volume) et la publie par `callAudioFocus.setOutput`.',
        'Un lecteur passe en lecture : `useVoiceOverCall` l’oriente vers cette sortie (`applySink`) et appelle `callAudioFocus.hold()` ; `isDucked` devient vrai.',
        'Chaque `RemoteAudio` voit `isDucked` et baisse son volume en fondu ; `CallMiniCard` affiche l’état.',
        'En lecture enchaînée, `VoicePlaybackProvider` tient aussi la baisse pendant la tonalité et l’annonce ; son contexte audio suit la même sortie.',
        'La lecture s’arrête : le lecteur rend la main ; 800 ms plus tard, sans autre lecture, l’appel remonte en fondu.',
      ],
      decisions: [
        {
          choice:
            'Baisser le volume des `<audio>` de l’appel plutôt que passer par Web Audio.',
          reason:
            'Brancher un flux WebRTC distant dans un contexte audio est fragile (silence sur certains navigateurs) ; le volume de l’élément suffit et reste compatible avec le choix de sortie (`setSinkId`).',
        },
        {
          choice:
            'Un magasin partagé tenu par jetons (`hold`), plutôt qu’un booléen.',
          reason:
            'Plusieurs lecteurs peuvent se relayer (enchaînement, aperçu) : l’appel ne remonte que quand plus aucun ne joue, sans que les lecteurs se connaissent.',
        },
        {
          choice:
            'Fondu réglé sur un minuteur, pas sur `requestAnimationFrame`.',
          reason:
            'L’affichage est suspendu écran verrouillé : l’appel pourrait rester baissé.',
        },
      ],
      files: [
        {
          repo: 'frontend',
          path: 'src/features/call/lib/call-audio-focus.ts',
          role: 'Magasin partagé : sortie de l’appel et baisse tenue par les lecteurs.',
        },
        {
          repo: 'frontend',
          path: 'src/features/call/lib/audio-output.ts',
          role: 'Choix de la sortie, orientation d’un lecteur ou d’un contexte audio, fondu de volume.',
        },
        {
          repo: 'frontend',
          path: 'src/features/call/hooks/use-call-audio-focus.ts',
          role: '`useVoiceOverCall` : un lecteur qui joue baisse l’appel et sort au même endroit.',
        },
        {
          repo: 'frontend',
          path: 'src/features/call/components/active-call-layer.tsx',
          role: 'Publie la sortie de l’appel et applique la baisse à chaque participant.',
        },
        {
          repo: 'frontend',
          path: 'src/features/call/components/call-mini.tsx',
          role: 'Indicateur « Vocal en cours · appel baissé ».',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/hooks/use-audio-player.ts',
          role: 'Lecteur commun à tous les vocaux, branché sur `useVoiceOverCall`.',
        },
      ],
    },
    related: [
      'appels-audio-video',
      'lecture-enchainee',
      'file-ecoute-accueil',
      'podcast-groupe',
    ],
  },
];
