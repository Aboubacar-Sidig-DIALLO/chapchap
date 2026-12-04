/**
 * Annuaire des fonctionnalités : le contrat d'une fiche.
 *
 * Contrat de l'API d'administration — à garder synchronisé avec le front
 * (`chat-nextjs/src/features/admin/features-catalog/types.ts`).
 *
 * Règles d'écriture des textes (rendus tels quels par le front) :
 * - en français, phrases complètes ;
 * - `code` entre accents graves pour un nom de fichier, de route, d'événement,
 *   de modèle ou de constante ; **gras** pour un mot-clé ;
 * - un paragraphe par chaîne : pas de retour à la ligne dans une chaîne.
 */

/** Les domaines de l'application, dans l'ordre d'affichage. */
export const FEATURE_CATEGORIES = [
  {
    id: 'account',
    label: 'Compte & connexion',
    description:
      'Inscription, connexion, appareils de confiance, sécurité du compte.',
  },
  {
    id: 'social',
    label: 'Amis & invitations',
    description: 'Amitiés, invitations éphémères, blocage, épinglage.',
  },
  {
    id: 'messaging',
    label: 'Messagerie',
    description:
      'Messages texte et pièces jointes, cycle de vie, réactions, réponses.',
  },
  {
    id: 'voice',
    label: 'Messages vocaux',
    description: 'Enregistrement, réécoute, lecture enchaînée, podcast.',
  },
  {
    id: 'groups',
    label: 'Groupes',
    description:
      'Organisation, rôles, modération, visibilité, événements et animations.',
  },
  {
    id: 'calls',
    label: 'Appels',
    description:
      'Appels à deux et de groupe, invités externes, prise de parole, appel éclair.',
  },
  {
    id: 'live',
    label: 'Temps réel & diffusion',
    description: 'Talkie-walkie, écoute ensemble, annonces, planification.',
  },
  {
    id: 'notifications',
    label: 'Notifications',
    description: 'Push web, non-lus, ne pas déranger.',
  },
  {
    id: 'personalization',
    label: 'Profil & personnalisation',
    description: 'Profil, photo, thème, mode simplifié.',
  },
  {
    id: 'admin',
    label: 'Administration & plateforme',
    description: 'Espace admin, pages d’erreur, socle technique.',
  },
] as const;

export type FeatureCategoryId = (typeof FEATURE_CATEGORIES)[number]['id'];

/** Qui peut utiliser la fonctionnalité. */
export type FeatureAudience =
  | 'visitor' // pas encore connecté
  | 'user' // tout utilisateur connecté
  | 'group-owner'
  | 'group-admin'
  | 'call-host'
  | 'guest' // invité externe d'un appel, sans compte
  | 'admin'; // administrateur de l'application

/** Maturité de la fonctionnalité. */
export type FeatureStatus = 'stable' | 'beta';

export interface FeatureScenario {
  title: string;
  /** Étapes, dans l'ordre, du point de vue de l'utilisateur. */
  steps: string[];
}

export interface FeatureEndpoint {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Chemin tel qu'exposé par l'API (`/groups/:groupId/members`). */
  path: string;
  description: string;
}

export interface FeatureSocketEvent {
  /** Nom de l'événement Socket.IO. */
  name: string;
  direction: 'client-to-server' | 'server-to-client';
  description: string;
}

export interface FeatureConstant {
  /** Nom de la constante ou de la variable d'environnement. */
  name: string;
  value: string;
  description: string;
}

export interface FeatureFile {
  repo: 'backend' | 'frontend';
  /** Chemin relatif à la racine du dépôt (`src/chat/chat.service.ts`). */
  path: string;
  /** Son rôle dans la fonctionnalité, en une phrase. */
  role: string;
}

export interface FeatureDecision {
  /** Le choix fait. */
  choice: string;
  /** Pourquoi, et ce qu'on a écarté. */
  reason: string;
}

/** Une fonctionnalité, telle que documentée dans l'annuaire. */
export interface FeatureDoc {
  /** Identifiant stable, en kebab-case (`message-vue-unique`). */
  slug: string;
  title: string;
  category: FeatureCategoryId;
  /** Une phrase : ce que la fonctionnalité apporte à l'utilisateur. */
  summary: string;
  status: FeatureStatus;
  /** Date de première mise en place (AAAA-MM-JJ). */
  since: string;
  audience: FeatureAudience[];
  /** Mots-clés pour la recherche. */
  tags: string[];

  /** Spécification fonctionnelle : comment la fonctionnalité doit se comporter. */
  functional: {
    /** Paragraphes de présentation. */
    overview: string[];
    /** Règles métier, chacune vérifiable. */
    rules: string[];
    /** Parcours utilisateur. */
    scenarios: FeatureScenario[];
    /** Cas limites et comportements attendus. */
    edgeCases: string[];
  };

  /** Spécification technique : contrats et composants impliqués. */
  technical: {
    /** Paragraphes : architecture d'ensemble. */
    overview: string[];
    endpoints: FeatureEndpoint[];
    socketEvents: FeatureSocketEvent[];
    /** Modèles Prisma lus ou écrits. */
    models: string[];
    /** Routes (pages) du front concernées (`/groupes/[groupId]`). */
    routes: string[];
    constants: FeatureConstant[];
    /** Garanties de sécurité et contrôles d'accès. */
    security: string[];
  };

  /** Explication de l'implémentation réalisée. */
  implementation: {
    /** Paragraphes : comment c'est construit. */
    overview: string[];
    /** Déroulé technique, étape par étape. */
    flow: string[];
    decisions: FeatureDecision[];
    files: FeatureFile[];
  };

  /** Slugs des fonctionnalités liées. */
  related: string[];
}

/** Une fiche dans la liste : de quoi la trouver et la reconnaître. */
export type FeatureSummary = Pick<
  FeatureDoc,
  | 'slug'
  | 'title'
  | 'category'
  | 'summary'
  | 'status'
  | 'since'
  | 'audience'
  | 'tags'
>;

/** Réponse de `GET /admin/features`. */
export interface FeatureCatalog {
  categories: {
    id: FeatureCategoryId;
    label: string;
    description: string;
  }[];
  features: FeatureSummary[];
}
