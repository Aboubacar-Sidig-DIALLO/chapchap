/** Le genre d'appareil, pour choisir son icône. */
export type DeviceKind = 'phone' | 'tablet' | 'computer';

export interface DeviceDescription {
  kind: DeviceKind;
  /** « iPhone », « Chrome · Windows » : de quoi le reconnaître, rien de plus. */
  label: string;
}

/** Navigateurs reconnus, du plus précis au plus général (Edge se dit aussi « Chrome »). */
const BROWSERS: [RegExp, string][] = [
  [/Edg\//, 'Edge'],
  [/OPR\/|Opera/, 'Opera'],
  [/Firefox\/|FxiOS/, 'Firefox'],
  [/Chrome\/|CriOS/, 'Chrome'],
  [/Safari\//, 'Safari'],
];

/** Téléphones et tablettes : leur nom parle davantage que celui du navigateur. */
const MOBILES: [RegExp, string, DeviceKind][] = [
  [/iPhone|iPod/, 'iPhone', 'phone'],
  [/iPad/, 'iPad', 'tablet'],
  [/Android.*Mobile/, 'Android', 'phone'],
  [/Android/, 'Tablette Android', 'tablet'],
];

const SYSTEMS: [RegExp, string][] = [
  [/Windows/, 'Windows'],
  [/Mac OS X|Macintosh/, 'macOS'],
  [/CrOS/, 'ChromeOS'],
  [/Linux/, 'Linux'],
];

function match<T extends unknown[]>(
  userAgent: string,
  candidates: [RegExp, ...T][],
) {
  return candidates.find(([pattern]) => pattern.test(userAgent));
}

/**
 * L'appareil d'une session ou d'une demande de connexion, tel qu'on le
 * présente à son propriétaire : « iPhone », « Chrome · Windows ». Ni adresse
 * IP, ni version précise.
 */
export function describeDevice(
  userAgent: string | null | undefined,
): DeviceDescription {
  const agent = userAgent ?? '';
  const mobile = match(agent, MOBILES);
  if (mobile) return { kind: mobile[2], label: mobile[1] };

  const parts = [match(agent, BROWSERS)?.[1], match(agent, SYSTEMS)?.[1]];
  const label = parts.filter(Boolean).join(' · ');
  return { kind: 'computer', label: label || 'Navigateur inconnu' };
}

/** Son seul nom (« Chrome · Windows »). */
export function deviceLabel(userAgent: string | null | undefined): string {
  return describeDevice(userAgent).label;
}
