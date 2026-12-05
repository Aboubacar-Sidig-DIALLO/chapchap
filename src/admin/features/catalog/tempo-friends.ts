import type { FeatureDoc } from '../feature-catalog.types';

/** Fiche « Amis tempo » (domaine « Amis & invitations »). */
export const tempoFriendsFeatures: FeatureDoc[] = [
  {
    slug: 'amis-tempo',
    title: 'Amis tempo',
    category: 'social',
    summary:
      'Devenir amis le temps d’une soirée, d’un jour ou d’un week-end : le lien se défait seul, sauf si les deux choisissent en secret de le garder.',
    status: 'beta',
    since: '2026-12-04',
    audience: ['user', 'visitor'],
    tags: [
      'ami tempo',
      'amitié temporaire',
      'éphémère',
      'garder le lien',
      'choix secret',
      'QR code',
      'soirée',
    ],
    functional: {
      overview: [
        'En invitant un ami par QR code ou lien, on choisit sa durée : **Toujours**, ou tempo — **Ce soir** (jusqu’au lendemain 6 h), **24 h**, ou **Week-end** (du jeudi au samedi). Celui qui ouvre le lien voit la date de fin et la règle avant d’accepter.',
        'Une heure avant la fin, chacun est invité à **garder le lien**, en secret. Si les deux le gardent, ils restent amis pour de bon ; sinon le lien se défait sans bruit à l’heure dite, avec la conversation et ses messages, et personne ne sait qui l’a laissé partir.',
      ],
      rules: [
        'Une amitié tempo dure de 15 minutes à 30 jours ; la date est fixée au choix de la durée et le lien partagé n’en promet jamais une autre.',
        'Chacun a au plus **20 amis tempo** à la fois ; l’invitation est refusée si l’auteur ou l’invité a atteint la limite.',
        'Garder le lien ne se dit pas à l’autre : seul son propre choix est visible. On peut se raviser jusqu’à la fin.',
        'Quand le second choix « garder » arrive, l’amitié devient durable aussitôt et les deux en sont prévenus.',
        'Une heure avant la fin, ceux qui n’ont pas encore gardé le lien reçoivent une annonce (et une notification push) avec « Garder ». Un lien de 2 heures ou moins n’a pas ce rappel.',
        'À l’heure dite, l’accès à la conversation cesse immédiatement ; le lien et un éventuel blocage sont supprimés dans la demi-minute, la conversation est fermée et ses messages effacés.',
        'Une amitié durable ne devient jamais tempo. Accepter une invitation durable d’un ami tempo rend l’amitié durable.',
        'Depuis la recherche, « Ajouter » demande une amitié pour de bon ; le sablier à côté propose une durée tempo. Accepter une demande, c’est accepter sa durée, affichée sur la demande.',
        'Une demande tempo restée sans réponse à sa date de fin disparaît sans annonce, des deux côtés. Les demandes ne comptent pas dans la limite de 20 : elle est vérifiée à l’envoi et à l’acceptation.',
      ],
      scenarios: [
        {
          title: 'Une rencontre en soirée',
          steps: [
            'Samuel ouvre « Inviter un ami » et choisit **Ce soir** : le titre devient « Inviter un ami tempo ».',
            'Léa scanne le QR code : la page lui montre « Amis jusqu’à demain à 06:00 » et la règle du jeu, puis elle touche « Devenir amis tempo ».',
            'Dans leur conversation, une bannière affiche le compte à rebours et « Garder ».',
            'Vers 5 h, Léa reçoit « Votre lien avec Samuel finit bientôt. Le garder ? » et touche « Garder ».',
            'Samuel l’avait gardé aussi : tous deux voient « Lien gardé : vous restez amis avec … ! », et la bannière disparaît.',
          ],
        },
      ],
      edgeCases: [
        'L’un seulement a gardé le lien : à l’heure dite, il se défait pour les deux, avec la même annonce neutre « s’est terminé, comme prévu ».',
        'Déjà amis tempo et nouvelle invitation tempo : la page indique qu’ils sont déjà amis, la durée en cours ne change pas.',
        'Les deux choix « garder » arrivent au même instant : un seul rend l’amitié durable, sans doublon.',
        'Serveur arrêté au moment de la fin : l’accès est déjà refusé par date ; le balayage fait le ménage au redémarrage.',
      ],
    },
    technical: {
      overview: [
        'Le modèle `Friendship` porte `expiresAt` (fin du lien tempo), `userAKeepsAt` / `userBKeepsAt` (le choix secret de chaque côté, dans l’ordre fixe de la paire) et `endingNoticeAt` (rappel déjà envoyé). Une amitié durable a ces quatre champs à `null`.',
        'L’invitation (`InviteStore`, en mémoire) porte `friendshipExpiresAt`, appliquée par `FriendsService.befriend` à l’acceptation. `FriendshipExpiryService` balaye toutes les 30 secondes : rappels de la dernière heure, puis dissolution des liens échus.',
      ],
      endpoints: [
        {
          method: 'POST',
          path: '/invites',
          description:
            '`friendshipExpiresAt` (ISO 8601, facultatif) : invitation à être amis tempo jusqu’à cette date.',
        },
        {
          method: 'POST',
          path: '/friends/:userId',
          description:
            '`expiresAt` (ISO 8601, facultatif) : demande d’amis tempo ; accepter une demande reçue en reprend la durée.',
        },
        {
          method: 'PUT',
          path: '/friends/:userId/keep',
          description:
            'Garde le lien tempo ; si l’autre l’a gardé aussi, l’amitié devient durable.',
        },
        {
          method: 'DELETE',
          path: '/friends/:userId/keep',
          description: 'Se ravise : ne garde plus le lien.',
        },
      ],
      socketEvents: [
        {
          name: 'social:changed',
          direction: 'server-to-client',
          description:
            'Annonces `friend-ending`, `friend-kept` et `friend-ended` ; sans annonce après son propre choix.',
        },
        {
          name: 'conversation:updated',
          direction: 'server-to-client',
          description:
            'La conversation privée à jour (`expiresAt`, `isKept`) après un choix ou quand le lien devient durable.',
        },
      ],
      models: ['Friendship'],
      routes: ['/', '/invitation/[token]', '/amis/[userId]'],
      constants: [
        {
          name: 'MAX_TEMPORARY_FRIENDS',
          value: '20',
          description: 'Amis tempo simultanés au plus, par personne.',
        },
        {
          name: 'FRIENDSHIP_ENDING_NOTICE_MS',
          value: '1 heure',
          description: 'Délai avant la fin auquel le rappel « Garder ? » part.',
        },
        {
          name: 'FRIENDSHIP_EXPIRY_SWEEP_MS',
          value: '30 secondes',
          description: 'Période du balayage des rappels et des liens échus.',
        },
      ],
      security: [
        'La durée est validée par Zod (`expiresAtSchema`) puis bornée côté serveur (15 minutes à 30 jours) ; seule une invitation d’ami peut en porter une.',
        'L’accès à la conversation privée vérifie `expiresAt` à chaque action (`ConversationAccessService`) : il ne dépend pas du balayage.',
        'Le choix de l’autre n’est jamais renvoyé : `Friend.isKept` et `ConversationInfo.isKept` ne disent que le sien.',
        'Garder puis rendre durable passe par des mises à jour conditionnelles : aucune course ne peut perdre ou dupliquer la décision.',
      ],
    },
    implementation: {
      overview: [
        'L’amitié tempo réutilise le lien d’amitié existant plutôt qu’un nouveau modèle : toutes les règles d’amitié (présence, appels, blocage, épingles) s’appliquent telles quelles, filtrées par `notExpired`.',
      ],
      flow: [
        'Le front choisit la durée dans `FriendshipLifetimeChips` ; `useInviteLink` demande un lien pour cette date (une autre durée remplace l’invitation en cours).',
        'À l’acceptation, `befriend` vérifie la limite (`TemporaryFriendsService.assertRoom`) et crée le lien avec `expiresAt`.',
        '`PUT /friends/:userId/keep` pose le choix, puis tente de rendre le lien durable si les deux côtés sont posés.',
        'Le balayage réclame les rappels (`endingNoticeAt`), puis supprime chaque lien échu dans une transaction avec ses blocages et ferme la conversation (`revokeAccess`).',
      ],
      decisions: [
        {
          choice:
            'Choix secret et mutuel, plutôt qu’une prolongation demandée à l’autre.',
          reason:
            'Personne n’a à dire non : le lien se défait sans rejet visible, ce qui rend la proposition légère à faire.',
        },
        {
          choice: 'Durées reprises des groupes éphémères.',
          reason:
            'Mêmes repères (ce soir, 24 h, week-end), mêmes icônes et même compte à rebours : rien de nouveau à apprendre.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/social/temporary-friends.service.ts',
          role: 'Limite, choix « garder », rappels et dissolution des liens tempo.',
        },
        {
          repo: 'backend',
          path: 'src/social/friendship-expiry.service.ts',
          role: 'Balayage périodique : annonces de fin et fermeture des conversations.',
        },
        {
          repo: 'backend',
          path: 'src/social/friendship-lifetime.ts',
          role: 'Règles pures : bornes de durée, filtre `notExpired`, champs du choix.',
        },
        {
          repo: 'frontend',
          path: 'src/features/invites/components/friendship-lifetime-chips.tsx',
          role: 'Choix de la durée dans « Inviter un ami ».',
        },
        {
          repo: 'frontend',
          path: 'src/features/social/components/add-friend-button.tsx',
          role: '« Ajouter » depuis la recherche, avec le choix d’une durée tempo.',
        },
        {
          repo: 'frontend',
          path: 'src/features/chat/components/friendship-lifetime-banner.tsx',
          role: 'Compte à rebours et « Garder » dans la conversation.',
        },
      ],
    },
    related: ['amis', 'invitation-ami-qr-lien', 'groupe-ephemere'],
  },
];
