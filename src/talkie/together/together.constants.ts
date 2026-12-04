/**
 * Écouter ensemble : un vocal du groupe lancé au même instant chez tous ceux
 * qui ont la conversation ouverte. À garder synchronisé avec le client
 * (`features/together/lib/config.ts`).
 */

/**
 * Délai entre le lancement et le premier son : chacun charge le fichier
 * pendant le décompte (3, 2, 1), et tout le monde démarre ensemble.
 */
export const LEAD_MS = 3000;

/** Marge après la fin du vocal avant de clore l'écoute (appareils un peu en retard). */
export const END_GRACE_MS = 3000;

/**
 * Une pause laissée trop longtemps clôt l'écoute : personne ne reste figé
 * devant un orbe immobile (le vocal, libéré, s'écoute ensuite normalement).
 */
export const MAX_PAUSE_MS = 10 * 60_000;

/** Pause / reprise : au plus une bascule par `TOGGLE_COOLDOWN_MS` (double appui, rafale). */
export const TOGGLE_COOLDOWN_MS = 300;

/**
 * Déplacements dans le vocal : au plus `MAX_SEEKS_PER_WINDOW` toutes les
 * `SEEK_WINDOW_MS` (le client n'en envoie qu'un par geste, au relâcher).
 */
export const SEEK_WINDOW_MS = 2000;
export const MAX_SEEKS_PER_WINDOW = 6;

/** Réactions d'une personne : au plus `MAX_REACTIONS_PER_WINDOW` toutes les `REACTION_WINDOW_MS`. */
export const REACTION_WINDOW_MS = 2000;
export const MAX_REACTIONS_PER_WINDOW = 8;

/**
 * Une réaction en direct devient aussi une réaction à un moment du vocal
 * (« 🎉 à 0:42 »), mais au plus une toutes les `MOMENT_SPACING_MS` par
 * personne : une rafale de cœurs laisse une trace, pas une forêt de repères.
 */
export const MOMENT_SPACING_MS = 3000;

/** Précision des moments enregistrés (ms). */
export const MOMENT_STEP_MS = 100;
