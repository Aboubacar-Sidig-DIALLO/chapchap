/** Navigateurs reconnus, du plus précis au plus général (Edge se dit aussi « Chrome »). */
const BROWSERS: [RegExp, string][] = [
  [/Edg\//, 'Edge'],
  [/OPR\/|Opera/, 'Opera'],
  [/Firefox\//, 'Firefox'],
  [/Chrome\//, 'Chrome'],
  [/Safari\//, 'Safari'],
];

const SYSTEMS: [RegExp, string][] = [
  [/Windows/, 'Windows'],
  [/iPhone|iPad|iPod/, 'iOS'],
  [/Mac OS X|Macintosh/, 'macOS'],
  [/Android/, 'Android'],
  [/CrOS/, 'ChromeOS'],
  [/Linux/, 'Linux'],
];

function match(userAgent: string, candidates: [RegExp, string][]) {
  return candidates.find(([pattern]) => pattern.test(userAgent))?.[1];
}

/**
 * L'appareil qui demande à se connecter, tel que le téléphone le présente
 * (« Chrome · Windows ») : de quoi le reconnaître, rien de plus (ni adresse
 * IP, ni version précise).
 */
export function deviceLabel(userAgent: string | null | undefined): string {
  const agent = userAgent ?? '';
  const parts = [match(agent, BROWSERS), match(agent, SYSTEMS)].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : 'Navigateur inconnu';
}
