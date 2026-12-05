import { accountFeatures } from './catalog/account';
import { adminFeatures } from './catalog/admin';
import { callsFeatures } from './catalog/calls';
import { catalogFeatures } from './catalog/catalog';
import { groupsFeatures } from './catalog/groups';
import { liveFeatures } from './catalog/live';
import { messagingFeatures } from './catalog/messaging';
import { tempoFriendsFeatures } from './catalog/tempo-friends';
import { socialFeatures } from './catalog/social';
import { voiceFeatures } from './catalog/voice';
import {
  FEATURE_CATEGORIES,
  type FeatureCatalog,
  type FeatureDoc,
  type FeatureSummary,
} from './feature-catalog.types';

/**
 * Toutes les fiches de l'annuaire, un fichier par domaine dans `catalog/`.
 *
 * Une fonctionnalité ajoutée ou modifiée met sa fiche à jour dans le même
 * commit : l'annuaire décrit le code tel qu'il est. `feature-catalog.spec.ts`
 * vérifie sa cohérence (slugs, liens entre fiches, fichiers cités).
 */
export const FEATURES: readonly FeatureDoc[] = [
  ...accountFeatures,
  ...socialFeatures,
  ...tempoFriendsFeatures,
  ...messagingFeatures,
  ...voiceFeatures,
  ...groupsFeatures,
  ...callsFeatures,
  ...liveFeatures,
  ...adminFeatures,
  ...catalogFeatures,
];

const BY_SLUG = new Map(FEATURES.map((feature) => [feature.slug, feature]));

function toSummary(feature: FeatureDoc): FeatureSummary {
  const { slug, title, category, summary, status, since, audience, tags } =
    feature;
  return { slug, title, category, summary, status, since, audience, tags };
}

/** Calculée une fois : le catalogue ne change qu'avec le code. */
const CATALOG: FeatureCatalog = {
  categories: FEATURE_CATEGORIES.map(({ id, label, description }) => ({
    id,
    label,
    description,
  })),
  features: FEATURES.map(toSummary),
};

export function getFeatureCatalog(): FeatureCatalog {
  return CATALOG;
}

export function findFeature(slug: string): FeatureDoc | undefined {
  return BY_SLUG.get(slug);
}
