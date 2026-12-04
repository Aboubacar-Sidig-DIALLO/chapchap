import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { FEATURES, findFeature, getFeatureCatalog } from './feature-catalog';
import { FEATURE_CATEGORIES } from './feature-catalog.types';

/** Racine de ce dépôt (backend), et celle du front s'il est cloné à côté. */
const BACKEND_ROOT = resolve(__dirname, '../../..');
const FRONTEND_ROOT = resolve(BACKEND_ROOT, '../chat-nextjs');
const HAS_FRONTEND = existsSync(resolve(FRONTEND_ROOT, 'package.json'));

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Toutes les chaînes d'une fiche, pour des contrôles de forme. */
function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (value && typeof value === 'object')
    return Object.values(value).flatMap(strings);
  return [];
}

describe('annuaire des fonctionnalités', () => {
  it('a des slugs uniques, en kebab-case', () => {
    const slugs = FEATURES.map((feature) => feature.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) expect(slug).toMatch(SLUG);
  });

  it('range chaque fiche dans un domaine connu, et chaque domaine a des fiches', () => {
    const categories = new Set<string>(FEATURE_CATEGORIES.map((c) => c.id));
    for (const feature of FEATURES)
      expect(categories).toContain(feature.category);
    for (const category of categories)
      expect(FEATURES.some((f) => f.category === category)).toBe(true);
  });

  it.each(FEATURES.map((f) => [f.slug, f] as const))(
    '« %s » est complète et bien formée',
    (_slug, feature) => {
      expect(feature.title.trim()).not.toBe('');
      expect(feature.summary.trim()).not.toBe('');
      expect(feature.since).toMatch(DATE);
      expect(Number.isNaN(Date.parse(feature.since))).toBe(false);
      expect(feature.audience.length).toBeGreaterThan(0);
      expect(feature.functional.overview.length).toBeGreaterThan(0);
      expect(feature.functional.rules.length).toBeGreaterThan(0);
      expect(feature.technical.overview.length).toBeGreaterThan(0);
      expect(feature.implementation.overview.length).toBeGreaterThan(0);
      expect(feature.implementation.files.length).toBeGreaterThan(0);
      // Un paragraphe par chaîne : le front n'interprète pas les retours à la ligne.
      for (const text of strings(feature)) {
        expect(text).not.toMatch(/\n/);
        expect(text.trim()).not.toBe('');
      }
    },
  );

  it('ne renvoie qu’à des fiches existantes', () => {
    for (const feature of FEATURES) {
      for (const related of feature.related) {
        expect(related).not.toBe(feature.slug);
        expect(findFeature(related)).toBeDefined();
      }
    }
  });

  it('ne cite que des fichiers du backend qui existent', () => {
    const missing = FEATURES.flatMap((feature) =>
      feature.implementation.files
        .filter((file) => file.repo === 'backend')
        .filter((file) => !existsSync(resolve(BACKEND_ROOT, file.path)))
        .map((file) => `${feature.slug} → ${file.path}`),
    );
    expect(missing).toEqual([]);
  });

  (HAS_FRONTEND ? it : it.skip)(
    'ne cite que des fichiers du front qui existent',
    () => {
      const missing = FEATURES.flatMap((feature) =>
        feature.implementation.files
          .filter((file) => file.repo === 'frontend')
          .filter((file) => !existsSync(resolve(FRONTEND_ROOT, file.path)))
          .map((file) => `${feature.slug} → ${file.path}`),
      );
      expect(missing).toEqual([]);
    },
  );

  it('résume chaque fiche dans la liste, sans son détail', () => {
    const catalog = getFeatureCatalog();
    expect(catalog.features).toHaveLength(FEATURES.length);
    expect(catalog.categories).toHaveLength(FEATURE_CATEGORIES.length);
    for (const summary of catalog.features) {
      expect(summary).not.toHaveProperty('functional');
      expect(summary).not.toHaveProperty('implementation');
    }
  });
});
