/**
 * Phase 5 updater operations: feed provisioning, key rotation, outage and
 * failed-update UX. Pure, offline-safe helpers — no network or Tauri imports
 * here so the logic is unit-testable without a live publish.
 */

export const UPDATER_PLACEHOLDER_PUBKEY = 'TAURI_UPDATER_PUBKEY_PLACEHOLDER';
export const UPDATER_EXAMPLE_HOST = 'updates.notely.example.com';

export type UpdaterPhase =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'ready'
  | 'failed'
  | 'offline';

export type FeedFailureKind =
  | 'unreachable'
  | 'malformed'
  | 'http-error'
  | 'signature-mismatch'
  | 'download-failure'
  | 'install-failure';

export type UpdaterStatus = {
  phase: UpdaterPhase;
  message: string;
  retryable: boolean;
  /** Failed/outage states never touch documents; always true for those. */
  preserveDocuments: boolean;
  installedVersion: string;
};

export function isPlaceholderPubkey(pubkey: string): boolean {
  return pubkey.trim() === UPDATER_PLACEHOLDER_PUBKEY || pubkey.trim().length === 0;
}

export function isPlaceholderFeedUrl(url: string): boolean {
  return url.includes(UPDATER_EXAMPLE_HOST) || url.includes('example.com');
}

export function resolveFeedUrl(template: string, target: string, currentVersion: string): string {
  return template
    .replace(/\{\{\s*target\s*\}\}/g, target)
    .replace(/\{\{\s*current_version\s*\}\}/g, currentVersion)
    .replace(/\{\{\s*version\s*\}\}/g, currentVersion);
}

export type ProvisionedConfig = {
  endpoints: string[];
  pubkey: string;
};

export function validateProvisionedConfig(config: ProvisionedConfig): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!Array.isArray(config.endpoints) || config.endpoints.length === 0) {
    errors.push('at least one updater endpoint is required');
  }
  for (const endpoint of config.endpoints ?? []) {
    if (typeof endpoint !== 'string' || endpoint.length === 0) {
      errors.push('endpoint must be a non-empty string');
      continue;
    }
    if (isPlaceholderFeedUrl(endpoint)) {
      errors.push(`endpoint still uses placeholder host: ${UPDATER_EXAMPLE_HOST}`);
    }
    if (!endpoint.startsWith('https://')) {
      errors.push('endpoint must use https://');
    }
  }
  if (isPlaceholderPubkey(config.pubkey)) {
    errors.push('pubkey is still the checked-in placeholder; provision the real public key via env/CI');
  }
  if (config.pubkey.length < 32) {
    errors.push('pubkey looks truncated');
  }
  return { ok: errors.length === 0, errors };
}

export function classifyFeedFailure(kind: FeedFailureKind): {
  phase: 'offline' | 'failed';
  retryable: boolean;
} {
  switch (kind) {
    case 'unreachable':
    case 'malformed':
    case 'http-error':
      return { phase: 'offline', retryable: true };
    case 'signature-mismatch':
    case 'download-failure':
    case 'install-failure':
      return { phase: 'failed', retryable: true };
  }
}

export function describeUpdaterFailure(kind: FeedFailureKind, installedVersion: string): UpdaterStatus {
  const { phase, retryable } = classifyFeedFailure(kind);
  const version = installedVersion || '0.1.0';
  const staying = `Notely ${version} is still running — your open documents are unchanged.`;
  switch (kind) {
    case 'unreachable':
      return {
        phase,
        retryable,
        preserveDocuments: true,
        installedVersion: version,
        message: `Update check failed (feed unreachable). ${staying} Check your connection and Retry.`,
      };
    case 'malformed':
      return {
        phase,
        retryable,
        preserveDocuments: true,
        installedVersion: version,
        message: `Update feed was unreachable or malformed. ${staying} Retry shortly; no reinstall is needed.`,
      };
    case 'http-error':
      return {
        phase,
        retryable,
        preserveDocuments: true,
        installedVersion: version,
        message: `Update server returned an error. ${staying} Retry shortly.`,
      };
    case 'signature-mismatch':
      return {
        phase,
        retryable,
        preserveDocuments: true,
        installedVersion: version,
        message: `Update blocked (signature mismatch). ${staying} The bundle was rejected before installing. Retry or stay on this version.`,
      };
    case 'download-failure':
      return {
        phase,
        retryable,
        preserveDocuments: true,
        installedVersion: version,
        message: `Update download failed. ${staying} Nothing was installed. Retry when ready.`,
      };
    case 'install-failure':
      return {
        phase,
        retryable,
        preserveDocuments: true,
        installedVersion: version,
        message: `Update could not be installed. ${staying} No documents were touched. Restart Notely and Retry, or stay on this version.`,
      };
  }
}

export function describeOfflineStatus(installedVersion: string): UpdaterStatus {
  return {
    phase: 'offline',
    retryable: true,
    preserveDocuments: true,
    installedVersion,
    message: `You're offline or the update feed is unavailable. Notely ${installedVersion} is still running — your work is unchanged. Retry when online.`,
  };
}

export type RotationVerdict = {
  trusted: boolean;
  reason: string;
};

/**
 * Model of key-rotation trust. The client treats `activeKeyId` as the current
 * release key; during the overlap window `previousKeyId` is still accepted so
 * already-published bundles keep verifying. After the window closes only the
 * active key verifies and the old key rejects.
 */
export function verifyUpdateSignature(args: {
  signatureKeyId: string;
  activeKeyId: string;
  previousKeyId?: string | null;
  overlapWindow: boolean;
}): RotationVerdict {
  const { signatureKeyId, activeKeyId, previousKeyId, overlapWindow } = args;
  if (!signatureKeyId || !activeKeyId) {
    return { trusted: false, reason: 'missing key id' };
  }
  if (signatureKeyId === activeKeyId) {
    return { trusted: true, reason: 'signed with active key' };
  }
  if (overlapWindow && previousKeyId && signatureKeyId === previousKeyId) {
    return { trusted: true, reason: 'signed with previous key inside overlap window' };
  }
  return { trusted: false, reason: 'unknown or rotated-out key' };
}

export function initialUpdaterStatus(installedVersion: string): UpdaterStatus {
  return {
    phase: 'idle',
    retryable: false,
    preserveDocuments: true,
    installedVersion,
    message: `Notely ${installedVersion} is up to date check-ready. Your documents are saved locally before any update installs.`,
  };
}
