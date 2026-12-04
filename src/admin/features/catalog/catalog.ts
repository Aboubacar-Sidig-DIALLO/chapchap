import type { FeatureDoc } from '../feature-catalog.types';

/** L'annuaire se documente lui-même : c'est aussi le mode d'emploi pour l'enrichir. */
export const catalogFeatures: FeatureDoc[] = [
  {
    slug: 'annuaire-fonctionnalites',
    title: 'Annuaire des fonctionnalités',
    category: 'admin',
    summary:
      'Recense toutes les fonctionnalités de l’application avec, pour chacune, sa spécification fonctionnelle, sa spécification technique et l’explication de son implémentation.',
    status: 'stable',
    since: '2026-12-04',
    audience: ['admin'],
    tags: [
      'documentation',
      'spécification',
      'catalogue',
      'onboarding',
      'référence',
    ],
    functional: {
      overview: [
        'L’annuaire est la référence de ce que fait l’application et de la manière dont elle le fait. Un administrateur y retrouve chaque fonctionnalité, rangée dans son domaine (compte, messagerie, vocaux, groupes, appels…), et en lit la fiche complète.',
        'Chaque fiche a trois volets : la **spécification fonctionnelle** (le comportement attendu, en règles vérifiables, parcours et cas limites), la **spécification technique** (API HTTP, événements temps réel, modèles de données, paramètres, sécurité) et l’**implémentation** (déroulé, choix faits et leurs raisons, fichiers clés des deux dépôts).',
      ],
      rules: [
        'L’annuaire et ses fiches ne sont accessibles qu’aux comptes de rôle **admin** ; un autre compte voit un écran « Accès réservé » et le serveur refuse ses requêtes.',
        'La recherche est instantanée et porte sur le titre, le résumé, les mots-clés, l’identifiant et le domaine ; elle ignore la casse et les accents, et chaque mot tapé doit se retrouver dans la fiche.',
        'Le filtre par domaine est à choix unique ; chaque domaine affiche le nombre de fiches qui correspondent à la recherche en cours.',
        'La recherche et le domaine choisis sont gardés dans l’adresse (`?q=` et `?domaine=`) : on les retrouve en revenant d’une fiche, et un lien filtré se partage.',
        'Une fiche s’ouvre sur le volet fonctionnel ; les volets vides (par exemple sans événement temps réel) ne s’affichent pas.',
        'Une fiche renvoie aux fonctionnalités liées et permet de passer à la fiche précédente ou suivante, dans l’ordre de l’annuaire.',
        'Une fiche inconnue affiche « Fiche introuvable » avec un retour à l’annuaire.',
        'Toute fonctionnalité ajoutée ou modifiée met sa fiche à jour dans le même commit : l’annuaire décrit le code tel qu’il est.',
      ],
      scenarios: [
        {
          title: 'Comprendre une fonctionnalité avant d’intervenir',
          steps: [
            'Depuis l’administration, l’administrateur ouvre la rubrique **Fonctionnalités**.',
            'Il tape « vue unique » (ou appuie sur `/` pour placer le curseur dans la recherche).',
            'Il ouvre la fiche, lit les règles métier, puis le volet Implémentation pour repérer les fichiers à modifier.',
            'Il copie le chemin d’un fichier d’un clic et l’ouvre dans son éditeur.',
          ],
        },
        {
          title: 'Faire le tour d’un domaine',
          steps: [
            'L’administrateur choisit le domaine **Appels** dans les filtres.',
            'Il ouvre la première fiche, puis passe de fiche en fiche avec « Suivante ».',
            'Il revient à l’annuaire : le filtre Appels est toujours actif.',
          ],
        },
      ],
      edgeCases: [
        'Serveur injoignable : un message d’erreur et un bouton « Réessayer » remplacent la liste ou la fiche.',
        'Recherche sans résultat : un état vide propose « Tout afficher », qui efface recherche et domaine.',
        'Adresse avec un domaine inconnu (`?domaine=xyz`) : le filtre est ignoré et tous les domaines s’affichent.',
        'Fiche liée qui n’existe plus : elle est simplement omise (le test du catalogue l’empêche en amont).',
      ],
    },
    technical: {
      overview: [
        "Le contenu vit dans le **backend**, en TypeScript typé : un fichier par domaine dans `src/admin/features/catalog/`, agrégés par `src/admin/features/feature-catalog.ts`. Il est servi par deux routes du contrôleur d’administration, protégées comme les autres par `@Roles(['admin'])`.",
        'La liste ne renvoie que le résumé de chaque fiche (`FeatureSummary`) ; le détail complet (`FeatureDoc`) se charge à l’ouverture d’une fiche. Le front met les deux en cache pour la durée de la visite.',
        'Le contrat (`feature-catalog.types.ts`) est dupliqué côté front dans `src/features/admin/features-catalog/types.ts`, comme le reste de l’API d’administration.',
      ],
      endpoints: [
        {
          method: 'GET',
          path: '/admin/features',
          description:
            'Les domaines (dans l’ordre d’affichage) et le résumé de chaque fiche.',
        },
        {
          method: 'GET',
          path: '/admin/features/:slug',
          description:
            'Une fiche complète ; `400` si le slug est mal formé, `404` si la fiche n’existe pas.',
        },
      ],
      socketEvents: [],
      models: [],
      routes: ['/admin/fonctionnalites', '/admin/fonctionnalites/[slug]'],
      constants: [
        {
          name: 'FEATURE_CATEGORIES',
          value: '10 domaines',
          description:
            'Les domaines de l’annuaire, leur libellé, leur description et leur ordre d’affichage.',
        },
      ],
      security: [
        "Les deux routes héritent de `@Roles(['admin'])` posé sur `AdminController` : sans session administrateur, le serveur répond `401` ou `403`.",
        'Le contenu n’est pas embarqué dans le code du front : les détails internes (sécurité, flux d’authentification) ne sont pas téléchargeables par un visiteur.',
        'Le slug est validé par `featureSlugSchema` (kebab-case, 100 caractères au plus) avant toute recherche.',
        'Le front n’interprète que `code` et **gras** dans les textes, sans HTML : une fiche ne peut rien injecter dans la page.',
      ],
    },
    implementation: {
      overview: [
        'Le catalogue est une donnée **versionnée avec le code** plutôt qu’une table en base : il décrit le code, il doit donc évoluer dans les mêmes commits, être relu dans les mêmes revues et ne jamais diverger d’un environnement à l’autre.',
        'Un test (`feature-catalog.spec.ts`) garde l’annuaire cohérent : slugs uniques, domaines connus et tous peuplés, champs essentiels remplis, liens entre fiches valides, et existence de chaque fichier cité (côté front aussi quand le dépôt `chat-nextjs` est cloné à côté).',
      ],
      flow: [
        'Au chargement du module, `feature-catalog.ts` concatène les fiches des fichiers de `catalog/`, indexe les slugs et calcule une fois pour toutes la liste des résumés.',
        'L’annuaire appelle `GET /admin/features` via `loadFeatureCatalog()`, dont la promesse est gardée en mémoire : le retour depuis une fiche est instantané.',
        'La recherche et le filtre sont calculés côté client sur les résumés (normalisation sans accents), et reflétés dans l’adresse par `history.replaceState`, sans navigation.',
        'L’ouverture d’une fiche appelle `GET /admin/features/:slug` via `loadFeature()` ; les titres des fiches liées et voisines viennent du catalogue déjà chargé.',
        'Les trois volets sont des onglets (`Tabs` d’Animate UI) ; chaque section n’est rendue que si elle a du contenu.',
      ],
      decisions: [
        {
          choice:
            'Fiches en TypeScript dans le backend, plutôt qu’en base de données ou en Markdown.',
          reason:
            'Le typage impose la même structure à toutes les fiches, le test vérifie leurs références, et la revue de code couvre la documentation avec le code. Une base aurait permis l’édition en ligne, mais au prix d’une documentation qui dérive du code.',
        },
        {
          choice:
            'Servi par l’API d’administration plutôt qu’embarqué dans le front.',
          reason:
            'Un fichier du bundle Next.js est téléchargeable par n’importe qui ; les fiches décrivent la sécurité interne et doivent rester derrière le contrôle de rôle du serveur.',
        },
        {
          choice: 'Liste de résumés, puis fiche à la demande.',
          reason:
            'La liste reste légère et la recherche instantanée ; le détail, bien plus volumineux, n’est chargé que pour les fiches ouvertes.',
        },
        {
          choice: 'Recherche côté client.',
          reason:
            'Quelques dizaines de résumés tiennent en mémoire : chaque frappe filtre sans aller-retour réseau.',
        },
      ],
      files: [
        {
          repo: 'backend',
          path: 'src/admin/features/feature-catalog.types.ts',
          role: 'Contrat d’une fiche, domaines et règles d’écriture des textes.',
        },
        {
          repo: 'backend',
          path: 'src/admin/features/feature-catalog.ts',
          role: 'Agrège les fiches, calcule les résumés et retrouve une fiche par son slug.',
        },
        {
          repo: 'backend',
          path: 'src/admin/features/catalog/catalog.ts',
          role: 'Cette fiche ; les autres domaines ont chacun leur fichier dans ce dossier.',
        },
        {
          repo: 'backend',
          path: 'src/admin/features/feature-catalog.spec.ts',
          role: 'Garde l’annuaire cohérent avec le code (slugs, liens, fichiers cités).',
        },
        {
          repo: 'backend',
          path: 'src/admin/admin.controller.ts',
          role: 'Routes `GET /admin/features` et `GET /admin/features/:slug`, réservées aux administrateurs.',
        },
        {
          repo: 'frontend',
          path: 'src/features/admin/features-catalog/components/features-screen.tsx',
          role: 'L’annuaire : chiffres, recherche, filtre par domaine, cartes par domaine.',
        },
        {
          repo: 'frontend',
          path: 'src/features/admin/features-catalog/components/feature-detail-screen.tsx',
          role: 'La fiche : en-tête, onglets fonctionnel / technique / implémentation, fiches liées et voisines.',
        },
        {
          repo: 'frontend',
          path: 'src/features/admin/features-catalog/lib/api.ts',
          role: 'Chargement du catalogue et des fiches, gardés en mémoire pour la visite.',
        },
        {
          repo: 'frontend',
          path: 'src/features/admin/components/admin-header.tsx',
          role: 'En-tête commun de l’administration, avec ses rubriques Comptes et Fonctionnalités.',
        },
      ],
    },
    related: ['administration-comptes'],
  },
];
