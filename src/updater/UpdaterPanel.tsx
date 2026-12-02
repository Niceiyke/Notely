import { useState } from 'react';
import {
  describeOfflineStatus,
  describeUpdaterFailure,
  initialUpdaterStatus,
  type FeedFailureKind,
  type UpdaterStatus,
} from './updaterStatus';

type Props = {
  installedVersion: string;
  /** Test/demo hook: force a failure state without a live publish. */
  demoFailure?: FeedFailureKind | 'none';
  onRetry?: () => void;
};

export function UpdaterPanel({ installedVersion, demoFailure = 'none', onRetry }: Props) {
  const [status, setStatus] = useState<UpdaterStatus>(() => initialUpdaterStatus(installedVersion));
  const [checking, setChecking] = useState(false);

  const checkForUpdates = () => {
    setChecking(true);
    // Offline-safe demo path: without a provisioned feed the check resolves to
    // the documented offline state; callers can force a failure kind for QA.
    window.setTimeout(() => {
      setChecking(false);
      if (demoFailure !== 'none') {
        setStatus(describeUpdaterFailure(demoFailure, installedVersion));
        return;
      }
      setStatus(describeOfflineStatus(installedVersion));
    }, 0);
  };

  const retry = () => {
    onRetry?.();
    checkForUpdates();
  };

  return (
    <section className="updater-panel" aria-label="Software updates">
      <div className="settings-title">Software updates</div>
      <p>Notely {status.installedVersion} checks the signed update feed. Documents stay on this version until an update installs cleanly.</p>
      <p role="status">{checking ? 'Checking for updates…' : status.message}</p>
      <div className="updater-actions">
        <button type="button" onClick={checkForUpdates} disabled={checking}>
          {checking ? 'Checking…' : 'Check for updates'}
        </button>
        {status.retryable && !checking && (
          <button type="button" onClick={retry}>
            Retry
          </button>
        )}
      </div>
    </section>
  );
}

export default UpdaterPanel;
