import { describeDevice, type DeviceKind } from '../device-label';
import type { StoredKnownDevice } from './known-device-store';

/**
 * Un appareil de confiance tel que le voient son titulaire et les
 * administrateurs : jamais l'empreinte de son jeton — à garder synchronisé
 * avec le front (`chat-nextjs/src/features/auth/lib/known-device-client.ts`).
 */
export interface KnownDeviceView {
  id: string;
  kind: DeviceKind;
  /** « iPhone », « Chrome · Windows » */
  label: string;
  /** Ville lors de la mise en confiance, si connue. */
  location: string | null;
  /** Dates ISO 8601 : mise en confiance, dernier usage, fin de la confiance. */
  trustedAt: string;
  lastUsedAt: string;
  expiresAt: string;
  /** Le navigateur d'où l'on regarde. */
  isCurrent: boolean;
}

export function toKnownDeviceView(
  device: StoredKnownDevice,
  currentTokenHash: string | null,
): KnownDeviceView {
  const { kind, label } = describeDevice(device.userAgent);
  return {
    id: device.id,
    kind,
    label,
    location: device.location,
    trustedAt: device.createdAt.toISOString(),
    lastUsedAt: device.lastUsedAt.toISOString(),
    expiresAt: device.expiresAt.toISOString(),
    isCurrent: device.tokenHash === currentTokenHash,
  };
}
