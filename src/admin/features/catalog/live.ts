import type { FeatureDoc } from '../feature-catalog.types';

/** Temps réel & diffusion : talkie-walkie, écoute ensemble, tour de table, annonces, planification. */
export const liveFeatures: FeatureDoc[] = [
  {
    slug: 'talkie-walkie',
    title: 'Talkie-walkie',
    category: 'live',
    summary:
      'Pendant qu’on maintient le micro, ceux qui ont la conversation ouverte entendent la voix en direct ; le même enregistrement part ensuite comme vocal.',
    status: 'stable',
    since: '2026-11-27',
    audience: ['user'],
    tags: [
      'talkie-walkie',
      'direct',
      'push-to-talk',
      'vocal',
      'temps réel',
      'PCM',
      'heures calmes',
    ],
    functional: {
      overview: [
        'Le **talkie-walkie** prolonge le geste d’enregistrement d’un vocal : si au moins une autre personne a la conversation ouverte (ami ou groupe), elle entend la voix au fil de l’eau, pendant qu’on parle. Personne n’a rien à activer : le direct se déclenche tout seul dès qu’il y a un auditeur.',
        'Le même enregistrement part ensuite comme un vocal ordinaire, avec le même identifiant : les absents le reçoivent comme d’habitude, et ceux qui l’ont entendu presque en entier en direct le voient déjà « écouté ».',
      ],
      rules: [
        'Une seule voix à la fois par conversation : si quelqu’un parle déjà, la demande est refusée (« Sarah parle · votre vocal suivra ») et l’enregistrement continue en vocal classique.',
        'Le direct n’est demandé que si quelqu’un d’autre a la conversation ouverte ; seul, l’enregistrement reste un vocal classique (refus `alone`).',
        'Les personnes en **heures calmes** n’entendent rien en direct : elles recevront le vocal, sans bruit. Si tous les présents sont en heures calmes, le direct est refusé (`quiet`) et la légende l’indique (« Sarah est en mode calme · votre vocal l’attendra »).',
        'Il faut avoir le droit d’envoyer un vocal dans la conversation (restriction `voice` d’un groupe, amitié, blocage) ; ce droit est relu en base à chaque demande, et une restriction posée en pleine prise de parole coupe le direct.',
        'Le direct est impossible pendant une écoute ensemble dans la même conversation (refus `together`), pendant un appel (le talkie se met en retrait) et pour un vocal à vue unique, programmé, « à écouter ensemble » ou qui complète le vocal précédent.',
        'Une prise de parole dure au plus 5 minutes (`MAX_TALK_MS`) et ne peut dépasser le débit d’une voix ; au-delà, le serveur la coupe, l’enregistrement continuant en vocal.',
        'Mettre l’enregistrement en pause ou l’arrêter pour le réécouter coupe le direct : le vocal partira plus tard, comme un message ordinaire, avec un nouvel identifiant.',
        'Le vocal compte comme écouté si l’auditeur a joué au moins 80 % du son reçu en direct (`HEARD_RATIO`) et que l’orateur n’a pas annulé.',
        'Chaque auditeur peut **couper le direct** sur son appareil ; la préférence est gardée dans le navigateur.',
      ],
      scenarios: [
        {
          title: 'Parler en direct à un ami présent',
          steps: [
            'Paul a la conversation ouverte ; chez Sarah, le bouton du micro indique « Maintenir pour parler en direct — Paul est là ».',
            'Sarah maintient le micro : la légende passe à « En direct · Paul vous entend ».',
            'Chez Paul, une bulle « en direct » apparaît dans le fil et la voix de Sarah est jouée au fil de l’eau ; un vocal en cours de lecture se met en pause.',
            'Sarah relâche : le direct se termine et le vocal arrive chez Paul, déjà marqué écouté.',
          ],
        },
        {
          title: 'Quelqu’un parle déjà',
          steps: [
            'Dans un groupe, Paul parle en direct.',
            'Sarah maintient à son tour le micro : la légende indique « Paul parle · votre vocal suivra ».',
            'Sarah enregistre normalement ; son vocal part à la fin comme un message ordinaire.',
          ],
        },
      ],
      edgeCases: [
        'Le navigateur n’autorise pas encore le son (aucun geste sur la page) : la bulle propose « Touchez pour écouter » ; le son reçu avant ce geste n’est pas joué et ne compte pas comme entendu.',
        'L’auditeur ouvre la conversation pendant que quelqu’un parle : il entend la suite (sauf en heures calmes, où il est ajouté aux personnes qui attendront le vocal).',
        'L’orateur relâche avant la réponse du serveur : la fin est envoyée dès l’accord reçu ; le son capté pendant l’attente (2 s au plus) part d’abord.',
        'Un client figé n’envoie plus de son : après 4 s sans morceau (`TALK_IDLE_TIMEOUT_MS`), le serveur libère le canal.',
        'Vocal trop court ou annulé : la fin est annoncée avec `cancelled: true`, et rien n’est compté comme entendu.',
        'Déconnexion de l’orateur : le canal est libéré et la fin annoncée à tous.',
      ],
    },
    technical: {
      overview: [
        'Le talkie-walkie passe par la connexion Socket.IO de la conversation (celle du chat). Le serveur ne stocke aucun son : il vérifie le droit de parler, tient un canal en mémoire par conversation (`TalkieService`, une voix à la fois) et relaie les morceaux aux autres connexions de la conversation, en excluant les salles des personnes en heures calmes.',
        'Le son est du **PCM 16 bits mono à 16 kHz** (environ 32 ko/s), envoyé en morceaux binaires de 80 ms capturés par un AudioWorklet ; le vocal enregistré en parallèle par `MediaRecorder` part ensuite par `message:send` avec le même id.',
      ],
      endpoints: [],
      socketEvents: [
        {
          name: 'talkie:start',
          direction: 'client-to-server',
          description:
            'Demande la parole pour le vocal `{ id }` ; accusé `TalkStartAck` : `{ ok: true, listeners, deferred }` ou refus `alone`, `quiet`, `busy`, `together`, `forbidden`, `invalid`.',
        },
        {
          name: 'talkie:chunk',
          direction: 'client-to-server',
          description:
            'Morceau de son binaire (16 Kio au plus, nombre pair d’octets), accepté seulement de la connexion qui a la parole.',
        },
        {
          name: 'talkie:end',
          direction: 'client-to-server',
          description:
            'Fin de la prise de parole ; `{ cancelled: true }` si le vocal ne suivra pas.',
        },
        {
          name: 'talkie:started',
          direction: 'server-to-client',
          description:
            'Une prise de parole commence (`{ id, user }`), aussi envoyée à qui arrive en cours de route.',
        },
        {
          name: 'talkie:chunk',
          direction: 'server-to-client',
          description: 'Morceau de voix relayé (`{ id, audio }`).',
        },
        {
          name: 'talkie:ended',
          direction: 'server-to-client',
          description:
            'Fin du direct (`{ id, user, cancelled }`), envoyée à toute la conversation, orateur compris (coupure côté serveur).',
        },
      ],
      models: ['QuietMode', 'Friendship', 'UserBlock', 'GroupMember'],
      routes: ['/amis/[userId]', '/groupes/[groupId]'],
      constants: [
        {
          name: 'TALKIE_SAMPLE_RATE',
          value: '16000',
          description: 'Fréquence d’échantillonnage du son transmis (Hz).',
        },
        {
          name: 'MAX_CHUNK_BYTES',
          value: '16 * 1024',
          description: 'Taille maximale d’un morceau de son accepté.',
        },
        {
          name: 'MAX_TALK_MS',
          value: '5 * 60 * 1000',
          description: 'Durée maximale d’une prise de parole, comme un vocal.',
        },
        {
          name: 'BURST_ALLOWANCE_MS',
          value: '3000',
          description:
            'Avance tolérée sur le débit normal (son capté avant l’accord du serveur).',
        },
        {
          name: 'TALK_IDLE_TIMEOUT_MS',
          value: '4000',
          description:
            'Sans nouveau son pendant ce délai, la prise de parole est close.',
        },
        {
          name: 'HEARD_RATIO',
          value: '0.8',
          description:
            'Part du direct à avoir jouée pour que le vocal compte comme écouté (client).',
        },
        {
          name: 'START_TIMEOUT_MS',
          value: '3000',
          description:
            'Délai d’attente de la réponse à `talkie:start` (client).',
        },
      ],
      security: [
        'Les droits (accès à la conversation, restriction `voice`) sont relus en base à chaque `talkie:start`, et vérifiés en mémoire à chaque morceau : une restriction en cours de route coupe le direct.',
        'Seule la connexion (onglet) qui a la parole peut envoyer des morceaux ; les autres sont ignorés.',
        'Le débit est borné (voix 16 kHz + 3 s d’avance) et la durée limitée ; tout dépassement clôt la prise de parole.',
        'Les morceaux ne sortent jamais de la salle Socket.IO de la conversation, et ne sont relayés ni aux personnes en heures calmes ni conservés.',
        'L’id de prise de parole doit respecter `^[\\w-]{1,64}$`, comme un id de message.',
      ],
    },
    implementation: {
      overview: [
        'Côté serveur, `TalkieGateway` orchestre la prise de parole et `TalkieService` tient le canal de chaque conversation (`Map` en mémoire) avec le compte des octets reçus pour borner le débit. Le module `TalkieModule` héberge aussi l’écoute ensemble : les deux partagent le principe « une seule chose en direct à la fois ».',
        'Côté client, `TalkieSession` est une classe indépendante de React, lue via `useSyncExternalStore` dans `TalkieProvider`. La capture passe par un AudioWorklet (`public/talkie-capture.worklet.js`) branché sur le micro déjà ouvert par l’enregistrement du vocal ; la lecture par `LivePlayer`, qui programme chaque morceau à la suite avec une avance de 150 ms pour absorber les à-coups du réseau.',
      ],
      flow: [
        'Au toucher du micro, `VoiceDock` crée l’id du futur vocal et appelle `talkieSession.begin(id)` si quelqu’un est présent, puis démarre l’enregistrement.',
        'Le client émet `talkie:start` ; le son capté en attendant (25 morceaux au plus) est mis de côté.',
        'Le serveur relit les droits, refuse si une écoute ensemble est en cours, calcule les présents (`getOnlineUsers`) et les personnes en heures calmes, puis réserve le canal (`claim`) et émet `talkie:started` aux auditeurs.',
        'Accepté, le client vide sa file d’attente puis envoie un `talkie:chunk` toutes les 80 ms ; le serveur vérifie chaque morceau (`accept`) et le relaie, en réarmant le minuteur d’inactivité.',
        'Chez l’auditeur, `LivePlayer` joue chaque morceau et la session compte les octets reçus et joués.',
        'Au relâcher, le client émet `talkie:end` puis envoie le vocal par `message:send` avec le même id ; le serveur libère le canal et émet `talkie:ended`.',
        'Si l’auditeur a joué au moins 80 % du son, il émet `voice:progress` (100 %) et `voice:listened` dès que le vocal correspondant arrive (`message:new`).',
      ],
      decisions: [
        {
          choice:
            'Relayer du PCM brut plutôt qu’un flux compressé ou une connexion WebRTC.',
          reason:
            'Le relais par la connexion du chat évite toute négociation pair à pair et reste simple à borner côté serveur (débit, durée, droits) ; 32 ko/s restent raisonnables pour une voix.',
        },
        {
          choice:
            'Le même enregistrement part ensuite comme vocal, avec l’id du direct.',
          reason:
            'Les absents ne perdent rien, et l’id commun permet de marquer le vocal « écouté » chez ceux qui l’ont entendu en direct, sans double écoute.',
        },
        {
          choice:
            'Heures calmes : bascule en vocal différé plutôt que refus total.',
          reason:
            'Le direct ne doit jamais déranger quelqu’un qui a demandé le calme ; il reçoit le vocal, sans bruit.',
        },
        {
          choice:
            'Une seule voix (et une seule chose en direct) par conversation.',
          reason:
            'Comme un vrai talkie-walkie : des voix superposées seraient inaudibles. Le refus n’empêche jamais d’enregistrer, le vocal part simplement ensuite.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/talkie/talkie.gateway.ts',
          role: 'Passerelle Socket.IO : droits, présents, heures calmes, relais des morceaux et fin du direct.',
        },
        {
          repo: 'backend',
          path: 'src/talkie/talkie.service.ts',
          role: 'Canal en mémoire par conversation : réservation, contrôle du débit et de la durée, libération.',
        },
        {
          repo: 'backend',
          path: 'src/talkie/talkie.constants.ts',
          role: 'Format du son et limites (taille des morceaux, durée, avance tolérée, inactivité).',
        },
        {
          repo: 'backend',
          path: 'src/talkie/talkie.types.ts',
          role: 'Contrats des événements et de l’accusé `TalkStartAck`.',
        },
        {
          repo: 'frontend',
          path: 'src/features/talkie/lib/talkie-session.ts',
          role: 'Protocole côté client : demande de parole, envoi, réception, accusé d’écoute.',
        },
        {
          repo: 'frontend',
          path: 'src/features/talkie/lib/live-player.ts',
          role: 'Lecture au fil de l’eau des morceaux reçus, avec tampon anti-gigue.',
        },
        {
          repo: 'frontend',
          path: 'public/talkie-capture.worklet.js',
          role: 'AudioWorklet qui ramène le micro à 16 kHz et produit des morceaux PCM 16 bits.',
        },
        {
          repo: 'frontend',
          path: 'src/features/talkie/components/talkie-provider.tsx',
          role: 'Contexte React : présents, retrait en appel, pause du vocal en cours de lecture.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/voice-dock.tsx',
          role: 'Bouton du micro : déclenche le direct et affiche son état (« En direct · Paul vous entend »).',
        },
        {
          repo: 'frontend',
          path: 'src/features/talkie/components/live-talk-bubble.tsx',
          role: 'Bulle « en direct » dans le fil, avec « couper le direct ».',
        },
      ],
    },
    related: [
      'enregistrement-vocal',
      'ecouter-ensemble',
      'ne-pas-deranger',
      'moderation-groupe',
      'reecoute-avant-envoi',
    ],
  },

  {
    slug: 'ecouter-ensemble',
    title: 'Écouter ensemble',
    category: 'live',
    summary:
      'Dans un groupe, un vocal envoyé scellé est lancé par son auteur au même instant chez tous les présents, avec réactions en direct.',
    status: 'beta',
    since: '2026-12-02',
    audience: ['user'],
    tags: [
      'écoute ensemble',
      'première',
      'vocal scellé',
      'synchronisation',
      'réactions',
      'pause',
      'groupe',
    ],
    functional: {
      overview: [
        'Pour annoncer une bonne nouvelle, un membre envoie dans un groupe un vocal « **à écouter ensemble** ». Il arrive **scellé** : tous voient sa durée et sa forme d’onde, mais personne ne peut l’écouter, pas même son auteur.',
        'Quand les autres sont là, l’auteur touche « Lancer pour tous » : après un décompte de 3 secondes, le vocal démarre au même instant chez tous ceux qui ont la conversation ouverte, dans une scène plein cadre. Chacun peut réagir d’un emoji qui s’envole chez les autres. L’auteur seul pilote la lecture (pause, reprise, retour en arrière) et peut l’annuler.',
        'Une fois lancé (ou libéré), c’est un vocal ordinaire que chacun réécoute à son rythme.',
      ],
      rules: [
        'Seul un vocal seul (sans texte ni autre pièce jointe), sans vue unique, peut être envoyé « à écouter ensemble », et seulement dans un groupe ; l’option ne se combine pas avec l’envoi programmé ni avec un tour de table.',
        'Seul l’auteur peut lancer son vocal, une seule fois ; il faut au moins une autre personne présente qui ne soit pas en heures calmes.',
        'L’auteur peut aussi « Libérer sans écoute ensemble » : chacun l’écoutera de son côté, et il ne pourra plus être lancé pour tous.',
        'Une seule chose en direct à la fois par conversation : pas de lancement pendant un talkie-walkie ou une autre écoute.',
        'Seul l’émetteur du vocal peut mettre en pause, reprendre ou se déplacer dans le vocal ; les autres suivent la même horloge.',
        'Le bouton « Annuler » n’est visible que de l’émetteur : après confirmation, l’écoute s’arrête pour tous et le vocal est supprimé de la conversation, fichier compris, même s’il a déjà été entendu.',
        'Une pause de plus de 10 minutes (`MAX_PAUSE_MS`) clôt l’écoute ; le vocal, déjà libéré, s’écoute ensuite normalement.',
        'Une réaction en direct devient aussi une réaction à un moment du vocal (« 🎉 à 0:42 »), au plus une toutes les 3 s par personne, et jamais sur son propre vocal.',
        'Avoir entendu au moins 80 % du vocal pendant l’écoute le marque comme écouté.',
      ],
      scenarios: [
        {
          title: 'Annoncer une bonne nouvelle au groupe',
          steps: [
            'Sarah active « Écouter ensemble » dans les options du compositeur et enregistre son vocal (« Relâchez : il attendra votre signal »).',
            'Les membres voient une carte « À écouter ensemble » verrouillée, avec « Sarah le lancera pour tous, au même instant ».',
            'Quand Paul et Léa ont la conversation ouverte, Sarah touche « Lancer pour tous ».',
            'Chez chacun, une scène plein cadre affiche 3, 2, 1, puis le vocal démarre en même temps ; Paul envoie 🎉, qui s’envole chez tous.',
            'Sarah met en pause pour laisser rire, puis reprend ; à la fin, la scène se ferme et le vocal reste dans le fil, écoutable normalement.',
          ],
        },
        {
          title: 'Annuler l’écoute',
          steps: [
            'Pendant l’écoute, Sarah touche « Annuler » en haut de la scène.',
            'Elle confirme « Annuler et supprimer ».',
            'L’écoute s’arrête chez tous (« Sarah a annulé l’écoute ») et le vocal disparaît de la conversation.',
          ],
        },
      ],
      edgeCases: [
        'Un membre ouvre la conversation pendant l’écoute : il la rejoint en cours de route, à la position commune ; sauf en heures calmes, où rien ne lui est annoncé.',
        'Un membre lance un autre vocal ou entre en appel : il quitte l’écoute chez lui seulement ; une pastille « Écoute ensemble en cours · Rejoindre » le ramène à la position des autres.',
        'Le navigateur bloque le son : l’orbe demande un toucher avant de jouer, puis se cale sur la position commune.',
        'Connexion perdue : l’écoute disparaît à l’écran et est annoncée de nouveau au retour.',
        'Personne n’est là : la carte de l’auteur indique « Personne n’est encore là : lancez-le quand ils arrivent ».',
        'Un vocal scellé jamais lancé vit comme tout message : il disparaît à son échéance, fichier compris.',
      ],
    },
    technical: {
      overview: [
        'L’écoute ensemble est bâtie sur le canal du talkie-walkie (même module, mêmes droits, mêmes heures calmes) mais ne relaie aucun son : chacun lit le fichier du vocal, et le serveur ne diffuse qu’une **horloge partagée** (`startsAt`, `durationMs`, `pausedElapsedMs`) exprimée en heure du serveur.',
        'Chaque client mesure l’écart entre son horloge et celle du serveur via `time:sync` (5 mesures, on garde l’aller-retour le plus court, à la manière de NTP), puis `useSyncedAudio` cale l’élément `<audio>` : rattrapage doux par variation de vitesse de ±5 % sous 400 ms d’écart, saut direct au-delà.',
        'Le vocal scellé n’est pas joint au message diffusé (`attachments` vide, champ `premiere` avec durée et onde) et son fichier n’est pas servi par l’adresse publique (`seal`) jusqu’à sa libération.',
      ],
      endpoints: [],
      socketEvents: [
        {
          name: 'message:send',
          direction: 'client-to-server',
          description:
            'Avec `together: true`, envoie le vocal scellé (refusé hors groupe ou si ce n’est pas un vocal seul).',
        },
        {
          name: 'time:sync',
          direction: 'client-to-server',
          description:
            'Renvoie l’heure du serveur (ms) pour mesurer l’écart d’horloge.',
        },
        {
          name: 'together:start',
          direction: 'client-to-server',
          description:
            'L’auteur lance `{ messageId }` : le vocal est libéré et l’écoute démarre ; accusé `{ ok, session }` ou `{ ok: false, error }`.',
        },
        {
          name: 'together:release',
          direction: 'client-to-server',
          description: 'Libère le vocal scellé sans écoute ensemble.',
        },
        {
          name: 'together:toggle-pause',
          direction: 'client-to-server',
          description: 'Pause ou reprise pour tous (émetteur seul).',
        },
        {
          name: 'together:seek',
          direction: 'client-to-server',
          description:
            'Place le vocal à `{ atMs }` pour tous, pause conservée (émetteur seul).',
        },
        {
          name: 'together:react',
          direction: 'client-to-server',
          description: 'Réaction en direct `{ emoji }`.',
        },
        {
          name: 'together:cancel',
          direction: 'client-to-server',
          description:
            'Annule l’écoute pour tous et retire le vocal (émetteur seul).',
        },
        {
          name: 'together:started',
          direction: 'server-to-client',
          description:
            'Une écoute démarre (`TogetherEvent`), aussi envoyée à qui arrive en cours de route.',
        },
        {
          name: 'together:updated',
          direction: 'server-to-client',
          description:
            'Nouvelle horloge partagée après pause, reprise ou déplacement.',
        },
        {
          name: 'together:reaction',
          direction: 'server-to-client',
          description:
            'Réaction d’un autre participant, avec la position `atMs` calculée par le serveur.',
        },
        {
          name: 'together:ended',
          direction: 'server-to-client',
          description: 'Fin de l’écoute : `finished` ou `cancelled`.',
        },
        {
          name: 'message:updated',
          direction: 'server-to-client',
          description:
            'Le message libéré, avec son fichier et `premiere.releasedAt`.',
        },
        {
          name: 'message:unsent',
          direction: 'server-to-client',
          description: 'Le vocal retiré après annulation.',
        },
      ],
      models: ['QuietMode', 'GroupMember'],
      routes: ['/groupes/[groupId]'],
      constants: [
        {
          name: 'LEAD_MS',
          value: '3000',
          description:
            'Délai entre le lancement et le premier son (décompte 3, 2, 1).',
        },
        {
          name: 'END_GRACE_MS',
          value: '3000',
          description: 'Marge après la fin du vocal avant de clore l’écoute.',
        },
        {
          name: 'MAX_PAUSE_MS',
          value: '10 * 60_000',
          description: 'Une pause plus longue clôt l’écoute.',
        },
        {
          name: 'TOGGLE_COOLDOWN_MS',
          value: '300',
          description: 'Intervalle minimal entre deux pauses ou reprises.',
        },
        {
          name: 'MAX_SEEKS_PER_WINDOW',
          value: '6',
          description:
            'Déplacements permis toutes les `SEEK_WINDOW_MS` (2000 ms).',
        },
        {
          name: 'MAX_REACTIONS_PER_WINDOW',
          value: '8',
          description:
            'Réactions permises par personne toutes les `REACTION_WINDOW_MS` (2000 ms).',
        },
        {
          name: 'MOMENT_SPACING_MS',
          value: '3000',
          description:
            'Écart minimal entre deux réactions d’une même personne gardées comme moments du vocal.',
        },
        {
          name: 'DRIFT_SEEK_MS',
          value: '400',
          description:
            'Écart au-delà duquel le client saute à la bonne position plutôt que de rattraper en douceur (client).',
        },
      ],
      security: [
        'Le lancement, la libération et l’annulation relisent les droits en base (restriction `voice`, accès au groupe) ; seul l’auteur du vocal peut le lancer ou le libérer (vérifié aussi par `releasePremiere`).',
        'Pause, reprise, déplacement et annulation ne sont acceptés que de l’émetteur (`ownListening`) ; le bouton masqué côté client n’est qu’un confort.',
        'Tant qu’il est scellé, le fichier n’est jamais diffusé dans le message et l’adresse publique refuse de le servir (`findPublic` ignore les pièces jointes scellées).',
        'Débits bornés côté serveur : pauses, déplacements et réactions ; une réaction d’un ami bloqué ou dans un groupe verrouillé est ignorée (`isCutOff`).',
        'Les personnes en heures calmes ne reçoivent aucune annonce de l’écoute, mais reçoivent le message libéré.',
      ],
    },
    implementation: {
      overview: [
        'Côté serveur, `TogetherGateway` gère le protocole et `TogetherService` tient en mémoire l’écoute de chaque conversation (horloge, pause, compteurs de débit). Le scellé vit dans `ConversationStore` : le vrai fichier est gardé à part (`premiereSecrets`) et rejoint le message à la libération (`releasePremiere`) ou disparaît avec lui (`withdrawPremiere`).',
        'Côté client, `TogetherSession` (hors React) porte le protocole et la mesure d’horloge, `TogetherProvider` l’expose, `PremiereCard` affiche la carte scellée et `TogetherStage` la scène plein cadre avec l’orbe, la barre de réactions et, pour l’émetteur, le curseur `TogetherScrubber` et le bouton « Annuler ».',
      ],
      flow: [
        'L’auteur envoie le vocal avec `together: true` ; `parseMessageDraft` vérifie qu’il s’agit d’un vocal seul sans vue unique, le store remplace les pièces jointes par `premiere` et le fichier est scellé.',
        'Il touche « Lancer pour tous » : `together:start` est vérifié (groupe, droits, auteur, présents hors heures calmes, rien d’autre en direct).',
        'Le serveur libère le vocal (`releasePremiere`, `unseal`, `message:updated` à tous), crée l’écoute avec `startsAt = maintenant + LEAD_MS` et programme sa fin.',
        '`together:started` part vers toute la conversation sauf les heures calmes ; chaque client convertit `startsAt` en heure locale grâce à l’écart mesuré et charge le fichier pendant le décompte.',
        'Pause ou déplacement : le serveur fige `pausedElapsedMs` ou décale `startsAt`, reprogramme la fin et diffuse `together:updated`.',
        'À la fin (durée + `END_GRACE_MS`) ou après une pause de plus de 10 minutes, `together:ended` (`finished`) ; chaque client ayant entendu 80 % du vocal émet l’accusé d’écoute.',
        'Annulation : `together:ended` (`cancelled`), puis `withdrawPremiere`, effacement du fichier, `message:unsent` et décompte des non-lus des membres absents.',
      ],
      decisions: [
        {
          choice:
            'Diffuser une horloge, pas le son : chacun lit le fichier du vocal.',
          reason:
            'Aucune charge de relais audio sur le serveur et une qualité intacte ; le prix est une synchronisation d’horloge côté client, d’où `time:sync` et le rattrapage de dérive.',
        },
        {
          choice:
            'Sceller le vocal jusqu’au lancement, y compris pour son auteur.',
          reason:
            'La surprise est le cœur de la fonctionnalité : personne ne doit pouvoir l’écouter avant les autres, ni par l’interface ni par l’adresse du fichier.',
        },
        {
          choice:
            'Remplacer « Arrêter pour tous » et « Quitter » par un seul « Annuler », réservé à l’émetteur, qui retire le vocal.',
          reason:
            'Simplifier la scène : les autres n’ont qu’à suivre, et l’émetteur garde la maîtrise de sa surprise (un lancement raté se retire entièrement).',
        },
        {
          choice:
            'Pilotage (pause, retour) réservé à l’émetteur, avec débits bornés.',
          reason:
            'Une seule main sur la télécommande évite les conflits ; les bornes protègent contre les doubles appuis et les rafales.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/talkie/together/together.gateway.ts',
          role: 'Passerelle : lancement, libération, réactions, pause, déplacement, annulation et fin programmée.',
        },
        {
          repo: 'backend',
          path: 'src/talkie/together/together.service.ts',
          role: 'Écoute en mémoire par conversation : horloge partagée, pause, déplacement, débits.',
        },
        {
          repo: 'backend',
          path: 'src/talkie/together/together.constants.ts',
          role: 'Décompte, marges, durée maximale de pause et limites de débit.',
        },
        {
          repo: 'backend',
          path: 'src/chat/conversation-store.ts',
          role: 'Scellé du vocal (`premiereSecrets`), libération et retrait.',
        },
        {
          repo: 'backend',
          path: 'src/chat/message-draft.ts',
          role: 'Règle d’envoi : `together` réservé à un vocal seul, sans vue unique.',
        },
        {
          repo: 'frontend',
          path: 'src/features/together/lib/together-session.ts',
          role: 'Protocole côté client, mesure d’horloge et réactions qui s’envolent.',
        },
        {
          repo: 'frontend',
          path: 'src/features/together/hooks/use-synced-audio.ts',
          role: 'Lecture calée sur l’horloge commune, rattrapage de dérive et pause partagée.',
        },
        {
          repo: 'frontend',
          path: 'src/features/together/components/together-stage.tsx',
          role: 'Scène plein cadre, réactions, bouton « Annuler » de l’émetteur.',
        },
        {
          repo: 'frontend',
          path: 'src/features/together/components/premiere-card.tsx',
          role: 'Carte du vocal scellé : « Lancer pour tous » ou « Libérer sans écoute ensemble ».',
        },
        {
          repo: 'frontend',
          path: 'src/features/together/components/together-scrubber.tsx',
          role: 'Curseur de position pour revenir en arrière ou avancer (émetteur).',
        },
      ],
    },
    related: [
      'talkie-walkie',
      'reactions-emojis',
      'ne-pas-deranger',
      'enregistrement-vocal',
      'organisation-groupe',
    ],
  },

  {
    slug: 'table-ronde',
    title: 'Tour de table',
    category: 'live',
    summary:
      'Dans un groupe, une question posée à tous (écrite ou vocale) : chacun y répond, et ne découvre les réponses des autres qu’après avoir répondu.',
    status: 'beta',
    since: '2026-12-03',
    audience: ['user'],
    tags: [
      'tour de table',
      'table ronde',
      'question',
      'réponses scellées',
      'groupe',
      'vocal',
    ],
    functional: {
      overview: [
        'Un membre lance un **tour de table** dans un groupe : une question écrite (« Ta meilleure nouvelle de la semaine ? ») ou dite d’un vocal. Chacun y répond, d’un vocal ou par écrit.',
        'Les réponses des autres restent cachées tant qu’on n’a pas répondu soi-même, auteur de la question compris : on voit seulement qui a répondu, quand, et le genre de réponse (vocal avec sa durée et son onde, ou texte), de quoi donner envie (« 2 réponses vous attendent · répondez pour les découvrir »).',
      ],
      rules: [
        'Le tour de table se lance uniquement dans un groupe.',
        'La question est soit écrite (120 caractères au plus, sur une ligne), soit un vocal seul de 2 minutes au plus ; jamais avec un autre texte, une vue unique, « important » ou « écouter ensemble ».',
        'Chacun répond une seule fois, d’un vocal (2 minutes au plus) ou par écrit (500 caractères au plus), jamais les deux.',
        'Répondre d’un vocal demande le droit d’envoyer un vocal dans le groupe, répondre par écrit celui d’écrire ; ces droits sont relus en base.',
        'Le contenu des réponses (texte ou fichier vocal) n’est livré qu’à ceux qui ont déjà répondu ; les autres n’en voient que l’auteur, l’heure et le genre.',
        'Un tour de table ne se modifie pas et ne se cite pas en réponse (« Un tour de table se répond avec son bouton « Répondre » ») ; on ne peut pas en retirer seulement le vocal : on retire le tour de table entier.',
        'Il vit et disparaît comme tout message (une heure après avoir été vu), réponses comprises ; une fois son échéance passée pour un membre, il ne peut plus y répondre.',
      ],
      scenarios: [
        {
          title: 'Poser une question au groupe',
          steps: [
            'Sarah ouvre « Tour de table » depuis les actions de la conversation.',
            'Elle choisit une suggestion (« Ton plan pour ce week-end ? ») ou enregistre sa question de vive voix, puis lance.',
            'Les membres reçoivent une carte « Tour de table · à vous de répondre », avec « Soyez le premier à répondre ».',
          ],
        },
        {
          title: 'Répondre et découvrir les autres',
          steps: [
            'Paul voit « 2 réponses vous attendent · répondez pour les découvrir » et les avatars de ceux qui ont répondu.',
            'Il répond d’un vocal de 40 secondes.',
            'Sa carte se met à jour : il écoute et lit les réponses des autres ; ceux qui n’ont pas répondu voient seulement une réponse de plus.',
          ],
        },
      ],
      edgeCases: [
        'Seconde réponse d’une même personne : refusée (« Vous avez déjà répondu »).',
        'Tour de table supprimé ou expiré : « Ce tour de table est terminé ».',
        'Ni le droit d’écrire ni celui d’envoyer un vocal : impossible de poser une question ou d’y répondre ; avec un seul des deux, seule la forme permise est proposée.',
        'Vocal de réponse expiré entre l’envoi du fichier et la réponse : « Vocal introuvable ou expiré ».',
        'L’auteur de la question doit lui aussi répondre pour lire les réponses des autres.',
      ],
    },
    technical: {
      overview: [
        'Le tour de table est un message de la conversation portant un champ `roundTable` (`question`, `answers`). Il est créé par `message:send` avec l’option `roundTable` (`true` pour une question dite, `{ question }` pour une question écrite) ; les réponses passent par l’événement `round-table:answer`.',
        'Le contenu des réponses est gardé à part par le store (`roundTableReplies`) et n’est ajouté qu’à la vue de qui a répondu (`roundTableFor`) : chaque mise à jour est donc diffusée connexion par connexion, dans la version propre à chaque membre.',
      ],
      endpoints: [
        {
          method: 'POST',
          path: '/attachments',
          description:
            'Envoi préalable du fichier d’une question ou d’une réponse vocale, référencé ensuite par son id.',
        },
      ],
      socketEvents: [
        {
          name: 'message:send',
          direction: 'client-to-server',
          description:
            'Avec `roundTable`, lance le tour de table (question écrite ou vocal seul).',
        },
        {
          name: 'round-table:answer',
          direction: 'client-to-server',
          description:
            'Répond `{ messageId, attachmentId }` ou `{ messageId, text }` ; l’accusé renvoie le message tel que le répondant le voit désormais.',
        },
        {
          name: 'message:updated',
          direction: 'server-to-client',
          description:
            'Tour de table à jour, envoyé à chaque connexion dans la version qu’elle a le droit de voir.',
        },
      ],
      models: ['GroupMember'],
      routes: ['/groupes/[groupId]'],
      constants: [
        {
          name: 'ROUND_TABLE_QUESTION_MAX_LENGTH',
          value: '120',
          description: 'Longueur maximale d’une question écrite.',
        },
        {
          name: 'ROUND_TABLE_VOICE_MAX_MS',
          value: '2 * 60 * 1000',
          description: 'Durée maximale d’un vocal de question ou de réponse.',
        },
        {
          name: 'ROUND_TABLE_ANSWER_MAX_LENGTH',
          value: '500',
          description: 'Longueur maximale d’une réponse écrite.',
        },
      ],
      security: [
        'Le contenu des réponses ne figure jamais dans le message diffusé à tous : `viewFor` ne l’ajoute que pour un membre présent dans `answers`, y compris dans l’historique (`historyFor`).',
        'Les droits d’écrire ou d’envoyer un vocal sont relus en base à la question comme à la réponse.',
        'Une seule réponse par personne, vérifiée par le serveur ; une réponse à un tour de table terminé est refusée.',
        'Les vocaux des réponses expirent avec le tour de table (`expireAt`) et sont effacés avec lui.',
      ],
    },
    implementation: {
      overview: [
        'Les règles sont regroupées dans `src/chat/round-table.ts` (analyse de la demande et de la réponse, vue par lecteur) et appliquées par `ConversationStore` (`answerRoundTable`, `viewFor`) et `ChatGateway` (`handleRoundTableAnswer`, `emitToEach`).',
        'Côté client, `StartRoundTableSheet` permet de poser la question (suggestions, vocal ou texte), `RoundTableCard` affiche la carte et son état scellé, `AnswerRoundTableSheet` recueille la réponse et `RoundTableAnswers` présente les réponses découvertes.',
      ],
      flow: [
        'Le client envoie éventuellement le vocal par `POST /attachments`, puis `message:send` avec `roundTable` ; `parseMessageDraft` vérifie la forme de la question et la durée du vocal, et refuse toute autre option.',
        'Le store crée le message avec `roundTable: { question, answers: [] }` ; il est diffusé comme un nouveau message (notification « Tour de table · à vous de répondre »).',
        'Pour répondre, le client émet `round-table:answer` ; le serveur analyse la réponse (`parseRoundTableReply`) et relit le droit `voice` ou `write`.',
        '`answerRoundTable` vérifie que le tour de table vit encore et que la personne n’a pas déjà répondu, ajoute l’entrée publique (`toAnswer`) et garde le contenu dans `roundTableReplies`.',
        'Le serveur parcourt les connexions de la conversation et envoie à chacune `message:updated` dans sa version (`viewFor`), puis renvoie au répondant sa version dévoilée.',
      ],
      decisions: [
        {
          choice:
            'Garder le contenu des réponses côté serveur et le livrer lecteur par lecteur.',
          reason:
            'Masquer côté client seulement aurait laissé les réponses lisibles dans les données reçues : le secret doit tenir même pour un client modifié.',
        },
        {
          choice: 'Interdire de citer un tour de table en réponse ordinaire.',
          reason:
            'Une réponse par citation contournerait le scellé en étant visible de tous ; la seule façon de répondre reste la réponse scellée.',
        },
        {
          choice: 'Limiter les vocaux à 2 minutes.',
          reason:
            'On fait le tour de tout le monde : chacun garde le rythme, et les réponses restent écoutables à la suite.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/chat/round-table.ts',
          role: 'Règles du tour de table : limites, analyse de la question et de la réponse, vue par lecteur.',
        },
        {
          repo: 'backend',
          path: 'src/chat/conversation-store.ts',
          role: 'Création, réponses gardées à part (`roundTableReplies`), vue par lecteur et effacement.',
        },
        {
          repo: 'backend',
          path: 'src/chat/chat.gateway.ts',
          role: 'Envoi de la question et événement `round-table:answer`, diffusion connexion par connexion.',
        },
        {
          repo: 'backend',
          path: 'src/chat/replies.ts',
          role: 'Refus de citer un tour de table dans une réponse ordinaire.',
        },
        {
          repo: 'frontend',
          path: 'src/features/round-table/components/start-round-table.tsx',
          role: 'Feuille pour poser la question, écrite ou dite, avec suggestions.',
        },
        {
          repo: 'frontend',
          path: 'src/features/round-table/components/round-table-card.tsx',
          role: 'Carte du tour de table dans le fil, état scellé ou dévoilé.',
        },
        {
          repo: 'frontend',
          path: 'src/features/round-table/components/answer-round-table.tsx',
          role: 'Feuille de réponse, d’un vocal ou par écrit.',
        },
        {
          repo: 'frontend',
          path: 'src/features/round-table/components/round-table-answers.tsx',
          role: 'Liste des réponses découvertes après avoir répondu.',
        },
        {
          repo: 'frontend',
          path: 'src/features/round-table/lib/round-table.ts',
          role: 'Limites miroir du serveur, suggestions de questions et textes d’invitation.',
        },
      ],
    },
    related: [
      'conversations-texte',
      'enregistrement-vocal',
      'repondre-message',
      'suppression-apres-lecture',
      'moderation-groupe',
    ],
  },

  {
    slug: 'annonces',
    title: 'Annonces à plusieurs amis',
    category: 'live',
    summary:
      'Envoyer un même vocal ou texte à plusieurs amis d’un coup, chacun dans sa conversation privée, sans créer de groupe.',
    status: 'stable',
    since: '2026-11-30',
    audience: ['user'],
    tags: [
      'annonce',
      'diffusion',
      'broadcast',
      'plusieurs amis',
      'vocal',
      'texte',
    ],
    functional: {
      overview: [
        'Depuis la liste d’amis, « **Annoncer** » ouvre une feuille pour envoyer une même annonce (« J’ai déménagé », « Bonne année à tous ! ») à plusieurs amis cochés, sans créer de groupe. Le vocal est proposé d’abord, un texte si on préfère.',
        'Chaque ami la reçoit dans sa conversation privée, comme un message ordinaire, et y répond en privé. Personne ne voit qui d’autre l’a reçue.',
      ],
      rules: [
        'Au moins un ami et au plus 50 (`BROADCAST_MAX_RECIPIENTS`) par annonce ; les doublons sont retirés.',
        'Le bouton n’apparaît qu’à partir de deux amis non bloqués, et pas en mode simplifié.',
        'Une annonce est un vocal ou un texte (2000 caractères au plus), jamais les deux.',
        'Pour chaque ami, l’amitié est relue en base au moment de l’envoi, ainsi que le droit d’envoyer un vocal ou d’écrire ; un ami qui ne peut plus la recevoir apparaît dans les échecs avec la raison (« Vous n’êtes plus amis »).',
        'Le bilan indique chez qui l’annonce est partie et chez qui elle a échoué ; un nouvel essai ne la fait jamais partir deux fois chez le même ami.',
        'Un vocal est copié pour chaque ami : chaque copie a sa propre adresse et sa propre durée de vie, et rien ne trahit les autres destinataires.',
      ],
      scenarios: [
        {
          title: 'Annoncer un déménagement en vocal',
          steps: [
            'Sarah touche « Annoncer » dans la section « Amis ».',
            'Elle enregistre son vocal, le réécoute, puis coche Paul, Léa et Karim.',
            'Elle envoie : le bilan indique que l’annonce est partie chez les trois.',
            'Paul la reçoit dans sa conversation avec Sarah et lui répond en privé.',
          ],
        },
        {
          title: 'Réessayer après un échec partiel',
          steps: [
            'L’annonce part chez Paul et Léa, mais échoue chez Karim.',
            'Sarah relance l’envoi : seul Karim est retenté, Paul et Léa ne la reçoivent pas une seconde fois.',
          ],
        },
      ],
      edgeCases: [
        'Vocal expiré avant l’envoi : chaque ami échoue avec « Ce vocal a expiré : enregistrez-le à nouveau ».',
        'Pièce jointe qui n’est pas un vocal : la demande est refusée (« Seul un vocal peut être envoyé à plusieurs »).',
        'Fenêtre fermée pendant l’envoi : la requête est abandonnée côté client.',
        'Le vocal d’origine n’est effacé que si l’envoi a réussi partout ; sinon il reste le temps d’un nouvel essai, puis expire de lui-même.',
      ],
    },
    technical: {
      overview: [
        'L’annonce passe par deux routes REST (`/broadcasts/voice` et `/broadcasts/text`) protégées par la garde globale de Better Auth. `BroadcastService` ouvre la conversation privée avec chaque ami, y dépose le message dans le store en mémoire et le publie via `MessagePublisher` (implémenté par la passerelle du chat) : il arrive en direct à ceux qui ont la conversation ouverte et déclenche les notifications habituelles.',
        'L’id de chaque message est dérivé de l’id de l’annonce et de l’ami (SHA-256 mis en forme d’UUID) : un renvoi retrouve le message déjà déposé au lieu d’en créer un second.',
      ],
      endpoints: [
        {
          method: 'POST',
          path: '/attachments',
          description:
            'Envoi préalable du vocal (une seule fois, même en cas de nouvel essai).',
        },
        {
          method: 'POST',
          path: '/broadcasts/voice',
          description:
            'Annonce vocale `{ id, friendIds, attachmentId }` ; renvoie `{ sentTo, failed }`.',
        },
        {
          method: 'POST',
          path: '/broadcasts/text',
          description:
            'Annonce écrite `{ id, friendIds, content }` ; renvoie `{ sentTo, failed }`.',
        },
      ],
      socketEvents: [
        {
          name: 'message:new',
          direction: 'server-to-client',
          description:
            'Le message déposé, envoyé à la conversation privée de chaque ami (auteur compris).',
        },
      ],
      models: ['Friendship', 'UserBlock'],
      routes: ['/'],
      constants: [
        {
          name: 'BROADCAST_MAX_RECIPIENTS',
          value: '50',
          description: 'Nombre maximal d’amis par annonce (serveur et client).',
        },
        {
          name: 'MAX_MESSAGE_LENGTH',
          value: '2000',
          description:
            'Longueur maximale d’une annonce écrite, comme tout message.',
        },
      ],
      security: [
        'Routes réservées aux utilisateurs connectés ; l’auteur est toujours celui de la session.',
        'L’amitié et les restrictions (`voice` ou `write`) sont relues en base pour chaque ami, à l’instant de l’envoi.',
        'Aucune fuite des autres destinataires : une conversation privée par ami, un fichier copié par ami, un id de message qui ne laisse rien deviner.',
        'Idempotence : un id de message déjà présent et d’un autre auteur fait échouer l’envoi plutôt que de l’écraser.',
      ],
    },
    implementation: {
      overview: [
        'Le service factorise les deux formes d’annonce : `sendVoice` et `sendText` décrivent seulement l’action requise et le contenu à déposer, et `deliver` envoie en parallèle chez chaque ami, en collectant succès et échecs.',
        'Côté client, `BroadcastDialog` (feuille ancrée en bas sur mobile) enchaîne enregistrement ou saisie et choix des amis ; `useBroadcast` garde l’annonce en cours pour un nouvel essai avec le même id et le même fichier déjà transmis.',
      ],
      flow: [
        'Pour un vocal, le client le transmet par `POST /attachments` (une seule fois) puis appelle `POST /broadcasts/voice` avec un id d’annonce stable.',
        'Le schéma Zod vérifie id, liste d’amis (1 à 50, sans doublon) et contenu.',
        'Pour chaque ami, le service ouvre la conversation privée (amitié relue), calcule l’id du message (`broadcastMessageId`) et s’arrête si le message existe déjà.',
        'Il vérifie la restriction, copie le vocal (`duplicate`) ou prend le texte, dépose le message (`addMessage`), cale l’expiration du fichier sur celle du message et publie.',
        'Le bilan `{ sentTo, failed }` est renvoyé ; si tout est parti, le vocal d’origine est effacé.',
        'Le client cumule les succès au fil des essais et propose de réessayer pour les échecs.',
      ],
      decisions: [
        {
          choice:
            'Déposer dans chaque conversation privée plutôt que créer un groupe.',
          reason:
            'Une annonce n’est pas une discussion collective : chacun répond en privé, et personne ne découvre la liste des destinataires.',
        },
        {
          choice: 'Copier le vocal pour chaque ami.',
          reason:
            'Chaque message disparaît une heure après avoir été vu par son destinataire : un fichier partagé ne pourrait pas suivre des durées de vie différentes, et son adresse commune relierait les destinataires.',
        },
        {
          choice: 'Id de message dérivé de l’annonce et de l’ami.',
          reason:
            'Rend l’envoi idempotent sans état supplémentaire : une réponse perdue ou un nouvel essai ne crée jamais de doublon.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/broadcast/broadcast.controller.ts',
          role: 'Routes `POST /broadcasts/voice` et `POST /broadcasts/text`.',
        },
        {
          repo: 'backend',
          path: 'src/broadcast/broadcast.service.ts',
          role: 'Envoi chez chaque ami : amitié, droits, copie du vocal, idempotence, bilan.',
        },
        {
          repo: 'backend',
          path: 'src/broadcast/broadcast.schemas.ts',
          role: 'Validation Zod des demandes (amis, vocal, texte).',
        },
        {
          repo: 'backend',
          path: 'src/chat/message-publisher.ts',
          role: 'Contrat pour publier un message déposé hors d’une connexion de chat.',
        },
        {
          repo: 'frontend',
          path: 'src/features/broadcast/components/broadcast-dialog.tsx',
          role: 'Feuille « Annoncer » : vocal ou texte, choix des amis, bilan.',
        },
        {
          repo: 'frontend',
          path: 'src/features/broadcast/hooks/use-broadcast.ts',
          role: 'Envoi et nouvel essai avec le même id et le même fichier.',
        },
        {
          repo: 'frontend',
          path: 'src/features/broadcast/lib/api.ts',
          role: 'Appels à l’API des annonces.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/friends-section.tsx',
          role: 'Point d’entrée « Annoncer » dans la section des amis.',
        },
      ],
    },
    related: [
      'amis',
      'conversations-texte',
      'enregistrement-vocal',
      'bloquer-ami',
      'mode-simplifie',
    ],
  },

  {
    slug: 'messages-programmes',
    title: 'Messages programmés',
    category: 'live',
    summary:
      'Confier un message (texte, fichiers ou vocal) qui partira seul à l’heure choisie, même si l’on n’est plus connecté.',
    status: 'stable',
    since: '2026-11-29',
    audience: ['user'],
    tags: ['programmer', 'planifier', 'envoi différé', 'message', 'vocal'],
    functional: {
      overview: [
        'Dans le compositeur, « **Programmer l’envoi** » permet de choisir une heure (suggestions comme « Dans 1 heure », « Ce soir », « Demain matin », « Lundi matin », ou un jour et une heure libres). Le prochain message envoyé, texte, fichiers ou vocal, attend alors son heure.',
        'Seul son auteur le voit en attendant, dans une liste propre à la conversation, d’où il peut l’envoyer tout de suite ou l’annuler. À l’heure dite, il part comme un envoi immédiat de son auteur, même si celui-ci est déconnecté.',
      ],
      rules: [
        'L’heure choisie est au plus tôt dans une minute et au plus tard dans sept jours (avec une tolérance de 15 s pour l’horloge du téléphone).',
        'Au plus 20 messages programmés en attente par utilisateur, toutes conversations confondues.',
        'Les règles d’un message ordinaire s’appliquent à la programmation : longueur, pièces jointes, vue unique, « important », citation, mentions et droits relus en base.',
        'L’écoute ensemble et le tour de table ne se programment pas, et un vocal programmé ne part pas en direct (talkie-walkie).',
        'À l’heure dite, l’accès et les restrictions sont relus : si l’auteur n’a plus le droit (amitié rompue, groupe quitté, restriction), le message ne part pas et l’auteur est prévenu.',
        'Le message cité ou un membre mentionné ont pu disparaître entre-temps : le message part sans la citation ou sans la mention.',
        'Annuler un message programmé efface aussi ses fichiers ; « envoyer maintenant » le fait partir sans attendre.',
        'Les messages programmés vivent en mémoire uniquement : un redémarrage du serveur les efface, comme le reste des conversations.',
      ],
      scenarios: [
        {
          title: 'Souhaiter un anniversaire à minuit',
          steps: [
            'Sarah ouvre les options du compositeur, choisit « Programmer l’envoi » puis demain 00:00.',
            'Une barre rappelle l’heure armée ; elle enregistre un vocal (« Relâchez pour programmer »).',
            'Le vocal apparaît dans la liste de ses messages programmés, avec l’heure de départ.',
            'À minuit, il arrive chez Paul comme un vocal ordinaire, même si Sarah dort.',
          ],
        },
        {
          title: 'Changer d’avis',
          steps: [
            'Dans la liste de ses messages programmés, Sarah touche « Envoyer maintenant » sur l’un, et « Annuler » sur un autre.',
            'Le premier part aussitôt ; le second disparaît avec ses fichiers.',
          ],
        },
      ],
      edgeCases: [
        'Une pièce jointe a disparu avant l’heure : le message ne part pas (« Une pièce jointe a expiré entre-temps »).',
        'L’auteur perd l’accès à la conversation ou supprime son compte : ses messages programmés y sont retirés sans être envoyés, fichiers effacés.',
        'Demande renvoyée après une réponse perdue : confirmée telle quelle, sans doublon.',
        'Les fichiers sont gardés jusqu’à l’heure d’envoi plus une heure, puis vivent autant que le message envoyé ; à vue unique, leur adresse publique cesse de les servir dès la programmation.',
      ],
    },
    technical: {
      overview: [
        'La programmation passe par la connexion Socket.IO de la conversation. `ScheduleRequestService` applique les mêmes règles qu’un envoi immédiat (`parseMessageDraft`, `parseReplyTo`, `parseMentions`, droits relus) plus la fenêtre horaire ; `ScheduledMessagesService` tient un minuteur par message et publie sur un flux RxJS (`due$`) ceux dont l’heure est venue ; `ScheduledDeliveryService` les fait partir en relisant l’accès.',
        'Tout reste en mémoire (`ScheduledStore`), jamais en base : c’est cohérent avec des conversations elles-mêmes éphémères. La liste de l’auteur est diffusée dans une salle dédiée `scheduled:<userId>:<conversationKey>`, pour toutes ses connexions à cette conversation.',
      ],
      endpoints: [],
      socketEvents: [
        {
          name: 'message:schedule',
          direction: 'client-to-server',
          description:
            'Programme `{ id, content, attachmentIds, viewOnce, important, replyTo, mentions, scheduledAt }` ; accusé `{ ok, scheduled }` ou `{ ok: false, error }`.',
        },
        {
          name: 'scheduled:cancel',
          direction: 'client-to-server',
          description:
            'Annule un de ses messages programmés (id) et efface ses fichiers.',
        },
        {
          name: 'scheduled:send-now',
          direction: 'client-to-server',
          description:
            'Fait partir tout de suite un de ses messages programmés.',
        },
        {
          name: 'scheduled:list',
          direction: 'server-to-client',
          description:
            'Liste de ses messages en attente dans la conversation, à la connexion puis à chaque changement.',
        },
        {
          name: 'scheduled:failed',
          direction: 'server-to-client',
          description:
            'Un message n’a pas pu partir à son heure (`{ id, error }`).',
        },
        {
          name: 'message:new',
          direction: 'server-to-client',
          description:
            'Le message envoyé à son heure, pour toute la conversation.',
        },
      ],
      models: ['Friendship', 'UserBlock', 'GroupMember'],
      routes: ['/amis/[userId]', '/groupes/[groupId]'],
      constants: [
        {
          name: 'MIN_SCHEDULE_DELAY_MS',
          value: '60 * 1000',
          description: 'Délai minimal avant l’envoi.',
        },
        {
          name: 'MAX_SCHEDULE_DELAY_MS',
          value: '7 * 24 * 60 * 60 * 1000',
          description: 'Délai maximal avant l’envoi.',
        },
        {
          name: 'SCHEDULE_CLOCK_TOLERANCE_MS',
          value: '15 * 1000',
          description: 'Tolérance sur l’horloge du client aux deux bornes.',
        },
        {
          name: 'MAX_SCHEDULED_PER_USER',
          value: '20',
          description:
            'Messages en attente par utilisateur, toutes conversations confondues.',
        },
      ],
      security: [
        'Le schéma Zod est strict : aucun champ inconnu (donc ni `together` ni `roundTable`) n’est accepté.',
        'Droits relus en base à la programmation, puis de nouveau à l’heure d’envoi via `conversationAccess.open`.',
        'Annuler ou envoyer maintenant n’agit que sur les messages de l’auteur connecté (`take(id, authorId)`).',
        'Retrait automatique des messages d’un auteur qui perd l’accès (`accessRevoked$`) ou supprime son compte (`accountEvents.deleted$`).',
        'L’id choisi par le client ne peut pas reprendre celui d’un message existant ni d’un message programmé d’un autre auteur.',
      ],
    },
    implementation: {
      overview: [
        'Le domaine est découpé en petites briques : un store pur sans minuterie (`ScheduledStore`, testable), un service qui tient l’heure (`ScheduledMessagesService`), un service d’acceptation (`ScheduleRequestService`), un service de livraison (`ScheduledDeliveryService`) et la passerelle (`ScheduledGateway`) qui relie le tout aux connexions.',
        'Côté client, `ScheduleProvider` tient l’heure armée et la liste reçue ; `SchedulePicker` propose les créneaux, `ScheduleArmedBar` rappelle l’heure armée, `ScheduledTray` et `ScheduledItem` listent les messages en attente avec leurs actions.',
      ],
      flow: [
        'Le client arme une heure puis, à l’envoi, émet `message:schedule` au lieu de `message:send`.',
        'Le serveur valide le schéma, la fenêtre horaire, le brouillon, la citation, les mentions et les droits, puis ajoute l’entrée au store (limite de 20 par auteur).',
        'Les fichiers sont gardés jusqu’à l’heure d’envoi plus une heure (`expireAt`), scellés si vue unique ; un minuteur non bloquant (`unref`) est armé.',
        'La liste à jour est émise (`scheduled:list`) à toutes les connexions de l’auteur dans la conversation.',
        'À l’heure dite, l’entrée est retirée du store et publiée sur `due$` ; la livraison relit accès et droits, vérifie les fichiers et dépose le message.',
        'Succès : `message:new` à la conversation et notifications ; échec : fichiers effacés et `scheduled:failed` à l’auteur. Dans les deux cas, la liste est rediffusée.',
      ],
      decisions: [
        {
          choice: 'Garder les messages programmés en mémoire, jamais en base.',
          reason:
            'Les conversations elles-mêmes ne sont jamais écrites sur disque ; un redémarrage efface tout de façon cohérente. D’où la borne de sept jours et de 20 messages par utilisateur.',
        },
        {
          choice:
            'Mêmes règles qu’un envoi immédiat à la programmation, et droits relus au départ.',
          reason:
            'Refuser tôt ce qui serait refusé plus tard, sans jamais laisser partir un message que l’auteur n’aurait plus le droit d’envoyer.',
        },
        {
          choice: 'Un flux `due$` entre le minuteur et l’envoi.',
          reason:
            'Le service de minuterie ignore tout des sockets ; « envoyer maintenant » réutilise exactement le même chemin que l’échéance.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/scheduled/scheduled.gateway.ts',
          role: 'Événements de programmation, liste de l’auteur, livraison et retraits automatiques.',
        },
        {
          repo: 'backend',
          path: 'src/scheduled/schedule-request.service.ts',
          role: 'Acceptation d’une demande : mêmes règles qu’un envoi immédiat et fenêtre horaire.',
        },
        {
          repo: 'backend',
          path: 'src/scheduled/scheduled-messages.service.ts',
          role: 'Minuteurs par message et flux `due$`.',
        },
        {
          repo: 'backend',
          path: 'src/scheduled/scheduled-delivery.service.ts',
          role: 'Envoi à l’heure dite avec accès et droits relus.',
        },
        {
          repo: 'backend',
          path: 'src/scheduled/scheduled-store.ts',
          role: 'Store pur des messages en attente (limite par auteur, idempotence).',
        },
        {
          repo: 'backend',
          path: 'src/scheduled/scheduled.constants.ts',
          role: 'Fenêtre horaire, tolérance d’horloge et limite par utilisateur.',
        },
        {
          repo: 'frontend',
          path: 'src/features/scheduled/components/schedule-provider.tsx',
          role: 'Heure armée, liste reçue et actions (programmer, annuler, envoyer maintenant).',
        },
        {
          repo: 'frontend',
          path: 'src/features/scheduled/components/schedule-picker.tsx',
          role: 'Choix du créneau : suggestions ou jour et heure libres.',
        },
        {
          repo: 'frontend',
          path: 'src/features/scheduled/components/scheduled-item.tsx',
          role: 'Un message en attente avec « Envoyer maintenant » et « Annuler ».',
        },
        {
          repo: 'frontend',
          path: 'src/features/scheduled/lib/schedule-time.ts',
          role: 'Fenêtre miroir du serveur, suggestions de créneaux et formats d’heure.',
        },
      ],
    },
    related: [
      'conversations-texte',
      'enregistrement-vocal',
      'vue-unique',
      'message-important',
      'mentions',
      'repondre-message',
    ],
  },

  {
    slug: 'evenements-groupe',
    title: 'Prévoir un appel de groupe',
    category: 'live',
    summary:
      'Planifier un appel dans un groupe, avec sujet et détails écrits ou vocaux : il sonne automatiquement chez tous les membres à l’heure prévue.',
    status: 'stable',
    since: '2026-12-02',
    audience: ['user', 'group-owner', 'group-admin'],
    tags: [
      'appel prévu',
      'événement',
      'planifier',
      'rappel',
      'description audio',
      'groupe',
    ],
    functional: {
      overview: [
        'Depuis la fiche d’un groupe, « **Prévoir un appel** » fixe un jour et une heure, avec un sujet facultatif (« Point de la semaine ») et des détails, écrits ou enregistrés de vive voix. Tous les membres en sont prévenus et voient un billet avec le compte à rebours, dans la fiche et en tête de la conversation.',
        'À l’heure dite, l’appel sonne chez tous les membres comme si son auteur le lançait (« C’est l’heure de « Point de la semaine » · touchez pour rejoindre »), dans l’application et par notification.',
      ],
      rules: [
        'Il faut avoir le droit de lancer un appel dans le groupe (restriction `call`), relu en base.',
        'L’heure est au plus tôt dans une minute (tolérance de 15 s) et au plus tard dans un an (`MAX_CALL_DELAY_MS`, 366 jours).',
        'Un seul appel prévu par groupe : en prévoir un autre remplace le précédent.',
        'Sujet : 60 caractères au plus, sur une ligne. Détails : soit un texte de 280 caractères au plus, soit un vocal de 1 à 60 secondes, jamais les deux ; en modifiant l’appel, on peut garder le vocal actuel.',
        'Seuls son auteur, le propriétaire et les administrateurs peuvent annuler l’appel prévu ; les autres membres en sont prévenus.',
        'À l’heure dite, l’appel sonne chez tous les membres sauf ceux déjà dans l’appel en cours du groupe ; il ne sonne pas si le groupe a été verrouillé entre-temps.',
        'L’appel prévu disparaît de la fiche dès qu’il a sonné : sujet, détails et fichier vocal sont effacés.',
        'Si l’auteur a supprimé son compte, l’appel sonne au nom du propriétaire.',
      ],
      scenarios: [
        {
          title: 'Prévoir le point de la semaine',
          steps: [
            'Sarah ouvre la fiche du groupe, puis « Prévoir un appel ».',
            'Elle choisit vendredi 18:00, saisit le sujet « Point de la semaine » et enregistre 20 secondes de détails.',
            'Les autres membres reçoivent « Sarah prévoit « Point de la semaine » … · il sonnera à l’heure » ; un billet avec compte à rebours apparaît en tête de la conversation.',
            'Dans les dix dernières minutes, le billet se rouvre de lui-même ; vendredi à 18:00, l’appel sonne chez tous et chacun le rejoint d’un geste.',
          ],
        },
        {
          title: 'Annuler l’appel prévu',
          steps: [
            'Un administrateur ouvre le billet et choisit d’annuler.',
            'Les membres sont prévenus (« Paul a annulé l’appel prévu ») et le billet disparaît ; le vocal des détails est effacé.',
          ],
        },
      ],
      edgeCases: [
        'Serveur arrêté à l’heure prévue : un passage au démarrage fait sonner les appels en retard.',
        'Deux passages simultanés : l’appel n’est retiré, et donc ne sonne, qu’une seule fois.',
        'Vocal de détails expiré ou hors durée : « Ce vocal n’est plus disponible : enregistrez-le à nouveau » ou « Ce vocal dure 60 secondes au plus ».',
        'Format audio non reconnu par sa signature (ni WebM, ni Ogg, ni MP4, ni WAV) : refusé.',
        'Annuler alors qu’aucun appel n’est prévu : « Aucun appel n’est prévu dans ce groupe ».',
      ],
    },
    technical: {
      overview: [
        'Contrairement aux messages programmés, l’appel prévu est **en base** : colonnes du modèle `Group` (`callScheduledAt`, `callScheduledById`, `callTitle`, `callDescription`, `callVoice`, `callVoiceMs`, `callVoiceWaveform`), indexées sur `callScheduledAt`. `ScheduledCallsService` passe toutes les 5 secondes (et une fois au démarrage) pour retirer les appels arrivés à leur heure et les faire sonner via `SocialGateway`.',
        'Le vocal des détails est envoyé d’abord comme pièce jointe (`POST /attachments`), puis adopté par `GroupVoicesService` : signature et durée vérifiées, copie dans le stockage durable des vocaux de groupe sous un nom aléatoire, servie par `GET /group-voices/:voice`.',
      ],
      endpoints: [
        {
          method: 'PUT',
          path: '/groups/:groupId/scheduled-call',
          description:
            'Prévoit ou reprogramme l’appel `{ at, title, description, voiceAttachmentId, keepVoice }` ; renvoie le groupe.',
        },
        {
          method: 'DELETE',
          path: '/groups/:groupId/scheduled-call',
          description:
            'Annule l’appel prévu (auteur, propriétaire ou administrateur) ; renvoie le groupe.',
        },
        {
          method: 'POST',
          path: '/attachments',
          description: 'Envoi préalable du vocal des détails.',
        },
        {
          method: 'GET',
          path: '/group-voices/:voice',
          description:
            'Sert le vocal des détails (public, nom aléatoire servant de clé, cache immuable).',
        },
      ],
      socketEvents: [
        {
          name: 'social:changed',
          direction: 'server-to-client',
          description:
            'Avis `group-call-scheduled` ou `group-call-cancelled` aux autres membres, mise à jour silencieuse pour l’auteur.',
        },
        {
          name: 'conversation:updated',
          direction: 'server-to-client',
          description:
            'Les conversations ouvertes du groupe reçoivent le `scheduledCall` à jour.',
        },
        {
          name: 'call:started',
          direction: 'server-to-client',
          description:
            "À l’heure dite, l’appel sonne avec `reason: 'scheduled'` et le sujet (`title`).",
        },
      ],
      models: ['Group', 'GroupMember', 'User'],
      routes: ['/groupes/[groupId]'],
      constants: [
        {
          name: 'SCHEDULED_CALL_SWEEP_MS',
          value: '5 * 1000',
          description:
            'Fréquence du passage qui fait sonner les appels prévus.',
        },
        {
          name: 'MAX_CALL_DELAY_MS',
          value: '366 * 24 * 60 * 60 * 1000',
          description: 'Délai maximal pour prévoir un appel.',
        },
        {
          name: 'CALL_TITLE_MAX_LENGTH',
          value: '60',
          description: 'Longueur maximale du sujet.',
        },
        {
          name: 'CALL_DESCRIPTION_MAX_LENGTH',
          value: '280',
          description: 'Longueur maximale des détails écrits.',
        },
        {
          name: 'GROUP_VOICE_DESCRIPTION_MAX_MS',
          value: '60 * 1000',
          description:
            'Durée maximale du vocal des détails (même limite que la présentation vocale du groupe ; minimum `GROUP_VOICE_DESCRIPTION_MIN_MS`, 1000).',
        },
        {
          name: 'CALL_PUSH_TTL_S',
          value: '30',
          description: 'Durée de vie de la notification push de sonnerie.',
        },
      ],
      security: [
        'Prévoir exige le droit `call` dans le groupe, relu en base ; annuler exige d’être l’auteur, le propriétaire ou un administrateur.',
        'La plage horaire est vérifiée à l’heure du serveur ; le schéma Zod refuse détails écrits et vocaux en même temps.',
        'Le vocal est reconnu à sa signature (WebM, Ogg, MP4), jamais au type annoncé, et stocké sous un nom UUID ; `GroupVoicesService.find` n’accepte que ce format de nom.',
        'Le retrait de l’appel échu se fait par `updateMany` conditionnel : seul le passage qui le retire le fait sonner.',
        'Un groupe verrouillé ne sonne pas.',
      ],
    },
    implementation: {
      overview: [
        '`GroupsService.scheduleCall` et `cancelScheduledCall` écrivent l’appel sur la fiche du groupe ; `GroupsController` prévient les autres membres. `ScheduledCallsService.sweep` récupère les appels échus (`takeDueCalls`) et appelle `SocialGateway.ringScheduledCall`.',
        'Côté client, `GroupScheduledCall` (fiche du groupe) affiche le billet ou le formulaire (calendrier, heure, sujet, `VoiceOrTextFields` pour les détails), `ScheduledCallTicket` le billet avec compte à rebours et lecteur du vocal, et `ScheduledCallBanner` le rappel repliable en tête de la conversation.',
      ],
      flow: [
        'Si des détails vocaux sont enregistrés, le client les envoie par `POST /attachments`, puis appelle `PUT /groups/:groupId/scheduled-call`.',
        'Le serveur vérifie la plage horaire et le droit `call`, adopte le vocal (copie durable), écrit les colonnes `call*` du groupe, efface l’ancien vocal (sauf `keepVoice`) et la pièce jointe d’origine.',
        'Les autres membres reçoivent l’avis `group-call-scheduled` (et sa notification push) ; les conversations ouvertes reçoivent le `scheduledCall` à jour.',
        'Toutes les 5 secondes, `takeDueCalls` lit les groupes dont `callScheduledAt` est passé et efface leurs colonnes `call*` par `updateMany` conditionnel, fichier vocal compris.',
        'Pour chaque appel retiré, le service prévient les membres que la fiche a changé, puis, si le groupe n’est pas verrouillé, fait sonner (`call:started` et push) chez les membres qui ne sont pas déjà dans l’appel en cours.',
      ],
      decisions: [
        {
          choice:
            'Stocker l’appel prévu en base et le déclencher par balayage périodique.',
          reason:
            'Un appel peut être prévu jusqu’à un an à l’avance : il doit survivre aux redémarrages, et un passage toutes les 5 secondes (avec rattrapage au démarrage) suffit pour sonner à l’heure.',
        },
        {
          choice: 'Un seul appel prévu par groupe, sur la fiche du groupe.',
          reason:
            'Pas de nouvelle table ni de gestion de liste : reprogrammer remplace, et le billet reste simple à afficher partout.',
        },
        {
          choice:
            'Copier le vocal des détails dans le stockage durable des vocaux de groupe.',
          reason:
            'Les pièces jointes des conversations expirent ; le vocal doit vivre aussi longtemps que l’appel prévu, puis être effacé avec lui.',
        },
        {
          choice: 'Faire sonner au nom de l’auteur de l’appel prévu.',
          reason:
            'Chacun sait qui a organisé l’appel ; à défaut (compte supprimé), le propriétaire prend le relais.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/social/scheduled-calls.service.ts',
          role: 'Balayage périodique qui fait sonner les appels prévus arrivés à leur heure.',
        },
        {
          repo: 'backend',
          path: 'src/social/groups.service.ts',
          role: 'Prévoir, annuler et retirer les appels échus (`scheduleCall`, `cancelScheduledCall`, `takeDueCalls`).',
        },
        {
          repo: 'backend',
          path: 'src/social/groups.controller.ts',
          role: 'Routes `PUT` et `DELETE /groups/:groupId/scheduled-call` et avis aux membres.',
        },
        {
          repo: 'backend',
          path: 'src/social/scheduled-call.ts',
          role: 'Plage horaire permise (une minute à un an).',
        },
        {
          repo: 'backend',
          path: 'src/social/group-voices.service.ts',
          role: 'Adoption, stockage durable et suppression du vocal des détails.',
        },
        {
          repo: 'backend',
          path: 'src/social/social.schemas.ts',
          role: 'Schéma `scheduleCallSchema` : sujet, détails écrits ou vocaux, `keepVoice`.',
        },
        {
          repo: 'backend',
          path: 'prisma/schema.prisma',
          role: 'Colonnes `call*` du modèle `Group` et relation `ScheduledGroupCalls`.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/group-info/group-scheduled-call.tsx',
          role: 'Billet ou formulaire « Prévoir un appel » dans la fiche du groupe.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/scheduled-call-ticket.tsx',
          role: 'Billet avec heure, compte à rebours, sujet et détails (texte ou vocal).',
        },
        {
          repo: 'frontend',
          path: 'src/features/call/components/scheduled-call-banner.tsx',
          role: 'Rappel repliable en tête de la conversation, rouvert dans les dix dernières minutes.',
        },
      ],
    },
    related: [
      'appels-audio-video',
      'organisation-groupe',
      'moderation-groupe',
      'verrouillage-groupe',
      'notifications-push',
      'messages-programmes',
    ],
  },
];
