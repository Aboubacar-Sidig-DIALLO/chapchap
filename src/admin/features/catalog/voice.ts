import type { FeatureDoc } from '../feature-catalog.types';

/** Annuaire des fonctionnalités : les messages vocaux. */
export const voiceFeatures: FeatureDoc[] = [
  {
    slug: 'enregistrement-vocal',
    title: 'Enregistrer et envoyer un message vocal',
    category: 'voice',
    summary:
      'Maintenir l’orbe pour parler, ou passer en mains libres, mettre l’enregistrement en pause puis envoyer le vocal dans la conversation.',
    status: 'stable',
    since: '2026-11-25',
    audience: ['user'],
    tags: [
      'vocal',
      'micro',
      'orbe',
      'maintenir pour parler',
      'mains libres',
      'pause',
      'forme d’onde',
    ],
    functional: {
      overview: [
        'Le message vocal est l’action principale de l’application : un grand bouton rond, l’**orbe**, flotte au-dessus de la barre de saisie d’une conversation (ami ou groupe). On le maintient pour parler et on le relâche pour envoyer, comme dans les messageries vocales courantes.',
        'Un appui bref (ou un glissement vers le haut) passe en **mains libres** : on peut lâcher l’orbe, l’enregistrement continue. Le chronomètre devient alors un bouton **pause / reprise** pour chercher ses mots sans laisser de blanc dans le vocal.',
        'Pendant l’enregistrement, les autres participants voient « … enregistre un vocal ». Le vocal envoyé s’affiche avec sa durée et sa forme d’onde.',
      ],
      rules: [
        'Maintenir l’orbe enregistre ; relâcher envoie. Un appui de moins de 350 ms passe en mains libres ; glisser de 80 px vers le haut verrouille l’enregistrement ; glisser de 90 px vers la gauche puis relâcher l’annule.',
        'En mains libres, toucher l’orbe envoie le vocal (ou mène à la réécoute si l’option « Toujours réécouter avant d’envoyer » est active) ; la touche Échap annule l’enregistrement en cours.',
        'Un vocal de moins d’**1 seconde** n’est pas envoyé : le message « Message vocal trop court » s’affiche.',
        'Un vocal dure **5 minutes** au plus : à cette limite, il part tout seul (ou s’arrête pour la réécoute si l’utilisateur l’a demandé dans son profil).',
        'La pause coupe le micro et arrête le chronomètre : ni le temps ni la forme d’onde ne gardent de trace de la pause. Envoyer ou réécouter reste possible en pause.',
        'Le fichier envoyé pèse 10 Mo au plus ; sa forme d’onde compte 48 barres côté client, 64 au plus acceptées par le serveur.',
        'Dans un groupe, il faut avoir le droit d’envoyer des vocaux (restrictions de modération) : sinon l’envoi est refusé et l’activité « enregistre un vocal » n’est pas annoncée.',
        'En mode simplifié, l’orbe est plus grand, porte le chronomètre, et la consigne dit « touchez » ; la pause n’y est pas proposée.',
      ],
      scenarios: [
        {
          title: 'Vocal rapide en maintenant l’orbe',
          steps: [
            'L’utilisateur ouvre une conversation et maintient l’orbe.',
            'Le micro s’ouvre (« Ouverture du micro… »), le chronomètre défile, l’orbe réagit à sa voix.',
            'Il relâche : le vocal est envoyé et apparaît dans la conversation avec sa durée et son onde.',
          ],
        },
        {
          title: 'Vocal long en mains libres, avec une pause',
          steps: [
            'L’utilisateur touche brièvement l’orbe : l’enregistrement passe en mains libres.',
            'Il touche le chronomètre ⏸ pour chercher ses mots, puis ▶ pour reprendre le même vocal.',
            'Il touche « Envoyer » (ou l’orbe) : le vocal part d’un seul tenant, sans le silence de la pause.',
          ],
        },
      ],
      edgeCases: [
        'Micro refusé, absent, déjà utilisé ou page non sécurisée (hors HTTPS) : un message explique la cause, rien n’est envoyé.',
        'Recharger ou fermer l’onglet en plein enregistrement sur ordinateur : le navigateur demande d’abord confirmation.',
        'Échec de l’envoi du fichier : le message d’erreur propose « Renvoyer » avec le même vocal, sans réenregistrer.',
        'Sur téléphone, passer à une autre application ou verrouiller l’écran en plein enregistrement : le vocal est arrêté et gardé en brouillon (voir « Vocal non envoyé »).',
      ],
    },
    technical: {
      overview: [
        'Le client enregistre avec `MediaRecorder` (Opus en WebM ou Ogg, AAC en MP4 sur Safari), calcule la durée et la forme d’onde, envoie le fichier par `POST /attachments` (multipart, champs `durationMs` et `waveform`), puis publie le message par l’événement `message:send` avec l’identifiant de la pièce jointe.',
        'Le serveur garde le fichier sur disque sous un nom aléatoire, valide les métadonnées vocales (durée entière, positive, au plus `MAX_VOICE_DURATION_MS` ; onde de 64 barres au plus, valeurs 0–100), relit les droits de l’auteur en base, et diffuse `message:new`. Les messages vivent en mémoire (`ConversationStore`), jamais en base.',
      ],
      endpoints: [
        {
          method: 'POST',
          path: '/attachments',
          description:
            'Dépose le fichier audio (champ `file`), avec `durationMs` et `waveform` ; renvoie la pièce jointe (identifiant, type, `voice`).',
        },
        {
          method: 'GET',
          path: '/attachments/:id',
          description:
            'Sert le fichier pour la lecture, avec prise en charge des requêtes partielles (`Range`) et un cache privé limité à la durée de vie restante.',
        },
      ],
      socketEvents: [
        {
          name: 'message:send',
          direction: 'client-to-server',
          description:
            'Publie le message vocal (pièce jointe déjà déposée) ; accusé `{ ok }` ou erreur.',
        },
        {
          name: 'message:new',
          direction: 'server-to-client',
          description:
            'Le nouveau message, diffusé aux participants de la conversation.',
        },
        {
          name: 'activity',
          direction: 'client-to-server',
          description:
            '`recording` pendant l’enregistrement, `null` à l’arrêt ; rediffusé aux autres sauf si l’auteur n’a pas le droit d’envoyer de vocal.',
        },
      ],
      models: ['Friendship', 'UserBlock', 'Group', 'GroupMember'],
      routes: ['/amis/[userId]', '/groupes/[groupId]'],
      constants: [
        {
          name: 'MAX_VOICE_DURATION_MS',
          value: '5 * 60 * 1000 (5 min)',
          description:
            'Durée maximale d’un vocal, identique côté serveur et côté client.',
        },
        {
          name: 'MIN_VOICE_DURATION_MS',
          value: '1000',
          description:
            'En dessous, l’enregistrement est jugé accidentel et n’est pas envoyé (client).',
        },
        {
          name: 'MAX_FILE_SIZE',
          value: '10 * 1024 * 1024 (10 Mo)',
          description: 'Taille maximale d’une pièce jointe.',
        },
        {
          name: 'WAVEFORM_BARS / MAX_WAVEFORM_BARS',
          value: '48 / 64',
          description:
            'Barres de la forme d’onde produites par le client / acceptées par le serveur.',
        },
        {
          name: 'AUDIO_BITS_PER_SECOND',
          value: '32_000',
          description:
            'Débit d’enregistrement Opus, environ 240 ko par minute.',
        },
        {
          name: 'TAP_MAX_MS / LOCK_DISTANCE_PX / CANCEL_DISTANCE_PX',
          value: '350 / 80 / 90',
          description:
            'Seuils du geste « maintenir pour parler » : appui bref, verrouillage vers le haut, annulation vers la gauche.',
        },
      ],
      security: [
        'Le dépôt de fichier est réservé aux utilisateurs connectés (garde globale Better Auth) et écrit sur disque sous un UUID sans extension.',
        'Les droits (amitié, appartenance au groupe, restriction `voice`) sont relus en base à chaque envoi, pas seulement à la connexion.',
        'Les métadonnées vocales viennent du client : des valeurs incohérentes sont ignorées plutôt que de bloquer l’envoi.',
      ],
    },
    implementation: {
      overview: [
        '`startVoiceRecording` ouvre le micro (annulation d’écho, réduction de bruit), lance `MediaRecorder` et mesure le volume toutes les 60 ms via un `AnalyserNode` pour le chronomètre, l’orbe et la forme d’onde. La pause met le `MediaRecorder` en pause et rend la piste du micro muette (`track.enabled = false`) : reprise instantanée, sans redemander l’autorisation.',
        '`VoiceDock` orchestre l’orbe : états repos, maintien, verrouillé, envoi et réécoute ; `usePushToTalk` suit le geste sur `window` (le geste continue même si le bouton change) et avale le `click` qui suit le relâchement pour ne pas envoyer deux fois.',
      ],
      flow: [
        'Appui sur l’orbe : `usePushToTalk.onStart` crée l’identifiant du vocal et lance `useVoiceRecorder.start()`.',
        'Chaque tick (60 ms) mesure le volume, alimente le chronomètre et la liste des niveaux ; la durée exclut les pauses.',
        'Relâchement ou « Envoyer » : `finish()` arrête l’enregistrement, rejette un vocal de moins de `MIN_VOICE_DURATION_MS`, puis `send()` dépose le fichier (`uploadAttachment`) et appelle `onSend` avec la pièce jointe.',
        'Le serveur valide les métadonnées (`parseVoiceMetadata`), contrôle les droits (`actionsOfMessage` → action `voice`), ajoute le message au `ConversationStore` et diffuse `message:new`.',
      ],
      decisions: [
        {
          choice:
            'Mettre en pause le `MediaRecorder` et rendre le micro muet, plutôt que de le couper.',
          reason:
            'La reprise est instantanée et sans nouvelle demande d’autorisation ; le flux muet évite aussi qu’un direct (talkie-walkie) capte quoi que ce soit pendant la pause.',
        },
        {
          choice:
            'Mesurer le volume seulement pendant l’enregistrement effectif.',
          reason:
            'La forme d’onde ne garde ainsi aucune trace des pauses, comme le fichier lui-même.',
        },
        {
          choice:
            'Suivre le geste sur `window` et ignorer le `click` qui suit le relâchement.',
          reason:
            'Le bouton change d’icône (« envoyer ») pendant le geste : sans cela, le clic synthétique du navigateur enverrait aussitôt le vocal.',
        },
      ],
      files: [
        {
          repo: 'frontend',
          path: 'src/features/chat/components/voice-dock.tsx',
          role: 'L’orbe vocal : enregistrement, pause, envoi, réécoute, complément et brouillon.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/lib/voice-recording.ts',
          role: 'Ouverture du micro, `MediaRecorder`, pause muette, mesure du volume et forme d’onde.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/hooks/use-voice-recorder.ts',
          role: 'État React de l’enregistrement, durée maximale et remise du vocal interrompu.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/hooks/use-push-to-talk.ts',
          role: 'Geste « maintenir pour parler » : relâcher, verrouiller, annuler.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/lib/config.ts',
          role: 'Limites partagées avec le serveur (durée, taille, barres d’onde).',
        },
        {
          repo: 'backend',
          path: 'src/attachments/attachments.controller.ts',
          role: 'Dépôt (`POST /attachments`) et lecture (`GET /attachments/:id`) des fichiers.',
        },
        {
          repo: 'backend',
          path: 'src/attachments/attachments.service.ts',
          role: 'Validation des métadonnées vocales (`parseVoiceMetadata`).',
        },
        {
          repo: 'backend',
          path: 'src/chat/chat.gateway.ts',
          role: 'Événements `message:send` et `activity`, contrôle des droits.',
        },
        {
          repo: 'backend',
          path: 'src/social/group-rights.ts',
          role: '`actionsOfMessage` : un vocal exige le droit `voice`.',
        },
      ],
    },
    related: [
      'reecoute-avant-envoi',
      'complement-vocal-10s',
      'brouillon-vocal',
      'talkie-walkie',
      'moderation-groupe',
      'mode-simplifie',
    ],
  },
  {
    slug: 'reecoute-avant-envoi',
    title: 'Réécouter un vocal avant de l’envoyer',
    category: 'voice',
    summary:
      'S’arrêter sans envoyer pour se réécouter, puis envoyer, supprimer ou reprendre l’enregistrement à la suite, avec une option de profil pour toujours passer par la réécoute.',
    status: 'stable',
    since: '2026-11-27',
    audience: ['user'],
    tags: [
      'réécoute',
      'aperçu',
      'reprendre',
      'préférence',
      'toujours réécouter',
      'profil',
    ],
    functional: {
      overview: [
        'En mains libres, un bouton **casque** arrête l’enregistrement sans l’envoyer : une carte de réécoute apparaît au-dessus de l’orbe, qui devient un bouton lecture / pause. On peut alors **Envoyer**, **Supprimer** ou **Reprendre** : la suite s’enregistre à la fin du même vocal.',
        'Dans son profil, l’utilisateur peut activer « **Toujours réécouter avant d’envoyer** » : en mains libres, toucher l’orbe (ou atteindre la durée maximale) mène alors à la réécoute au lieu d’envoyer. Le réglage suit le compte, sur tous les appareils.',
      ],
      rules: [
        'Le bouton casque n’apparaît qu’en mains libres, pendant un enregistrement (même en pause), hors mode simplifié, et seulement si l’option « Toujours réécouter » est désactivée (l’orbe y mène déjà).',
        'Maintenir puis relâcher l’orbe envoie toujours directement, même avec l’option activée.',
        '« Reprendre » n’est proposé que s’il reste au moins 1 seconde avant la durée maximale de 5 minutes ; le chronomètre repart de la durée déjà enregistrée.',
        'Annuler pendant une reprise n’efface que la suite : on revient à la réécoute du vocal d’origine.',
        'Si la suite ne peut pas être assemblée au vocal réécouté, celui-ci reste tel quel et l’utilisateur en est averti.',
        'Une seule voix à la fois : lancer un vocal de la conversation met la réécoute en pause, et inversement.',
        'Arrêter pour réécouter pendant un direct (talkie-walkie) coupe le direct : le vocal partira ensuite comme un message ordinaire.',
        'La préférence est désactivée par défaut ; en cas d’échec d’enregistrement du réglage, l’interrupteur revient en arrière avec un message d’erreur.',
      ],
      scenarios: [
        {
          title: 'Se réécouter puis compléter',
          steps: [
            'En mains libres, l’utilisateur touche le casque : l’enregistrement s’arrête, la carte « Réécoutez votre vocal » s’affiche.',
            'Il touche l’orbe pour s’écouter, se déplace dans l’onde si besoin.',
            'Il touche « Reprendre », ajoute une phrase, puis « Envoyer » : un seul vocal part, l’original suivi de la suite.',
          ],
        },
        {
          title: 'Activer la réécoute systématique',
          steps: [
            'Sur la page de profil, l’utilisateur active « Toujours réécouter avant d’envoyer ».',
            'Dans une conversation, en mains libres, la consigne devient « Verrouillé · touchez pour réécouter ».',
            'Toucher l’orbe ouvre la réécoute ; il envoie ensuite d’un bouton.',
          ],
        },
      ],
      edgeCases: [
        'Vocal de moins d’1 seconde au moment d’arrêter pour réécouter : « Message vocal trop court », rien n’est gardé.',
        'Quitter la conversation pendant la réécoute : le vocal n’est pas perdu, il revient au retour comme « Vocal non envoyé ».',
        'Échap pendant la réécoute supprime le vocal réécouté.',
      ],
    },
    technical: {
      overview: [
        'La réécoute est entièrement côté client : le vocal arrêté devient un brouillon (`voiceDrafts`) lu par un lecteur local (`useAudioPlayer` sur une adresse `blob:`). La reprise enregistre une seconde prise puis l’assemble à la première avec `concatRecordings` (décodage, concaténation, réencodage WAV mono 16 kHz).',
        'La préférence est un champ additionnel Better Auth, `reviewBeforeSend`, colonne du modèle `User`, renvoyé avec la session et modifié par `authClient.updateUser`.',
      ],
      endpoints: [
        {
          method: 'POST',
          path: '/api/auth/update-user',
          description:
            'Route Better Auth : enregistre `reviewBeforeSend` pour l’utilisateur connecté.',
        },
      ],
      socketEvents: [],
      models: ['User'],
      routes: ['/profil', '/amis/[userId]', '/groupes/[groupId]'],
      constants: [
        {
          name: 'SAMPLE_RATE',
          value: '16_000',
          description:
            'Fréquence du vocal réassemblé (WAV PCM 16 bits mono, environ 2 Mo par minute).',
        },
        {
          name: 'MIN_VOICE_DURATION_MS',
          value: '1000',
          description:
            'Marge exigée avant la durée maximale pour proposer « Reprendre » (`canContinue`).',
        },
      ],
      security: [
        '`reviewBeforeSend` est modifiable par l’utilisateur lui-même seulement (`input: true` dans `additionalFields`) et n’est jamais montré à ses amis.',
        'Une mise à jour qui ne touche que des préférences (`PREFERENCE_FIELDS`) ne déclenche pas l’événement « compte modifié » envoyé aux amis.',
        'Le vocal réécouté ne quitte pas l’appareil tant qu’il n’est pas envoyé.',
      ],
    },
    implementation: {
      overview: [
        '`VoiceDock` remplace le vocal en cours par un brouillon (`replaceReview`) au lieu de l’envoyer ; la carte `VoiceReviewCard` affiche l’onde parcourable (`VoiceScrubber`) et l’orbe pilote le lecteur de réécoute. « Reprendre » relance `recorder.start({ offsetMs })` : la suite s’enregistre à part et rejoint le brouillon à l’arrêt (`stopRecording`).',
        'Le hook `useReviewBeforeSend` lit la préférence dans la session : la changer depuis le profil s’applique aussitôt partout, sans requête en plus.',
      ],
      flow: [
        'Casque (ou orbe avec la préférence) : `stopForReview()` coupe le direct éventuel, arrête l’enregistrement et appelle `replaceReview(recording)`.',
        'L’orbe devient lecture / pause du lecteur `preview` ; un vocal de la conversation lancé entre-temps met la réécoute en pause.',
        '« Reprendre » : `resumeReview()` démarre une nouvelle prise avec `offsetMs` égal à la durée du brouillon.',
        'À l’arrêt de la prise, `concatRecordings(review.recording, recording)` produit un seul fichier WAV et une onde fusionnée (`mergeWaveforms`) au prorata des durées.',
        '« Envoyer » : `sendReview()` vide le brouillon et envoie le vocal complet comme un vocal ordinaire, avec un nouvel identifiant.',
      ],
      decisions: [
        {
          choice:
            'Réassembler les prises en WAV côté client plutôt que de concaténer les fichiers compressés.',
          reason:
            'Deux fichiers WebM/MP4 ne se mettent pas bout à bout ; le WAV mono 16 kHz se lit partout, Safari compris, pour un poids acceptable (environ 2 Mo par minute).',
        },
        {
          choice:
            'Stocker la préférence dans le compte (champ additionnel Better Auth) plutôt que dans le navigateur.',
          reason:
            'Elle vaut sur tous les appareils et arrive avec la session, sans appel d’API dédié.',
        },
        {
          choice: 'Garder « maintenir puis relâcher » comme envoi direct.',
          reason:
            'Le geste rapide reste rapide ; seule la mains libres, où l’on a le temps, passe par la réécoute.',
        },
      ],
      files: [
        {
          repo: 'frontend',
          path: 'src/features/chat/components/voice-dock.tsx',
          role: '`stopForReview`, `resumeReview`, `sendReview`, `discardReview` et les boutons casque / Reprendre.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/voice-review-card.tsx',
          role: 'Carte de réécoute au-dessus de l’orbe.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/lib/voice-concat.ts',
          role: 'Assemblage de deux prises en un WAV, fusion des ondes, `canContinue`.',
        },
        {
          repo: 'frontend',
          path: 'src/features/profile/components/voice-settings.tsx',
          role: 'Interrupteur « Toujours réécouter avant d’envoyer » du profil.',
        },
        {
          repo: 'frontend',
          path: 'src/features/profile/hooks/use-review-before-send.ts',
          role: 'Lecture de la préférence dans la session.',
        },
        {
          repo: 'backend',
          path: 'src/auth/auth.ts',
          role: 'Champ additionnel `reviewBeforeSend` et filtre `isPreferencesOnly`.',
        },
        {
          repo: 'backend',
          path: 'prisma/schema.prisma',
          role: 'Colonne `User.reviewBeforeSend` (défaut `false`).',
        },
      ],
    },
    related: [
      'enregistrement-vocal',
      'brouillon-vocal',
      'complement-vocal-10s',
      'page-profil',
      'talkie-walkie',
    ],
  },
  {
    slug: 'complement-vocal-10s',
    title: 'Compléter son vocal dans les 10 secondes',
    category: 'voice',
    summary:
      'Juste après l’envoi d’un vocal, maintenir à nouveau l’orbe ajoute la suite au même message, tant que personne ne l’a écouté.',
    status: 'stable',
    since: '2026-11-30',
    audience: ['user'],
    tags: ['compléter', 'oubli', 'suite', 'vocal', '10 secondes', 'extend'],
    functional: {
      overview: [
        'On a oublié quelque chose ? Pendant **10 secondes** après l’envoi d’un vocal, l’orbe porte un « + » entouré d’un anneau qui se vide : le maintenir enregistre la suite, qui rejoint le vocal déjà envoyé. Le destinataire ne reçoit qu’un message, qui grandit, à la même place et à la même heure.',
        'Pendant cette fenêtre, les **options du prochain vocal** (vue unique, écouter ensemble, important, envoi programmé) sont verrouillées : elles ne s’appliqueraient pas à un complément.',
      ],
      rules: [
        'La fenêtre s’ouvre à l’envoi d’un vocal ordinaire et se referme après 10 secondes, au premier appui sur l’orbe, ou dès qu’un message écrit part.',
        'Un vocal à vue unique, programmé ou « à écouter ensemble » n’ouvre pas de fenêtre ; le serveur refuse aussi de compléter un vocal à vue unique, à écouter ensemble, de tour de table ou accompagné de texte.',
        'Le complément est refusé dès que quelqu’un a commencé à écouter le vocal, même à 0 %, ou si la fenêtre est passée (vérifié par le serveur : dernière version + 10 s + durée ajoutée + 30 s pour l’envoi) : la suite part alors comme un vocal à part (« Plus modifiable : envoyé à part »).',
        'Si les deux parties dépassent ensemble 5 minutes, la suite part à part (« Trop long ensemble : envoyé à part »).',
        'Le complément ne part pas en direct (talkie-walkie) : il rejoint un vocal déjà envoyé.',
        'Après un complément réussi (« Ajouté à votre vocal »), une nouvelle fenêtre de 10 secondes s’ouvre pour une suite supplémentaire.',
        'Les options sont verrouillées pendant la fenêtre ; leur bouton explique « Disponible dans quelques secondes : l’orbe complète votre vocal ».',
        'Fonction absente du mode simplifié.',
      ],
      scenarios: [
        {
          title: 'Ajouter une précision oubliée',
          steps: [
            'L’utilisateur envoie un vocal ; un « + » apparaît sur l’orbe (« Maintenir pour compléter le vocal »).',
            'Dans les 10 secondes, il maintient l’orbe et dit la précision ; la consigne indique « Relâchez pour compléter votre vocal ».',
            'Il relâche : le message déjà envoyé est remplacé par la version complète ; le destinataire voit un seul vocal, plus long.',
          ],
        },
      ],
      edgeCases: [
        'Le destinataire a commencé l’écoute entre-temps (dans la conversation ou depuis la file de l’accueil) : la suite est envoyée comme nouveau vocal.',
        'L’assemblage audio échoue : la suite part à part, rien n’est perdu.',
        'Envoi annulé (fermeture de la conversation pendant l’envoi) : rien ne part.',
        'Le serveur n’impose pas lui-même la fenêtre de 10 secondes : il accepte le complément tant que personne n’a écouté le vocal.',
      ],
    },
    technical: {
      overview: [
        'Le client réunit l’ancien et le nouveau vocal en un seul fichier (`concatRecordings`), le dépose par `POST /attachments`, puis émet `message:extend-voice` avec l’identifiant du message et de la nouvelle pièce jointe.',
        'Le serveur (`ConversationStore.extendVoice`) remplace la pièce jointe du message, renseigne `editedAt`, applique au nouveau fichier la date d’expiration du message, efface l’ancien fichier et diffuse `message:updated`.',
      ],
      endpoints: [
        {
          method: 'POST',
          path: '/attachments',
          description:
            'Dépôt de la version complète (les deux parties réunies).',
        },
      ],
      socketEvents: [
        {
          name: 'message:extend-voice',
          direction: 'client-to-server',
          description:
            '`{ messageId, attachmentId }` : remplace le vocal par sa version complète ; accusé `{ ok }` ou erreur (« Ce vocal a déjà été écouté : la suite part à part »).',
        },
        {
          name: 'message:updated',
          direction: 'server-to-client',
          description: 'Le message complété, diffusé à toute la conversation.',
        },
      ],
      models: ['Friendship', 'UserBlock', 'GroupMember', 'Group'],
      routes: ['/amis/[userId]', '/groupes/[groupId]'],
      constants: [
        {
          name: 'EXTEND_WINDOW_MS',
          value: '10_000',
          description:
            'Délai après l’envoi pendant lequel maintenir l’orbe complète le vocal (client).',
        },
        {
          name: 'NOTICE_MS',
          value: '3500',
          description:
            'Durée d’affichage du mot sous l’orbe (« Ajouté à votre vocal »…).',
        },
      ],
      security: [
        'Seul l’auteur peut compléter son message ; les droits d’envoi de vocal (`voice`) sont relus en base (`authorError`).',
        'La version complète ne peut pas être plus courte que l’originale (« Ce vocal ne complète pas le précédent »).',
        'Refus dès qu’une écoute, même partielle, est enregistrée (`listenedBy` ou `listenProgress` non vides) : on ne change pas ce que quelqu’un a déjà entendu.',
      ],
    },
    implementation: {
      overview: [
        '`VoiceDock` mémorise le dernier vocal envoyé (`lastVoice` : identifiant, enregistrement, heure d’envoi). Au début d’un appui, s’il est encore dans la fenêtre, il devient la cible (`extendTargetRef`) et la fenêtre est consommée ; à l’envoi, `extend()` tente le complément avant de se replier sur un envoi normal.',
        'Le verrouillage des options passe par le paramètre `areOptionsLocked` transmis au bouton d’options du composeur (`ComposerOptions`), désactivé tant que `lastVoice` existe.',
      ],
      flow: [
        'Envoi d’un vocal ordinaire réussi : `setLastVoice(justSent(id, recording))` ; un minuteur referme la fenêtre à `sentAt + EXTEND_WINDOW_MS`.',
        'Appui sur l’orbe dans la fenêtre : la cible est retenue, le direct n’est pas ouvert, la consigne devient « Relâchez pour compléter votre vocal ».',
        'Relâchement : `extend()` vérifie la durée cumulée, assemble les deux enregistrements, dépose le fichier et appelle `onExtend` (émission de `message:extend-voice`).',
        'Le serveur vérifie auteur, nature du message (vocal seul, sans vue unique, écoute ensemble ni tour de table), absence d’écoute et durée, puis remplace la pièce jointe et diffuse `message:updated`.',
        'Refus ou échec : la suite est envoyée comme nouveau vocal, avec un mot explicatif sous l’orbe.',
      ],
      decisions: [
        {
          choice:
            'Remplacer le fichier du message par la version complète, plutôt que d’ajouter un second vocal.',
          reason:
            'Le destinataire ne reçoit qu’un message : même identifiant, même place, même heure, et une seule écoute.',
        },
        {
          choice:
            'Interdire le complément dès la moindre écoute, et faire signaler l’écoute dès son début depuis la file de l’accueil (1 %).',
          reason:
            'Changer un vocal déjà entamé ferait entendre une version différente de celle commencée.',
        },
        {
          choice:
            'Verrouiller les options du prochain vocal pendant la fenêtre.',
          reason:
            'Elles ne s’appliqueraient pas à un complément ; les laisser actives ferait croire le contraire.',
        },
      ],
      files: [
        {
          repo: 'frontend',
          path: 'src/features/chat/components/voice-dock.tsx',
          role: 'Fenêtre de complément (`EXTEND_WINDOW_MS`), cible, `extend()` et repli sur un envoi à part.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/lib/voice-concat.ts',
          role: 'Assemblage des deux vocaux en un WAV.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/hooks/use-chat.ts',
          role: '`extendVoice` : émission de `message:extend-voice` et lecture de l’accusé.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/composer-options.tsx',
          role: 'Bouton d’options verrouillé (`areOptionsLocked`) pendant la fenêtre.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/chat-composer.tsx',
          role: 'Branche le complément (hors mode simplifié) et referme la fenêtre à chaque message écrit (`extendWindowKey`).',
        },
        {
          repo: 'backend',
          path: 'src/chat/chat.gateway.ts',
          role: 'Gestionnaire `message:extend-voice` : droits, remplacement du fichier, diffusion.',
        },
        {
          repo: 'backend',
          path: 'src/chat/conversation-store.ts',
          role: '`extendVoice` : règles métier du complément.',
        },
      ],
    },
    related: [
      'enregistrement-vocal',
      'reecoute-avant-envoi',
      'vue-unique',
      'ecouter-ensemble',
      'messages-programmes',
      'message-important',
    ],
  },
  {
    slug: 'brouillon-vocal',
    title: 'Vocal non envoyé gardé en brouillon',
    category: 'voice',
    summary:
      'Un vocal enregistré mais pas envoyé n’est pas perdu en quittant la conversation ni en rechargeant la page : il revient avec la pastille « Vocal non envoyé ».',
    status: 'stable',
    since: '2026-12-03',
    audience: ['user'],
    tags: [
      'brouillon',
      'vocal non envoyé',
      'pastille',
      'IndexedDB',
      'rechargement',
      'persistance',
    ],
    functional: {
      overview: [
        'Quitter une conversation en plein enregistrement ou en pleine réécoute ne perd plus le vocal : il est terminé, mis de côté, et retrouvé au retour dans la carte de réécoute, avec la pastille **« Vocal non envoyé »**. La même pastille apparaît sur la ligne de l’ami ou du groupe dans la liste de l’accueil.',
        'Le brouillon tient aussi après un **rechargement** de la page : il est écrit dans le stockage du navigateur, au nom du compte connecté, et effacé à la déconnexion.',
      ],
      rules: [
        'Une conversation garde au plus un vocal non envoyé ; un nouveau vocal mis en réécoute remplace l’ancien.',
        'Le brouillon est retrouvé en réécoute : on peut l’écouter, l’envoyer, le supprimer ou le reprendre.',
        'La pastille « Vocal non envoyé » n’apparaît que pour un vocal laissé en quittant la conversation (ou retrouvé après rechargement), pas pendant la réécoute en cours.',
        'Un vocal interrompu de moins d’1 seconde n’est pas gardé.',
        'Sur téléphone et tablette, passer la page en arrière-plan (autre application, écran verrouillé) termine l’enregistrement en cours et le garde en brouillon ; sur ordinateur, un onglet en arrière-plan continue d’enregistrer.',
        'Les brouillons appartiennent à un compte : un autre compte sur le même navigateur ne les voit pas, et ils sont effacés à la déconnexion.',
        'Un brouillon oublié est effacé au bout de 7 jours.',
      ],
      scenarios: [
        {
          title: 'Quitter la conversation en plein enregistrement',
          steps: [
            'L’utilisateur enregistre en mains libres puis ouvre une autre conversation.',
            'Sur l’accueil, la ligne de la première conversation affiche « Vocal non envoyé ».',
            'Il y revient : la carte de réécoute présente le vocal ; il l’envoie d’un bouton.',
          ],
        },
        {
          title: 'Rechargement de la page',
          steps: [
            'Un vocal attend en réécoute ; l’utilisateur recharge la page.',
            'Une fois la session reconnue, le vocal revient en brouillon, signalé « Vocal non envoyé ».',
          ],
        },
      ],
      edgeCases: [
        'Stockage du navigateur indisponible (navigation privée, quota) : le brouillon reste en mémoire le temps de la session, sans erreur affichée.',
        'Revenu dans la conversation avant que l’enregistrement interrompu soit finalisé, et déjà passé à autre chose : le brouillon n’écrase pas ce qui a été fait entre-temps.',
        'Interruption pendant une reprise : la suite rejoint le brouillon existant ; si l’assemblage échoue, le brouillon reste tel quel.',
        'Déconnexion lente du stockage : la déconnexion n’attend pas plus de 1,5 s l’effacement, qui reprendra à la connexion suivante.',
      ],
    },
    technical: {
      overview: [
        'Fonctionnalité purement côté client : aucun appel serveur. Un magasin en mémoire (`voiceDrafts`, lu avec `useSyncExternalStore`) garde un brouillon par clé de conversation, et chaque changement du son est recopié dans IndexedDB (`voiceDraftStorage`, base `voice-drafts`, magasin `drafts`, clé `userId:conversationKey`).',
        'Au chargement (salle de conversation ou accueil), `useRestoreVoiceDrafts(userId)` relit les brouillons du compte ; à la déconnexion, `voiceDrafts.clearAll()` vide la mémoire et le disque.',
      ],
      endpoints: [],
      socketEvents: [],
      models: [],
      routes: ['/', '/amis/[userId]', '/groupes/[groupId]'],
      constants: [
        {
          name: 'MAX_AGE_MS',
          value: '7 * 24 * 60 * 60 * 1000 (7 jours)',
          description: 'Âge au-delà duquel un brouillon est effacé du disque.',
        },
        {
          name: 'CLEAR_TIMEOUT_MS',
          value: '1500',
          description:
            'Attente maximale de l’effacement du disque lors de la déconnexion.',
        },
        {
          name: 'DB_NAME / STORE',
          value: '"voice-drafts" / "drafts"',
          description: 'Base et magasin IndexedDB des brouillons.',
        },
      ],
      security: [
        'Le son ne quitte jamais l’appareil tant qu’il n’est pas envoyé.',
        'Chaque entrée porte l’identifiant du compte : la restauration écarte et efface au passage les brouillons d’un autre compte et ceux trop anciens.',
        'La déconnexion (`leave-to-sign-in`, `session-signal`) efface tous les brouillons avant de quitter la page.',
      ],
    },
    implementation: {
      overview: [
        'Le brouillon vit hors de la page (`voice-drafts.ts`) : démonter la conversation ne le perd pas. `useVoiceRecorder` remet l’enregistrement en cours au démontage (`onInterrupted`), et `VoiceDock.keepInterrupted` le transforme en brouillon marqué `wasKept`.',
        'Les écritures disque sont sérialisées dans une file de promesses : elles s’appliquent dans l’ordre des changements, et un échec ne bloque pas les suivantes.',
      ],
      flow: [
        'Démontage du dock en plein enregistrement : `onInterrupted(pending)` → `keepInterrupted` attend le fichier, l’assemble au brouillon éventuel, l’ignore s’il dure moins d’1 s, puis `voiceDrafts.set(..., { wasKept: true })`.',
        'Démontage en pleine réécoute : `voiceDrafts.markKept(draftKey)` marque le brouillon existant.',
        'Sur appareil tactile, `visibilitychange` vers `hidden` : `stopForReview()` puis `markKept`.',
        'Chaque `voiceDrafts.set` qui change le son écrit (`save`) ou efface (`remove`) l’entrée IndexedDB du compte.',
        'Au montage de l’accueil ou d’une conversation, `restore(userId)` relit les entrées fraîches du compte ; celles déjà en mémoire, plus récentes, l’emportent.',
      ],
      decisions: [
        {
          choice: 'IndexedDB plutôt que `localStorage` pour le son.',
          reason:
            'Le son est binaire et volumineux ; IndexedDB stocke un `ArrayBuffer`, relu en `File` lisible partout, Safari compris.',
        },
        {
          choice:
            'Terminer l’enregistrement dès que la page passe en arrière-plan, mais seulement sur appareil tactile.',
          reason:
            'Sur mobile, le système coupe le micro et peut fermer la page sans prévenir ; sur ordinateur, l’onglet continue d’enregistrer et une confirmation avant fermeture suffit.',
        },
        {
          choice:
            'Rattacher chaque brouillon au compte et tout effacer à la déconnexion.',
          reason:
            'Sur un appareil partagé, un vocal privé ne doit pas réapparaître pour quelqu’un d’autre.',
        },
      ],
      files: [
        {
          repo: 'frontend',
          path: 'src/features/chat/lib/voice-drafts.ts',
          role: 'Magasin des brouillons en mémoire, restauration et effacement.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/lib/voice-draft-storage.ts',
          role: 'Persistance IndexedDB par compte et par conversation.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/voice-dock.tsx',
          role: '`keepInterrupted`, `markKept`, arrêt en arrière-plan sur mobile et confirmation avant fermeture.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/hooks/use-voice-recorder.ts',
          role: 'Remise de l’enregistrement en cours au démontage (`onInterrupted`).',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/voice-draft-badge.tsx',
          role: 'Pastille « Vocal non envoyé ».',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/friend-row.tsx',
          role: 'Pastille sur la ligne d’un ami (`useHasVoiceDraft`).',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/group-row.tsx',
          role: 'Pastille sur la ligne d’un groupe.',
        },
        {
          repo: 'frontend',
          path: 'src/features/auth/lib/leave-to-sign-in.ts',
          role: 'Efface les brouillons avant le retour à la connexion.',
        },
      ],
    },
    related: [
      'enregistrement-vocal',
      'reecoute-avant-envoi',
      'deconnexion-propre',
    ],
  },
  {
    slug: 'lecture-enchainee',
    title: 'Lecture enchaînée des vocaux et statut d’écoute',
    category: 'voice',
    summary:
      'Écouter d’un appui tous les vocaux non écoutés d’une conversation, avec des sons de transition, la reprise là où l’on s’était arrêté et un accusé d’écoute pour l’expéditeur.',
    status: 'stable',
    since: '2026-11-27',
    audience: ['user'],
    tags: [
      'lecture automatique',
      'non écoutés',
      'enchaînement',
      'sons',
      'reprise',
      'accusé d’écoute',
      'mini-lecteur',
    ],
    functional: {
      overview: [
        'Quand des vocaux attendent et que rien ne joue, une pastille « **Écouter N vocaux** » propose de tous les écouter à la suite, même séparés par d’autres messages : les vocaux **importants** d’abord, puis les autres dans l’ordre d’arrivée. Lancer un vocal qui fait partie d’une suite (plusieurs vocaux côte à côte du même côté) enchaîne aussi les suivants.',
        'Entre deux vocaux, une **tonalité de passage** (deux notes montantes) annonce la voix suivante ; à la fin d’une série enchaînée, un **son de fin** (trois notes descendantes) signale que c’est tout. Un mini-lecteur flottant indique « Vocal 2 sur 5 ».',
        'Un vocal quitté en cours d’écoute **reprend** là où on l’avait laissé (un peu avant), même lors d’une visite suivante. L’expéditeur suit l’écoute en direct : « Non écouté », « En écoute · 42 % », « Écouté à 42 % », puis « Écouté ».',
      ],
      rules: [
        'Un vocal est « non écouté » tant que l’utilisateur ne l’a pas entendu jusqu’au bout ; ses propres vocaux et ceux à vue unique ne comptent pas.',
        'Un seul vocal joue à la fois dans la conversation : en lancer un autre met le précédent en pause.',
        'Un vocal n’est marqué « écouté » qu’une fois entendu jusqu’au bout ; la progression intermédiaire est envoyée en pourcentage, sans jamais reculer.',
        'Reprise : si l’écoute s’était arrêtée après 3 secondes au moins, elle reprend 2 secondes avant le point atteint ; en deçà, ou une fois écouté en entier, le vocal repart du début.',
        'La lecture enchaînée affiche sa progression (« Vocal 2 sur 5 ») et permet de passer au suivant ; le vocal passé reste « non écouté ».',
        'Une pause pendant la tonalité de passage met le vocal suivant en attente, prêt à être relancé.',
        'Le son de fin ne retentit qu’à la fin d’une série enchaînée, pas après un vocal écouté seul.',
        'L’accusé d’écoute de l’expéditeur suit l’auditeur : en écoute (avec pourcentage), écouté en partie (meilleure progression), écouté (liste des auditeurs).',
      ],
      scenarios: [
        {
          title: 'Rattraper les vocaux d’une conversation',
          steps: [
            'L’utilisateur ouvre un groupe où 4 vocaux l’attendent, dont un important ; la pastille « Écouter 4 vocaux » s’affiche.',
            'Il appuie : le vocal important joue d’abord, puis les trois autres, séparés par la tonalité de passage.',
            'Après le dernier, le son de fin retentit ; chaque auteur voit son vocal passer à « Écouté ».',
          ],
        },
        {
          title: 'Reprendre une écoute interrompue',
          steps: [
            'L’utilisateur écoute 1:10 d’un vocal de 2 minutes, puis quitte la conversation.',
            'Plus tard, il relance le vocal : la lecture repart à 1:08.',
          ],
        },
      ],
      edgeCases: [
        'Un vocal reçu pendant la lecture enchaînée rejoint la suite s’il est non écouté (la liste est recalculée à chaque passage).',
        'Saut volontaire vers un moment cité (réponse, réaction) : la lecture enchaînée s’interrompt.',
        'Lecture refusée par le navigateur faute de geste récent : le bouton lecture reste disponible.',
        'Déconnexion de l’auditeur : son état « en écoute » disparaît aussitôt chez les autres.',
      ],
    },
    technical: {
      overview: [
        'Côté client, `VoicePlaybackProvider` coordonne tous les lecteurs d’une conversation : file des vocaux, suites, lecture enchaînée, sons de transition (`playSound` de `ui-sounds`), mesure du son pour l’orbe et accusés envoyés au serveur.',
        'Côté serveur, le `ConversationStore` garde pour chaque vocal `listenedBy` (écouté en entier) et `listenProgress` (pourcentage maximal par auditeur), en mémoire ; l’état « en écoute » est éphémère et n’est jamais stocké.',
      ],
      endpoints: [],
      socketEvents: [
        {
          name: 'voice:listening',
          direction: 'client-to-server',
          description:
            'L’auditeur écoute ce vocal (`messageId`) ou s’arrête (`null`) ; rediffusé aux autres, et remis à `null` à sa déconnexion.',
        },
        {
          name: 'voice:progress',
          direction: 'client-to-server',
          description:
            '`{ messageId, percent }` (entier 0–100) ; rediffusé à toute la conversation seulement s’il avance.',
        },
        {
          name: 'voice:listened',
          direction: 'client-to-server',
          description:
            'Vocal écouté jusqu’au bout ; rediffusé à la conversation `{ messageId, user }`.',
        },
        {
          name: 'social:voice-listened',
          direction: 'server-to-client',
          description:
            'Prévient les autres écrans de l’auditeur (espace `social`) pour retirer le vocal de sa file d’attente.',
        },
      ],
      models: [],
      routes: ['/amis/[userId]', '/groupes/[groupId]'],
      constants: [
        {
          name: 'HANDOFF_DURATION_MS / HANDOFF_BREATH_MS',
          value: '380 / 250',
          description:
            'Durée de la tonalité de passage, puis souffle avant la voix suivante.',
        },
        {
          name: 'HANDOFF_VOLUME',
          value: '0.7',
          description: 'Volume des sons de passage et de fin.',
        },
        {
          name: 'REWIND_MS / MIN_RESUME_MS',
          value: '2000 / 3000',
          description:
            'Recul à la reprise, et seuil en deçà duquel le vocal repart du début.',
        },
      ],
      security: [
        'Le serveur n’enregistre écoute et progression que pour le vocal d’un autre (`findVoiceOfOthers`) : impossible de marquer son propre vocal comme écouté.',
        'La progression est validée (entier de 0 à 100) et ne recule jamais.',
        'Un vocal à vue unique est exclu de la lecture enchaînée : il s’ouvre à part, une fois.',
      ],
    },
    implementation: {
      overview: [
        'Le fournisseur construit la file des vocaux (pièces jointes audio, hors vue unique), l’ordre de la lecture enchaînée (importants d’abord) et les suites de vocaux contigus. À la fin d’un vocal (`handleEnded`), il choisit le suivant selon le mode en cours et passe par `handOffTo` : tonalité, souffle, puis lecture ; tout geste interrompt ce passage via un `AbortController`.',
        'Un seul `AudioContext`, réveillé au premier geste de l’utilisateur, sert à mesurer le son du vocal en cours pour animer l’orbe ; les lecteurs exposent `play`, `pause`, `seekTo` et `getPositionMs` au coordinateur.',
      ],
      flow: [
        'Lecture : `handlePlay` met en pause le vocal précédent, branche la mesure du son et publie `nowPlaying` ; un effet émet `voice:listening` pour un vocal reçu.',
        'Pendant la lecture, `handleProgress` envoie le pourcentage (`reportListenProgress`, une fois par point gagné).',
        'Fin : `handleEnded` envoie 100 % puis `voice:listened`, choisit le suivant (`upcomingAfter`) et lance `handOffTo` avec la tonalité `handoff`, ou joue le son `done` en fin de série.',
        'Le serveur met à jour `listenProgress` et `listenedBy`, rediffuse `voice:progress` / `voice:listened` et notifie `social:voice-listened` aux autres écrans de l’auditeur.',
        'À la réouverture, `getResumePositionMs` calcule la position de reprise à partir de `listenProgress` ; `useAudioPlayer` l’applique une fois le fichier prêt.',
      ],
      decisions: [
        {
          choice:
            'Ne marquer « écouté » qu’au bout du vocal, mais suivre la progression en pourcentage.',
          reason:
            'L’expéditeur sait si on l’a vraiment entendu, et l’auditeur peut reprendre au bon endroit sur n’importe quel écran.',
        },
        {
          choice:
            'Reprendre 2 secondes avant le point atteint, et repartir du début sous 3 secondes.',
          reason:
            'On retrouve le fil de la phrase ; une écoute à peine entamée ne mérite pas de reprise.',
        },
        {
          choice:
            'Des sons synthétisés (Web Audio) pour le passage et la fin, plutôt que des fichiers.',
          reason:
            'Aucun fichier à charger, et une écoute « sans regarder » : on entend qu’une autre voix arrive ou que tout est écouté.',
        },
      ],
      files: [
        {
          repo: 'frontend',
          path: 'src/features/chat/components/voice-playback.tsx',
          role: 'Coordinateur de l’écoute : file, suites, lecture enchaînée, sons, accusés.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/hooks/use-audio-player.ts',
          role: 'Lecteur d’un vocal : vitesse, progression, position de reprise.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/lib/listen-resume.ts',
          role: 'Calcul de la position de reprise.',
        },
        {
          repo: 'frontend',
          path: 'src/components/ui-sounds.ts',
          role: 'Sons `handoff`, `done` et `chime` synthétisés.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/message-list.tsx',
          role: 'Pastille « Écouter N vocaux ».',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/floating-player.tsx',
          role: 'Mini-lecteur flottant (« Vocal 2 sur 5 »).',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/listen-status.tsx',
          role: 'Accusé d’écoute affiché à l’expéditeur.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/hooks/use-chat.ts',
          role: 'Émission et réception des événements `voice:*`.',
        },
        {
          repo: 'backend',
          path: 'src/chat/chat.gateway.ts',
          role: 'Gestionnaires `voice:listening`, `voice:progress`, `voice:listened`.',
        },
        {
          repo: 'backend',
          path: 'src/chat/conversation-store.ts',
          role: '`markListened`, `updateListenProgress`, `canListen`.',
        },
      ],
    },
    related: [
      'vitesse-de-lecture',
      'ecoute-plein-ecran',
      'ecoute-ecran-verrouille',
      'file-ecoute-accueil',
      'podcast-groupe',
      'message-important',
      'compteur-non-lus',
    ],
  },
  {
    slug: 'vitesse-de-lecture',
    title: 'Vitesse de lecture des vocaux',
    category: 'voice',
    summary:
      'Écouter les vocaux en ×1, ×1,5 ou ×2, une vitesse retenue par l’appareil pour toutes les conversations.',
    status: 'stable',
    since: '2026-11-27',
    audience: ['user'],
    tags: ['vitesse', 'accélérer', '1,5×', '2×', 'lecture'],
    functional: {
      overview: [
        'Chaque bulle vocale porte un petit bouton de vitesse qui fait défiler ×1 → ×1,5 → ×2 → ×1. La vitesse choisie vaut pour toute la conversation et reste retenue par l’appareil pour les suivantes, y compris dans la file d’écoute de l’accueil.',
      ],
      rules: [
        'Trois vitesses seulement : 1, 1,5 et 2 ; l’affichage utilise la virgule française (« 1,5× »).',
        'La vitesse est commune à tous les vocaux de la conversation et à la file d’écoute de l’accueil.',
        'Elle est retenue sur l’appareil (pas sur le compte) ; par défaut ×1.',
        'En mode simplifié, le bouton est masqué et les vocaux passent à vitesse normale.',
        'Les durées d’écoute annoncées par le mode podcast tiennent compte de la vitesse choisie.',
      ],
      scenarios: [
        {
          title: 'Accélérer un long vocal',
          steps: [
            'L’utilisateur touche « 1× » sur une bulle vocale : la lecture passe à 1,5×.',
            'Il ouvre une autre conversation : les vocaux y sont aussi lus à 1,5×.',
          ],
        },
      ],
      edgeCases: [
        'Stockage du navigateur indisponible (navigation privée) : la vitesse vaut pour la session, puis revient à ×1.',
        'Valeur stockée inconnue : la vitesse revient à ×1.',
      ],
    },
    technical: {
      overview: [
        'Fonctionnalité côté client : la vitesse est lue et écrite dans `localStorage` (clé `chapchap:playback-rate`, effacée pour ×1) et appliquée à l’élément `<audio>` (`playbackRate`) par `useAudioPlayer`.',
      ],
      endpoints: [],
      socketEvents: [],
      models: [],
      routes: ['/', '/amis/[userId]', '/groupes/[groupId]'],
      constants: [
        {
          name: 'PLAYBACK_RATES',
          value: '[1, 1.5, 2]',
          description: 'Vitesses proposées, dans l’ordre du bouton.',
        },
        {
          name: 'STORAGE_KEY',
          value: '"chapchap:playback-rate"',
          description: 'Clé `localStorage` de la vitesse retenue.',
        },
      ],
      security: [
        'Aucune donnée envoyée au serveur ; toute valeur stockée hors de la liste est ignorée.',
      ],
    },
    implementation: {
      overview: [
        '`VoicePlaybackProvider` tient la vitesse dans son état (initialisée par `readPlaybackRate`) et la passe à chaque lecteur ; `cycleRate` passe à la suivante et l’enregistre. La file de l’accueil relit la même préférence.',
      ],
      flow: [
        'Le bouton `PlaybackRateButton` appelle `cycleRate`.',
        '`nextPlaybackRate` donne la vitesse suivante, `storePlaybackRate` l’écrit, l’état du fournisseur se met à jour.',
        'Chaque lecteur applique la nouvelle vitesse à son `<audio>`, y compris celui en cours.',
      ],
      decisions: [
        {
          choice: 'Retenir la vitesse par appareil plutôt que par compte.',
          reason:
            'C’est une habitude d’écoute liée au contexte (casque, haut-parleur) ; aucune requête serveur n’est nécessaire.',
        },
        {
          choice: 'Forcer ×1 en mode simplifié.',
          reason:
            'Le mode simplifié retire les réglages secondaires ; une vitesse accélérée oubliée y serait déroutante.',
        },
      ],
      files: [
        {
          repo: 'frontend',
          path: 'src/features/chat/lib/playback-rate.ts',
          role: 'Vitesses, lecture et écriture de la préférence, format « 1,5× ».',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/playback-rate-button.tsx',
          role: 'Bouton de vitesse des bulles vocales.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/voice-playback.tsx',
          role: 'Vitesse commune à la conversation (`rate`, `cycleRate`).',
        },
        {
          repo: 'frontend',
          path: 'src/features/listen-queue/hooks/use-listen-queue.ts',
          role: 'Réutilise la vitesse retenue dans la file de l’accueil.',
        },
      ],
    },
    related: ['lecture-enchainee', 'file-ecoute-accueil', 'mode-simplifie'],
  },
  {
    slug: 'ecoute-plein-ecran',
    title: 'Écoute en plein écran',
    category: 'voice',
    summary:
      'Ouvrir un vocal dans une vue immersive : l’avatar de celui qui parle, une grande onde à parcourir, et des gestes pour passer d’un vocal à l’autre.',
    status: 'stable',
    since: '2026-11-30',
    audience: ['user'],
    tags: ['plein écran', 'immersif', 'balayage', 'swipe', '10 secondes'],
    functional: {
      overview: [
        'Un bouton « Écouter en plein écran » sur chaque bulle vocale ouvre une vue sans le reste de la conversation : l’avatar de l’auteur, entouré d’ondes qui suivent sa voix, la grande forme d’onde à parcourir, le temps, et les commandes lecture / pause, reculer et avancer de 10 secondes.',
        'On glisse vers la gauche pour le vocal suivant, vers la droite pour le précédent, vers le bas pour revenir à la conversation ; au clavier, flèches gauche / droite et Échap.',
      ],
      rules: [
        'Ouvrir la vue lance la lecture du vocal (dans le geste de l’utilisateur).',
        'Le vocal précédent / suivant est celui de la conversation, dans l’ordre d’affichage, écouté ou non, hors vue unique.',
        'Changer de vocal arrête le précédent et lance le suivant.',
        'Pendant une lecture enchaînée, la vue suit le vocal qui se met à jouer.',
        'Accusés d’écoute, progression, vitesse, mini-lecteur et enchaînement restent les mêmes, vue ouverte ou fermée.',
        'Un vocal marqué important affiche son badge dans la vue.',
        'Le bouton plein écran est masqué en mode simplifié.',
      ],
      scenarios: [
        {
          title: 'Écouter attentivement une série de vocaux',
          steps: [
            'L’utilisateur touche l’icône d’agrandissement d’une bulle vocale : la vue plein écran s’ouvre et le vocal démarre.',
            'Il recule de 10 secondes pour réentendre un passage.',
            'Il glisse vers la gauche pour le vocal suivant, puis vers le bas pour revenir à la conversation.',
          ],
        },
      ],
      edgeCases: [
        'Le vocal affiché disparaît (expiré, retiré) : la vue se ferme d’elle-même.',
        'Premier ou dernier vocal : le bouton précédent ou suivant est désactivé.',
      ],
    },
    technical: {
      overview: [
        'Composant client sans contrat serveur propre : `ImmersivePlayerProvider` (placé dans `VoicePlaybackProvider`) ne lit rien lui-même, il pilote le lecteur du vocal resté dans la conversation via `getPlayer(attachmentId)`. Les accusés passent donc par les mêmes événements que la lecture ordinaire.',
      ],
      endpoints: [],
      socketEvents: [],
      models: [],
      routes: ['/amis/[userId]', '/groupes/[groupId]'],
      constants: [
        {
          name: 'SKIP_MS',
          value: '10_000',
          description: 'Saut des boutons reculer / avancer.',
        },
        {
          name: 'SWIPE_DISTANCE / SWIPE_VELOCITY',
          value: '80 px / 500 px/s',
          description:
            'Glissement assez long ou assez vif pour changer de vocal ou fermer la vue.',
        },
      ],
      security: [
        'Aucun accès supplémentaire : la vue ne montre que les vocaux déjà chargés dans la conversation, vue unique exclue.',
      ],
    },
    implementation: {
      overview: [
        'La vue est une boîte de dialogue plein écran ; la scène est déplaçable (`drag`) et `handleDragEnd` distingue le glissement horizontal (changer de vocal) du glissement vers le bas (fermer). La position est lue à chaque image sur le lecteur et écrite dans une variable CSS, sans re-rendu.',
      ],
      flow: [
        'Le bouton de la bulle appelle `immersive.open(attachmentId)` : la vue s’ouvre et lance le lecteur s’il ne joue pas déjà.',
        'Glissement ou flèche : `onNavigate` met en pause le vocal courant et lance la cible ; l’animation part dans le sens du geste.',
        'Lecture enchaînée : quand `nowPlaying` change, le fournisseur bascule la vue sur le nouveau vocal.',
        'Fermeture (bas, Échap, bouton) : la vue se ferme, la lecture continue dans le mini-lecteur.',
      ],
      decisions: [
        {
          choice:
            'Piloter le lecteur existant de la conversation au lieu d’en créer un second.',
          reason:
            'Un seul élément audio par vocal : accusés, progression, vitesse et enchaînement restent cohérents, vue ouverte ou non.',
        },
        {
          choice: 'Écrire la progression dans une variable CSS à chaque image.',
          reason:
            'Une onde fluide sans re-rendu React ; le temps affiché ne se met à jour qu’à chaque seconde.',
        },
      ],
      files: [
        {
          repo: 'frontend',
          path: 'src/features/chat/components/immersive-player.tsx',
          role: 'Fournisseur et vue plein écran, gestes et clavier.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/voice-message.tsx',
          role: 'Bouton « Écouter en plein écran » de la bulle vocale.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/voice-scrubber.tsx',
          role: 'Forme d’onde parcourable.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/voice-playback.tsx',
          role: 'Accès aux lecteurs (`getPlayer`) et à la liste des vocaux.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/chat-room.tsx',
          role: 'Place `ImmersivePlayerProvider` dans la conversation.',
        },
      ],
    },
    related: ['lecture-enchainee', 'vitesse-de-lecture', 'mode-simplifie'],
  },
  {
    slug: 'ecoute-ecran-verrouille',
    title: 'Écouter écran verrouillé, avec des écouteurs',
    category: 'voice',
    summary:
      'Piloter l’écoute des vocaux depuis l’écran verrouillé et les boutons du casque : lecture, pause, suivant, retour au début, ±10 s.',
    status: 'stable',
    since: '2026-12-04',
    audience: ['user'],
    tags: [
      'écran verrouillé',
      'Media Session',
      'casque',
      'Bluetooth',
      'écouteurs',
      'arrière-plan',
    ],
    functional: {
      overview: [
        'Pendant l’écoute d’un vocal (dans une conversation, en lecture enchaînée, en podcast ou depuis la file de l’accueil), l’écran verrouillé, la montre ou la voiture affichent « **Vocal de Léa · Rando** », la photo de l’auteur, « Vocal 2 sur 7 » et une barre de progression, avec les commandes du système.',
        'Les boutons d’un casque Bluetooth passent par le même chemin : on met en pause, on relance ou on passe au suivant sans sortir le téléphone.',
      ],
      rules: [
        'Titre : « Vocal de [auteur] · [groupe] » en groupe, « Vocal de [auteur] » entre amis, « Vocal d’[auteur] » devant une voyelle ; un simple fichier audio garde son nom.',
        'Sous-titre : « Vocal N sur M » en lecture enchaînée, préfixé de « Podcast · » en mode podcast ; sinon le nom de l’application.',
        'Pochette : la photo de l’auteur, ou l’icône de l’application.',
        'Commandes : lecture, pause, arrêt, avancer / reculer (10 s par défaut), se placer, « précédent » revient au début du vocal, « suivant » passe au vocal suivant.',
        '« Suivant » n’est actif que s’il y a un vocal après ; sinon le bouton est grisé.',
        'Un seul lecteur tient l’écran verrouillé à la fois : celui qui se libère n’efface pas ce qu’un autre vient d’y mettre.',
        'Pendant l’annonce parlée de la file de l’accueil, l’écran verrouillé est déjà en « lecture » et propose pause.',
      ],
      scenarios: [
        {
          title: 'Écouter ses vocaux téléphone en poche',
          steps: [
            'L’utilisateur lance « Écouter les 7 vocaux en attente » puis verrouille son téléphone.',
            'L’écran verrouillé affiche « Vocal de Léa · Rando », « Vocal 1 sur 7 » et la photo de Léa.',
            'Il appuie deux fois sur le bouton de son casque : le vocal suivant commence.',
          ],
        },
      ],
      edgeCases: [
        'Navigateur sans Media Session : la lecture fonctionne, sans commandes système.',
        'Commande non prise en charge par le navigateur : le bouton correspondant n’apparaît simplement pas.',
        'Relance depuis l’écran verrouillé sans toucher la page : le contexte audio est réveillé pour que le son ne reste pas muet.',
        'Le maintien de la lecture en arrière-plan dépend du navigateur et du système.',
      ],
    },
    technical: {
      overview: [
        'Le hook `useMediaSession` (API `navigator.mediaSession`) publie la piste (`MediaMetadata`), l’état lecture / pause et la position (`setPositionState`), et pose les gestionnaires d’actions. Il est utilisé par `VoicePlaybackProvider` (conversation, lecture enchaînée, podcast) et par `useListenQueue` (file de l’accueil). Aucun contrat serveur propre.',
      ],
      endpoints: [],
      socketEvents: [],
      models: [],
      routes: ['/', '/amis/[userId]', '/groupes/[groupId]'],
      constants: [
        {
          name: 'DEFAULT_SEEK_OFFSET_S',
          value: '10',
          description:
            'Pas d’avance / recul quand le système ne précise pas de durée.',
        },
      ],
      security: [
        'Seuls le nom de l’auteur, le nom du groupe et la photo de profil apparaissent sur l’écran verrouillé, jamais le contenu d’un message écrit.',
      ],
    },
    implementation: {
      overview: [
        'Un jeton propre à chaque utilisateur du hook et une variable `owner` au niveau du module garantissent qu’un seul lecteur tient la session ; au démontage, seul le propriétaire efface métadonnées, état et gestionnaires. Les gestionnaires lisent toujours les commandes du dernier rendu (`useEffectEvent`) sans être reposés.',
      ],
      flow: [
        'Une piste devient active : le hook prend la session et pose `play`, `pause`, `stop`, `seekbackward`, `seekforward`, `seekto` et `previoustrack`.',
        '`nexttrack` est posé ou retiré selon qu’un vocal suit.',
        'Titre, sous-titre et pochette sont écrits dans `MediaMetadata` ; l’état et la position sont resynchronisés à chaque lecture / pause et quand la page passe en arrière-plan.',
        'Côté conversation, la commande `play` réveille d’abord l’`AudioContext` suspendu avant de relancer le lecteur.',
      ],
      decisions: [
        {
          choice:
            '« Précédent » revient au début du vocal au lieu de changer de vocal.',
          reason:
            'Comme sur un lecteur de musique : réécouter ce qu’on vient de manquer est le besoin le plus courant.',
        },
        {
          choice:
            'Un hook unique partagé par la conversation et la file de l’accueil.',
          reason:
            'Même présentation partout, et un propriétaire unique qui évite que deux lecteurs se disputent l’écran verrouillé.',
        },
      ],
      files: [
        {
          repo: 'frontend',
          path: 'src/lib/media-session.ts',
          role: 'Hook `useMediaSession` et titre `voiceTrackTitle`.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/voice-playback.tsx',
          role: 'Piste et commandes de la conversation (lecture enchaînée, podcast).',
        },
        {
          repo: 'frontend',
          path: 'src/features/listen-queue/hooks/use-listen-queue.ts',
          role: 'Piste et commandes de la file de l’accueil.',
        },
        {
          repo: 'frontend',
          path: 'src/lib/audio-context.ts',
          role: 'Fermeture sûre des contextes audio.',
        },
        {
          repo: 'frontend',
          path: 'src/lib/spoken.ts',
          role: 'Formes parlées des noms (« de » / « d’ ») utilisées dans le titre.',
        },
      ],
    },
    related: ['lecture-enchainee', 'file-ecoute-accueil', 'podcast-groupe'],
  },
  {
    slug: 'file-ecoute-accueil',
    title: 'Écouter tous les vocaux en attente depuis l’accueil',
    category: 'voice',
    summary:
      'Depuis l’accueil, enchaîner d’un geste les vocaux en attente de tous ses amis et groupes, chacun annoncé par un carillon et son nom dit à voix haute.',
    status: 'stable',
    since: '2026-12-03',
    audience: ['user'],
    tags: [
      'accueil',
      'file d’écoute',
      'vocaux en attente',
      'carillon',
      'synthèse vocale',
      'annonce',
    ],
    functional: {
      overview: [
        'Sur l’accueil, une carte propose « **Écouter les 7 vocaux en attente** » avec leurs provenances (« De Léa, Rando et 2 autres »). Un appui les joue à la suite, toutes conversations confondues : la carte devient un lecteur avec pause, suivant, arrêt et un réglage des annonces parlées.',
        'Chaque vocal s’annonce comme le ferait un présentateur : un **carillon**, puis le nom dit à voix haute (« Bonjour ! 7 vocaux vous attendent. On commence avec Léa, dans le groupe Rando. », « Léa continue. », « Et pour finir, Tom. »). À la fin : un son de fin et « Et voilà, vous êtes à jour. »',
      ],
      rules: [
        'La file contient les vocaux reçus pas encore écoutés jusqu’au bout, encore présents, ni supprimés, ni à vue unique, ni scellés (à écouter ensemble), ni envoyés par soi-même.',
        'Ordre : les vocaux importants d’abord, puis conversation par conversation (celle qui attend depuis le plus longtemps en premier), chacune dans l’ordre d’arrivée.',
        'Un vocal entendu jusqu’au bout est « écouté » et « vu » pour de bon, comme dans sa conversation ; un vocal sauté ou interrompu garde sa progression et reprendra là.',
        'Commencer l’écoute d’un vocal le marque aussitôt entamé : son auteur ne peut plus le compléter.',
        'Ouvrir une conversation arrête la file : une seule voix à la fois.',
        'La file se met à jour en temps réel : un nouveau vocal la rejoint, un vocal écouté ailleurs (conversation, podcast, autre écran) la quitte aussitôt.',
        'Les annonces parlées se coupent d’un bouton (choix retenu par l’appareil, partagé avec le mode podcast) ; le carillon reste.',
        'Rien en attente : la carte ne s’affiche pas.',
      ],
      scenarios: [
        {
          title: 'Rattraper tous ses vocaux en une fois',
          steps: [
            'L’utilisateur ouvre l’accueil : « Écouter les 5 vocaux en attente · De Léa, Rando et 1 autre ».',
            'Il appuie : carillon, « Bonjour ! 5 vocaux vous attendent… », puis le premier vocal.',
            'Il passe un vocal qu’il écoutera plus tard ; les autres s’enchaînent.',
            'À la fin, le son de fin et « Et voilà, vous êtes à jour » ; les conversations ne comptent plus ces vocaux comme non lus.',
          ],
        },
      ],
      edgeCases: [
        'Vocal disparu entre-temps (retiré, supprimé, expiré) : il est illisible, la file passe au suivant ; le serveur répond « Ce vocal n’est plus à écouter ».',
        'Amitié rompue ou sortie du groupe : les vocaux de cette conversation ne sont plus proposés.',
        'Hors ligne : la file reste telle quelle et se recharge à la reconnexion.',
        'Appareil sans synthèse vocale : pas d’annonce parlée ni de réglage, seulement le carillon.',
        'Quitter la page pendant l’écoute : la progression part quand même (`keepalive`).',
      ],
    },
    technical: {
      overview: [
        'Le serveur expose la file par `GET /conversations/unheard-voices` : `ChatService.unheardVoicesFor` parcourt les conversations en mémoire, `ConversationAccessService.open` revérifie en base l’accès à chacune, puis `orderListenQueue` ordonne le résultat (`UnheardVoice[]`).',
        'L’écoute est rapportée par `POST /conversations/voice-listens` (`percent` 0–100), sans connexion socket à la conversation : `ChatGateway.recordListen` met à jour progression, écoute et « vu », et prévient la conversation comme les autres écrans de l’auditeur. Le client recharge la file sur les événements de l’espace `social`.',
      ],
      endpoints: [
        {
          method: 'GET',
          path: '/conversations/unheard-voices',
          description:
            'Les vocaux en attente de l’utilisateur, toutes conversations, dans l’ordre d’écoute (avec `listenedPercent` plafonné à 99).',
        },
        {
          method: 'POST',
          path: '/conversations/voice-listens',
          description:
            '`{ conversation, messageId, percent }` : progression ; `percent: 100` marque écouté et vu. Réponse 204, ou 404 si le vocal n’est plus à écouter.',
        },
      ],
      socketEvents: [
        {
          name: 'voice:progress',
          direction: 'server-to-client',
          description:
            'Diffusé à la conversation quand l’écoute depuis l’accueil avance.',
        },
        {
          name: 'voice:listened',
          direction: 'server-to-client',
          description:
            'Diffusé à la conversation quand le vocal a été écouté jusqu’au bout.',
        },
        {
          name: 'social:voice-listened',
          direction: 'server-to-client',
          description:
            'À l’auditeur seul (tous ses écrans) : retire le vocal de la file.',
        },
        {
          name: 'social:message-removed',
          direction: 'server-to-client',
          description:
            'À l’auditeur : le message n’est plus à lire, le compteur de non-lus le décompte.',
        },
      ],
      models: ['Friendship', 'UserBlock', 'User', 'Group', 'GroupMember'],
      routes: ['/'],
      constants: [
        {
          name: 'REFRESH_DELAY_MS',
          value: '600',
          description:
            'Regroupe une rafale d’événements en un seul rechargement de la file.',
        },
        {
          name: 'CHIME_DURATION_MS / CHIME_VOLUME',
          value: '620 / 0.9',
          description: 'Durée et volume du carillon de passage.',
        },
        {
          name: 'BREATH_MS',
          value: '300',
          description: 'Souffle entre l’annonce et la voix.',
        },
        {
          name: 'STORAGE_KEY (speech)',
          value: '"chapchap:listen-queue-announce"',
          description:
            'Préférence « annoncer les noms », retenue par l’appareil (oui par défaut).',
        },
      ],
      security: [
        'L’adresse d’un fichier vaut clé d’accès : elle n’est donnée que pour les conversations où l’utilisateur a toujours sa place (amitié, appartenance au groupe), vérifiée en base à chaque demande.',
        'L’entrée de `POST /conversations/voice-listens` est validée par Zod (identifiants de 1 à 64 caractères, pourcentage entier 0–100) et l’accès à la conversation revérifié.',
        'Seul le vocal d’un autre peut être marqué écouté ; la notification `social:voice-listened` ne transporte que l’identifiant du message.',
      ],
    },
    implementation: {
      overview: [
        'Côté serveur, la logique pure (sélection d’un vocal, ordre d’écoute) vit dans `listen-queue.ts`, testée à part ; le service assemble accès et données, le contrôleur expose les deux routes.',
        'Côté client, `useListenQueue` tient la file et une « session » d’écoute en deux phases, **annonce** puis **lecture**, interruptibles à tout moment par un `AbortController`. Le texte des annonces (`spokenAnnouncement`) varie selon le vocal précédent : même personne, même groupe, changement de conversation, dernier vocal, vocal important.',
      ],
      flow: [
        'À la connexion de l’espace `social`, le client charge `GET /conversations/unheard-voices` ; chaque changement, message ou retrait programme un rechargement (600 ms).',
        '« Écouter » : dans le geste, la synthèse vocale est débloquée (`primeSpeech`) et le carillon joue ; le premier vocal est signalé entamé (1 %) s’il ne l’était pas.',
        'Phase annonce : carillon (dès le deuxième vocal), nom dit à voix haute si activé, souffle, puis lecture à partir de la position de reprise.',
        'Fin du vocal : `POST /conversations/voice-listens` à 100 % ; le serveur marque écouté et vu, diffuse `voice:listened`, notifie `social:voice-listened` et `social:message-removed`.',
        'Saut ou arrêt : la progression atteinte (plafonnée à 99) est envoyée ; file vide : son `done` et mot de fin.',
      ],
      decisions: [
        {
          choice:
            'Passer par des routes HTTP plutôt que par la connexion socket de chaque conversation.',
          reason:
            'L’accueil n’ouvre aucune conversation ; une requête par vocal avec `keepalive` suffit et part même si l’on quitte la page.',
        },
        {
          choice:
            'Ordonner importants d’abord, puis conversation par conversation.',
          reason:
            'On garde le fil de chaque échange au lieu d’entremêler les conversations par date.',
        },
        {
          choice:
            'Annoncer chaque vocal par un carillon et une phrase naturelle.',
          reason:
            'On sait qui parle et où sans regarder l’écran, téléphone en poche ; une liste de noms sonnerait mécanique.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/chat/listen-queue/listen-queue.controller.ts',
          role: 'Routes `GET /conversations/unheard-voices` et `POST /conversations/voice-listens`.',
        },
        {
          repo: 'backend',
          path: 'src/chat/listen-queue/listen-queue.service.ts',
          role: 'Contrôle d’accès par conversation et enregistrement de l’écoute.',
        },
        {
          repo: 'backend',
          path: 'src/chat/listen-queue/listen-queue.ts',
          role: '`toUnheardVoice` et `orderListenQueue` (logique pure).',
        },
        {
          repo: 'backend',
          path: 'src/chat/listen-queue/listen-queue.schemas.ts',
          role: 'Validation Zod de la progression.',
        },
        {
          repo: 'backend',
          path: 'src/chat/conversation-store.ts',
          role: '`unheardVoicesBy` : quels vocaux sont en attente.',
        },
        {
          repo: 'backend',
          path: 'src/chat/chat.gateway.ts',
          role: '`recordListen` : progression, écoute, vu et notifications.',
        },
        {
          repo: 'frontend',
          path: 'src/features/listen-queue/hooks/use-listen-queue.ts',
          role: 'File, annonces, lecture, rapport d’écoute, Media Session.',
        },
        {
          repo: 'frontend',
          path: 'src/features/listen-queue/components/listen-queue.tsx',
          role: 'Carte de l’accueil : invitation puis lecteur.',
        },
        {
          repo: 'frontend',
          path: 'src/features/listen-queue/lib/labels.ts',
          role: 'Annonces parlées et libellés (« De Léa, Rando et 2 autres »).',
        },
        {
          repo: 'frontend',
          path: 'src/lib/speech.ts',
          role: 'Synthèse vocale : choix de la voix, `speak`, préférence d’annonce.',
        },
      ],
    },
    related: [
      'lecture-enchainee',
      'ecoute-ecran-verrouille',
      'podcast-groupe',
      'compteur-non-lus',
      'complement-vocal-10s',
      'message-important',
    ],
  },
  {
    slug: 'podcast-groupe',
    title: 'Mode podcast d’un groupe',
    category: 'voice',
    summary:
      'Écouter d’une traite les vocaux d’un groupe, les siens compris, dans l’ordre et chaque voix annoncée, en rattrapant les manqués ou depuis le vocal de son choix.',
    status: 'stable',
    since: '2026-12-04',
    audience: ['user'],
    tags: [
      'podcast',
      'groupe',
      'épisode',
      'rattraper',
      'commencer ici',
      'annonce',
    ],
    functional: {
      overview: [
        'Dans un groupe, le **mode podcast** transforme la conversation en épisode : tous les vocaux, ceux des autres comme les siens, joués dans l’ordre de la conversation, comme une émission qu’on rattrape pendant un trajet. Un carillon ouvre l’épisode (« Bonsoir ! Voici le groupe Rando, en podcast. 12 vocaux, environ 4 minutes d’écoute. C’est Tom qui ouvre. »), chaque changement de voix est annoncé, et un mot de fin le clôt.',
        'On choisit d’où partir : **Rattraper** (seulement les vocaux reçus pas encore écoutés), **Depuis le début**, ou **Choisir le vocal de départ** directement dans la conversation, où chaque vocal devient « Commencer ici » avec ce qu’il reste à écouter.',
      ],
      rules: [
        'Proposé en groupe uniquement, dès 2 vocaux (hors vue unique), et absent du mode simplifié.',
        '« Rattraper » n’est proposé que s’il diffère de l’épisode complet ; il ne comprend que les vocaux reçus pas encore écoutés (ses propres vocaux n’en font pas partie).',
        '« Depuis le début » et « Commencer ici » jouent tous les vocaux à partir du point choisi, écoutés ou non, les siens compris.',
        'Chaque option affiche le nombre de vocaux et la durée d’écoute à la vitesse choisie (« 12 vocaux · 4 min »).',
        'L’annonce nomme la voix quand elle change (pas à chaque vocal de la même personne), dit le temps passé quand plus de 10 minutes séparent deux vocaux, et signale les vocaux importants.',
        'En rattrapage, un vocal écouté ailleurs entre-temps (file de l’accueil, autre écran) n’est jamais rejoué.',
        'Un vocal reçu entendu jusqu’au bout dans l’épisode est marqué écouté et quitte la file de l’accueil sur tous les écrans.',
        'Les annonces parlées se coupent depuis la feuille du mode podcast (réglage partagé avec la file de l’accueil) ; « Arrêter l’épisode » l’interrompt.',
      ],
      scenarios: [
        {
          title: 'Rattraper une discussion de groupe',
          steps: [
            'L’utilisateur ouvre le groupe et choisit « Mode podcast » dans les actions de la conversation.',
            'Il touche « Rattraper · 5 vocaux · 2 min » : carillon, introduction parlée, puis le premier vocal manqué.',
            'Les vocaux s’enchaînent avec la tonalité de passage et les annonces ; le mini-lecteur affiche « Podcast · 3 sur 5 ».',
            'À la fin, le son de fin puis « C’était tout pour le groupe Rando. Vous êtes à jour, à bientôt ! »',
          ],
        },
        {
          title: 'Repartir d’un vocal précis',
          steps: [
            'Dans la feuille du mode podcast, il touche « Choisir le vocal de départ ».',
            'Un bandeau explique quoi faire ; chaque vocal affiche « Commencer ici » et ce qu’il reste (« 7 vocaux · 3 min »).',
            'Il touche un vocal : l’épisode démarre là (« …en podcast, à partir de 14 h 05 »).',
          ],
        },
      ],
      edgeCases: [
        'Échap ou « Annuler » quitte le choix du vocal de départ.',
        'Lancer un autre vocal à la main ou faire une pause pendant une annonce interrompt le passage.',
        'Appareil sans synthèse vocale : pas d’annonce, seulement les sons.',
        'Le vocal choisi ne fait plus partie de l’épisode : rien ne démarre.',
      ],
    },
    technical: {
      overview: [
        'Le mode podcast est un mode de séquence de `VoicePlaybackProvider` (`{ mode: "podcast", from }`) : il réutilise les lecteurs, la tonalité de passage et les accusés de la conversation, et ajoute l’ouverture (`chime`), les annonces (`podcastIntro`, `podcastAnnouncement`) et le mot de fin (`podcastOutro`) dits par la synthèse vocale du navigateur.',
        'Côté serveur, l’écoute passe par `voice:listened` ; le serveur notifie en plus `social:voice-listened` à l’auditeur seul pour que ses autres écrans retirent le vocal de la file de l’accueil.',
      ],
      endpoints: [],
      socketEvents: [
        {
          name: 'voice:listened',
          direction: 'client-to-server',
          description: 'Un vocal reçu entendu jusqu’au bout pendant l’épisode.',
        },
        {
          name: 'social:voice-listened',
          direction: 'server-to-client',
          description:
            '`{ messageId }` à tous les écrans de l’auditeur : le vocal quitte sa file d’attente.',
        },
      ],
      models: [],
      routes: ['/groupes/[groupId]'],
      constants: [
        {
          name: 'PODCAST_MIN_VOICES',
          value: '2',
          description: 'Nombre minimal de vocaux pour proposer un épisode.',
        },
        {
          name: 'PAUSE_WORTH_SAYING_MS',
          value: '10 * 60_000 (10 min)',
          description:
            'Écart entre deux vocaux au-delà duquel l’annonce dit le temps passé.',
        },
        {
          name: 'DONE_DURATION_MS',
          value: '800',
          description: 'Attente après le son de fin avant le mot de fin.',
        },
        {
          name: 'CHIME_DURATION_MS',
          value: '620',
          description: 'Durée du carillon d’ouverture.',
        },
      ],
      security: [
        'L’épisode ne joue que les vocaux déjà chargés dans la conversation ouverte, vue unique exclue.',
        'La notification inter-écrans ne transporte que l’identifiant du message, rien de son contenu.',
      ],
    },
    implementation: {
      overview: [
        '`episodeAfter` recalcule à chaque passage la suite de l’épisode dans l’ordre de la conversation, filtrée sur les non écoutés en rattrapage : un vocal écouté ailleurs entre-temps disparaît de lui-même. `startPodcast` part dans le geste de l’utilisateur pour débloquer la synthèse vocale pour tout l’épisode.',
        'Le choix du point de départ se fait dans la conversation elle-même (`PodcastStartBanner`, `PodcastStartTarget`) plutôt que dans une liste : elle montre déjà l’ordre, le contexte et chaque vocal.',
      ],
      flow: [
        'La feuille `PodcastSheet` propose les départs avec leur plan (`formatPodcastPlan`) ; « Choisir le vocal de départ » active `isChoosingPodcastStart`.',
        '`startPodcast(from, atAttachmentId?)` met en pause le vocal en cours, fixe la séquence et appelle `handOffTo` avec le carillon et l’introduction.',
        'À chaque fin de vocal, `podcastStep` calcule l’annonce (nouvelle voix, pause, important, dernier), puis tonalité, annonce, souffle et lecture.',
        'Fin de l’épisode : son `done`, puis `podcastOutro` après `DONE_DURATION_MS` si les annonces sont actives.',
      ],
      decisions: [
        {
          choice:
            'Réutiliser la lecture enchaînée de la conversation plutôt qu’un lecteur dédié.',
          reason:
            'Accusés d’écoute, Media Session, mini-lecteur, vitesse et vue plein écran fonctionnent tels quels.',
        },
        {
          choice: 'Inclure ses propres vocaux dans l’épisode complet.',
          reason:
            'Un épisode raconte toute la discussion ; sans ses propres réponses, on en perdrait le fil.',
        },
        {
          choice: 'Ne nommer la voix que lorsqu’elle change.',
          reason:
            'Comme un animateur : répéter le nom à chaque vocal de la même personne serait pesant ; la tonalité suffit.',
        },
      ],
      files: [
        {
          repo: 'frontend',
          path: 'src/features/chat/components/voice-playback.tsx',
          role: '`startPodcast`, `episodeAfter`, `podcastStep`, plans d’épisode.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/lib/podcast.ts',
          role: 'Textes de l’introduction, des annonces et du mot de fin.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/podcast-sheet.tsx',
          role: 'Feuille du mode podcast : départs, annonces, arrêt.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/podcast-start-choice.tsx',
          role: 'Choix du vocal de départ dans la conversation (« Commencer ici »).',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/conversation-actions.tsx',
          role: 'Entrée « Mode podcast » des actions de la conversation.',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/hooks/use-social-events.ts',
          role: 'Écoute de `social:voice-listened`.',
        },
        {
          repo: 'backend',
          path: 'src/social/social.gateway.ts',
          role: '`notifyVoiceListened` : notification à tous les écrans de l’auditeur.',
        },
        {
          repo: 'backend',
          path: 'src/chat/chat.gateway.ts',
          role: '`voice:listened` et `recordListen` appellent `notifyVoiceListened`.',
        },
      ],
    },
    related: [
      'lecture-enchainee',
      'file-ecoute-accueil',
      'ecoute-ecran-verrouille',
      'vitesse-de-lecture',
      'mode-simplifie',
    ],
  },
  {
    slug: 'qui-en-est-ou-sur-l-onde',
    title: 'Voir où chacun en est sur l’onde',
    category: 'voice',
    summary:
      'Sur ses vocaux envoyés dans un groupe de 20 membres au plus, de petits avatars se posent sur la forme d’onde, là où chaque membre s’est arrêté d’écouter.',
    status: 'stable',
    since: '2026-12-08',
    audience: ['user'],
    tags: [
      'vocal',
      'groupe',
      'écoute',
      'progression',
      'avatars',
      'onde',
      'accusé',
    ],
    functional: {
      overview: [
        'Sous l’onde d’un vocal qu’on a envoyé dans un groupe, chaque membre qui l’a lancé apparaît en **petit avatar**, posé à l’endroit où il s’est arrêté. Ceux qui ont **tout écouté** se rassemblent au bout de l’onde, cochés ; ceux qui ont **décroché** restent là où ils se sont arrêtés (« arrêté à 0:30 »). Celui qui écoute **en ce moment** avance en direct, son avatar cerclé.',
        'Toucher une pile d’avatars ouvre un détail **purement informatif** : pour chacun, son avatar, son nom, une mini-barre qui montre jusqu’où il est allé, et une pastille d’état dans la couleur des cartes vocales — point ambre (arrêté), casque violet (en écoute), coche verte (tout écouté).',
      ],
      rules: [
        'Seulement sur ses propres vocaux, une fois envoyés, dans un groupe de **20 membres au plus**, créateur compris (`MAX_GROUP_LISTENER_AVATARS_DISPLAY`). Entre amis, ou dans un groupe plus grand, l’accusé d’écoute (« Écouté à 42 % ») suffit : au-delà de 20, les avatars ne tiennent plus lisiblement sur une bulle.',
        'La taille comptée est celle du groupe au moment où on le regarde : un groupe qui passe à 21 membres cesse d’afficher les avatars, et les retrouve s’il redescend à 20.',
        'La position affichée est la plus avancée atteinte par chacun (`listenProgress`, qui ne recule jamais) ; un vocal écouté jusqu’au bout (`listenedBy`) place le membre au bout, coché.',
        'Les membres qui n’ont jamais lancé le vocal n’apparaissent pas sur l’onde (l’accusé « Non écouté » le dit déjà).',
        'Les avatars ne se chevauchent jamais : ceux qui se toucheraient se rassemblent en une pile (2 avatars visibles, puis « +N »), calculée sur la largeur réelle de la bulle. Au plus une demi-douzaine de piles en pratique.',
        'Une fine épingle relie chaque pile à l’endroit exact de l’onde ; une pile n’est jamais posée à plus de 14 px de son épingle (`MAX_PIN_SHIFT_PX`) : plutôt que de s’éloigner, elle rejoint sa voisine.',
        '« Tout écouté » forme sa propre pile au bout, cochée ; seule exception : un unique décrochage tout près de la fin, sans place à côté, partage la pile de fin d’onde (le détail dit l’état exact de chacun).',
      ],
      scenarios: [
        {
          title: 'Voir qui a décroché',
          steps: [
            'Léa envoie un vocal d’une minute dans le groupe Rando.',
            'Sous l’onde, l’avatar de Tom se pose à 0:30, ceux de Sam et Max au bout, cochés.',
            'Léa touche l’avatar de Tom : « Arrêté à 0:30 », sa mini-barre à moitié remplie, un point ambre ; elle sait qu’il a manqué la seconde moitié.',
          ],
        },
      ],
      edgeCases: [
        'Un membre écoute pendant que l’auteur regarde : son avatar glisse le long de l’onde, en direct.',
        'Un membre qui réécoute un vocal déjà écouté apparaît « en écoute » le temps de la lecture, puis retrouve sa place au bout.',
        'Avatars aux extrémités de l’onde : la pile se range vers l’intérieur pour ne pas déborder de la bulle ; l’épingle reste à l’endroit exact.',
        'La bulle change de largeur (mode simplifié, rotation de l’écran) : les piles sont recalculées et glissent à leur nouvelle place.',
      ],
    },
    technical: {
      overview: [
        'Aucun changement serveur : la progression de chacun (`listenProgress`, `listenedBy`) et l’écoute en direct (`voice:listening`) sont déjà diffusées à toute la conversation. Seul l’affichage est nouveau.',
      ],
      endpoints: [],
      socketEvents: [],
      models: [],
      routes: ['/groupes/[groupId]'],
      constants: [
        {
          name: 'MAX_GROUP_LISTENER_AVATARS_DISPLAY',
          value: '20',
          description:
            'Taille maximale du groupe (créateur compris) pour afficher les avatars sur l’onde (front).',
        },
        {
          name: 'MAX_PIN_SHIFT_PX',
          value: '14',
          description:
            'Écart maximal entre une pile et son épingle ; au-delà, elle rejoint sa voisine.',
        },
        {
          name: 'MAX_STACK_AVATARS',
          value: '2',
          description: 'Avatars visibles par pile, avant « +N ».',
        },
      ],
      security: [
        'Rien de nouveau n’est exposé : ces progressions étaient déjà reçues par les membres de la conversation.',
      ],
    },
    implementation: {
      overview: [
        'Une fonction pure (`lib/listen-marks`) transforme la progression en repères puis en piles ; un composant (`ListenerMarks`) les pose sous l’onde de `VoiceMessage`, comme les repères de réactions au-dessus.',
      ],
      flow: [
        '`ChatRoom` décide si la conversation y a droit (groupe de `members.length` ≤ 20) et le transmet au coordinateur de lecture (`showListenerMarks`).',
        '`VoiceMessage`, pour un vocal envoyé, appelle `toListenMarks` (progression, écoutes complètes, auditeurs en direct).',
        '`ListenerMarks` mesure la largeur de l’onde (`ResizeObserver`) ; `layoutListenStacks` y range les piles en pixels : fusion de celles qui se toucheraient, puis de celles qui ne tiennent pas, puis placement au plus près de l’épingle, sans chevauchement.',
        'Chaque pile est dessinée à la position et à la largeur calculées (avec transition) ; l’épingle pointe l’endroit exact ; un `Popover` détaille la pile, sans action : il informe, rien de plus.',
        'Chaque `voice:progress` reçu met à jour le message : les avatars glissent vers leur nouvelle position.',
      ],
      decisions: [
        {
          choice:
            'Réserver la fonctionnalité aux groupes de 20 membres au plus.',
          reason:
            'Une bulle offre environ 185 px d’onde : 8 avatars côte à côte, 5 à 6 piles. Jusqu’à 19 auditeurs, chaque pile garde des visages qui représentent vraiment ceux qu’elle rassemble ; au-delà, ce ne seraient plus que des « +10 », sans rien dire d’un coup d’œil.',
        },
        {
          choice:
            'Ranger les piles en pixels, sur la largeur réelle, plutôt qu’en pourcentage de la durée.',
          reason:
            'La taille d’une pile se compte en pixels : un écart en pourcentage laissait des piles se chevaucher. Calculée sur la largeur mesurée, la mise en page tient sur toutes les bulles (vérifiée sur 5 000 cas aléatoires : aucun chevauchement, aucune pile à plus de 14 px de son épingle).',
        },
        {
          choice:
            'Un détail purement informatif, sans bouton « Réécouter depuis ».',
          reason:
            'L’auteur connaît son vocal et peut déjà se placer sur l’onde d’un toucher : une action par ligne alourdissait un panneau qui doit se lire d’un coup d’œil.',
        },
        {
          choice: 'Les avatars sous l’onde, les réactions au-dessus.',
          reason:
            'Deux informations distinctes, chacune à sa place, sans gêner le déplacement sur l’onde.',
        },
      ],
      files: [
        {
          repo: 'frontend',
          path: 'src/features/chat/lib/listen-marks.ts',
          role: 'Repères d’écoute de chaque membre, et leur regroupement en piles.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/listener-marks.tsx',
          role: 'Les piles d’avatars sous l’onde, et le détail au toucher.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/voice-message.tsx',
          role: 'Lecteur de vocal : affiche les repères sur ses vocaux envoyés en groupe.',
        },
      ],
    },
    related: ['lecture-enchainee', 'reactions-emojis', 'podcast-groupe'],
  },
  {
    slug: 'et-si-vous-le-disiez',
    title: '« Et si vous le disiez ? »',
    category: 'voice',
    summary:
      'Quand un message écrit dépasse quelques lignes, une suggestion discrète propose de le dire plutôt ; un appui bascule vers l’orbe, le texte reste de côté comme pense-bête.',
    status: 'stable',
    since: '2026-12-08',
    audience: ['user'],
    tags: [
      'vocal',
      'voix d’abord',
      'suggestion',
      'saisie',
      'orbe',
      'pense-bête',
      'message long',
    ],
    functional: {
      overview: [
        'L’application est pensée **la voix d’abord**, sans rien imposer. Quand un message écrit s’allonge, une pastille discrète apparaît juste au-dessus du champ : « 🎙 **Le dire plutôt ?** ». Un appui bascule vers l’orbe ; une croix l’écarte et l’on continue d’écrire.',
        'Le texte déjà écrit n’est jamais perdu : il passe **de côté** et reste lisible au-dessus de l’orbe (« Votre texte, pour vous guider »), comme un pense-bête qu’on relit en parlant. On le reprend au clavier d’un geste, ou on l’efface ; il disparaît de lui-même une fois le vocal envoyé.',
      ],
      rules: [
        'La suggestion apparaît quand le champ affiche au moins **4 lignes** (retours automatiques compris) **et** que le texte compte au moins **120 caractères** : quatre lignes courtes (une liste, une adresse) ne la déclenchent pas.',
        'Elle **suit le texte** : si le message redevient court, elle s’efface ; s’il s’allonge de nouveau, elle revient, autant de fois que nécessaire.',
        'Seul un **refus volontaire** la fait taire : la croix, ou le retour à l’écrit après l’avoir acceptée. Elle ne revient alors plus pour ce message, jusqu’à ce que le champ soit vidé (message envoyé ou texte effacé).',
        'Elle n’apparaît que si la voix peut vraiment prendre le relais : vocaux permis dans la conversation, connexion active, aucun fichier joint en cours.',
        'L’accepter vide le champ, met le texte de côté et affiche l’orbe ; la réponse en préparation et les options armées (important, vue unique, envoi programmé…) sont conservées.',
        'Le pense-bête disparaît dès qu’un vocal est envoyé (ou programmé) ; « Reprendre l’écrit », ou le bouton « Écrire » du dock, remet le texte tel quel dans le champ, curseur à la fin.',
        'Si l’écrit n’est plus permis entre-temps (restriction de modération), le pense-bête reste lisible mais n’offre plus que de l’effacer.',
      ],
      scenarios: [
        {
          title: 'Passer de l’écrit à la voix',
          steps: [
            'Léa commence à écrire un long message à Tom ; à la quatrième ligne, « 🎙 Le dire plutôt ? » apparaît au-dessus du champ.',
            'Elle touche la pastille : le champ laisse place à l’orbe, son texte reste affiché au-dessus.',
            'Elle maintient l’orbe et dit son message en s’aidant du texte ; le vocal part et le pense-bête s’efface.',
          ],
        },
        {
          title: 'Préférer continuer à écrire',
          steps: [
            'Sam écrit un long message ; la suggestion apparaît.',
            'Il touche la croix : la pastille disparaît et ne revient plus pour ce message.',
            'Il envoie son texte ; au message suivant, s’il s’allonge, la suggestion pourra réapparaître.',
          ],
        },
        {
          title: 'Revenir à l’écrit',
          steps: [
            'Après avoir basculé vers l’orbe, Max change d’avis.',
            'Il touche « Reprendre l’écrit » sur le pense-bête (ou « Écrire » dans le dock) : son texte revient dans le champ, intact ; la suggestion ne se remontre pas.',
          ],
        },
      ],
      edgeCases: [
        'Le texte redevient court (quelques caractères effacés) alors que la suggestion est visible : elle s’efface, puis réapparaît dès que le message dépasse de nouveau les seuils.',
        'Un fichier est joint pendant que la suggestion est visible : elle s’efface (la voix ne remplacerait pas la pièce jointe) et revient si le fichier est retiré.',
        'Changer de conversation : comme le texte en cours d’écriture, le pense-bête n’est pas conservé.',
        'Mode simplifié : la suggestion et le pense-bête fonctionnent de la même façon, avec l’orbe plus grand.',
        'Lecteurs d’écran : la suggestion est annoncée poliment (`aria-live`), ses deux boutons ont des libellés explicites.',
      ],
    },
    technical: {
      overview: [
        'Fonctionnalité entièrement côté client : aucune route, aucun événement, aucun modèle nouveau. Le texte mis de côté reste en mémoire dans le compositeur, il n’est jamais envoyé au serveur.',
      ],
      endpoints: [],
      socketEvents: [],
      models: [],
      routes: ['/amis/[userId]', '/groupes/[groupId]'],
      constants: [
        {
          name: 'SAY_IT_MIN_LINES',
          value: '4',
          description:
            'Lignes affichées par le champ à partir desquelles le message est jugé long (front).',
        },
        {
          name: 'SAY_IT_MIN_CHARS',
          value: '120',
          description:
            'Caractères minimum (espaces de bord exclus) pour proposer de le dire (front).',
        },
      ],
      security: [
        'Rien n’est transmis ni stocké : le texte mis de côté vit dans l’état du composant et disparaît avec lui. Il est affiché comme texte brut (pas d’HTML interprété).',
      ],
    },
    implementation: {
      overview: [
        'Une logique pure (`lib/say-it-instead`) mesure les lignes réellement affichées et décide si le message est long ; un hook (`useSayItInstead`) retient le refus pour le message en cours et le texte mis de côté ; deux composants dessinent la pastille et le pense-bête, branchés dans `ChatComposer`.',
      ],
      flow: [
        'À chaque frappe, `ChatComposer` appelle `sayIt.measure(champ)` : `countVisualLines` déduit les lignes de la hauteur de contenu du champ (`field-sizing: content`) et de sa hauteur de ligne.',
        '`useSayItInstead` calcule la visibilité pendant le rendu, sans effet : visible si le message est long (`isLongMessage`), la voix disponible et la suggestion non refusée (`isDeclined`) ; le refus est oublié dès que le champ est vidé.',
        '`SayItInsteadNudge` s’affiche au-dessus du champ en mode texte ; « Le dire plutôt ? » appelle `putAside(texte)`, vide le champ et ferme le clavier : le compositeur repasse sur l’orbe.',
        '`WrittenAsideBar` montre le texte au-dessus de l’orbe ; `openKeyboard` (pense-bête ou bouton « Écrire ») le rend au champ via `takeAside` et place le curseur à la fin.',
        '`send` appelle `dropAside` après l’envoi réussi d’un vocal : le pense-bête a fait son office.',
      ],
      decisions: [
        {
          choice:
            'Mettre le texte de côté plutôt que l’effacer en basculant vers l’orbe.',
          reason:
            'Personne ne doit perdre ce qu’il a écrit pour avoir suivi une suggestion. Affiché au-dessus de l’orbe, le texte devient en plus un support pour parler, et le retour au clavier le rend intact.',
        },
        {
          choice:
            'Une pastille flottante au-dessus de la barre de saisie, hors de la colonne du compositeur.',
          reason:
            'Insérée dans la colonne, elle changeait la hauteur du compositeur à chaque apparition : le champ glissait et chevauchait un instant la consigne du dessous. En flottant, rien ne bouge ; les raccourcis du bas de la conversation (`data-say-it`) montent d’un cran pour lui laisser sa place.',
        },
        {
          choice:
            'Mesurer les lignes affichées, et exiger aussi un nombre de caractères.',
          reason:
            'Compter les sauts de ligne ignorerait un long paragraphe sur mobile ; compter les caractères seuls ignorerait la largeur de l’écran. Le double seuil vise les vrais messages longs, pas les listes.',
        },
        {
          choice:
            'Une visibilité dérivée du texte, et un seul état retenu : le refus volontaire (remis à zéro au champ vide), sans effet ni minuterie.',
          reason:
            'Corriger quelques mots ne doit pas faire perdre la suggestion : elle reste fidèle à la longueur du message, et seule la personne décide de la faire taire. Pas de disparition automatique qui surprendrait au milieu d’une phrase.',
        },
      ],
      files: [
        {
          repo: 'frontend',
          path: 'src/features/chat/lib/say-it-instead.ts',
          role: 'Seuils, mesure des lignes affichées et décision « message long ».',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/hooks/use-say-it-instead.ts',
          role: 'Visibilité de la suggestion, refus retenu pour le message, et texte mis de côté.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/say-it-instead.tsx',
          role: 'La pastille « Le dire plutôt ? » et le pense-bête au-dessus de l’orbe.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/chat-composer.tsx',
          role: 'Branche la suggestion sur le champ, la bascule vers l’orbe et le retour au clavier.',
        },
      ],
    },
    related: ['enregistrement-vocal', 'conversations-texte', 'mode-simplifie'],
  },
];
