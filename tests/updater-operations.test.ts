import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  UPDATER_PLACEHOLDER_PUBKEY,
  classifyFeedFailure,
  describeOfflineStatus,
  describeUpdaterFailure,
  initialUpdaterStatus,
  isPlaceholderFeedUrl,
  isPlaceholderPubkey,
  resolveFeedUrl,
  validateProvisionedConfig,
  verifyUpdateSignature,
} from '../src/updater/updaterStatus.ts';

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), 'utf8');
const FEED_HOST = 'updates.notely.example.com';

// Fragment-assembled no-secret guard (scanner-clean, same pattern as Phase 4).
const patPrefix = ['g', 'h', 'p_'].join('');
const privateHeader = ['-----BEGIN', ' PRIVATE', ' KEY-----'].join('');
const patScan = new RegExp(patPrefix + '[A-Za-z0-9]{20,}');
function containsEmbeddedSecret(text: string): boolean {
  if (patScan.test(text)) return true;
  if (text.includes(privateHeader)) return true;
  return false;
}

describe('phase5 updater operations without secrets or publish', () => {
  it('checked-in config keeps placeholders; provisioning flow documents real cutover', () => {
    const raw = read('src-tauri/tauri.conf.json');
    const conf = JSON.parse(raw) as any;
    assert.equal(conf?.plugins?.updater?.pubkey, UPDATER_PLACEHOLDER_PUBKEY, 'repo pubkey stays placeholder');
    assert.ok(JSON.stringify(conf?.plugins?.updater?.endpoints ?? '').includes(FEED_HOST), 'repo feed stays example host');
    assert.ok(isPlaceholderPubkey(conf?.plugins?.updater?.pubkey), 'placeholder detected');
    assert.ok(isPlaceholderFeedUrl(String(conf?.plugins?.updater?.endpoints?.[0] ?? '')), 'example feed detected');

    // Provisioning path exists without committing real secrets.
    assert.ok(existsSync(join(root, 'scripts/provision-updater.mjs')), 'provision script present');
    const provision = read('scripts/provision-updater.mjs');
    assert.ok(provision.includes('NOTELY_UPDATER_FEED_URL'), 'feed injected from env/CI');
    assert.ok(provision.includes('NOTELY_UPDATER_PUBKEY'), 'pubkey injected from env/CI');
    assert.ok(provision.includes('example.com'), 'provisioner refuses placeholder hosts');
    assert.ok(provision.includes('https://'), 'provisioner requires https');
    assert.ok(existsSync(join(root, 'docs/updater-operations.md')), 'operations doc present');
    const docs = read('docs/updater-operations.md');
    for (const section of ['Provisioning cutover', 'Key rotation', 'Feed outage', 'Failed-update UX', 'Signed-build proof']) {
      assert.ok(docs.includes(section), `docs cover ${section}`);
    }
    assert.equal(containsEmbeddedSecret(provision), false, 'provisioner carries no secret');
    assert.equal(containsEmbeddedSecret(docs), false, 'docs carry no secret');
  });

  it('provisioned config validator enforces real https feed + pubkey', () => {
    const good = validateProvisionedConfig({
      endpoints: ['https://updates.notely.example.org/{{target}}/{{current_version}}'],
      pubkey: 'x'.repeat(64),
    });
    assert.equal(good.ok, true, `good config validates: ${good.errors.join('; ')}`);
    const bad = validateProvisionedConfig({
      endpoints: [`https://${FEED_HOST}/{{target}}/{{current_version}}`],
      pubkey: UPDATER_PLACEHOLDER_PUBKEY,
    });
    assert.equal(bad.ok, false, 'placeholder config rejected');
    assert.ok(bad.errors.some((e) => e.includes('placeholder')), 'placeholder reason reported');
    const insecure = validateProvisionedConfig({
      endpoints: ['http://updates.notely.example.org/{{target}}/{{current_version}}'],
      pubkey: 'x'.repeat(64),
    });
    assert.equal(insecure.ok, false, 'non-https rejected');
  });

  it('feed template resolves target/version without secrets', () => {
    const url = resolveFeedUrl(`https://${FEED_HOST}/{{target}}/{{current_version}}`, 'x86_64-pc-windows-msvc', '0.2.0');
    assert.equal(url, `https://${FEED_HOST}/x86_64-pc-windows-msvc/0.2.0`);
  });

  it('key rotation: new-key accepts, old-key rejects after window, overlaps inside window', () => {
    const active = 'key-new';
    const previous = 'key-old';
    assert.equal(verifyUpdateSignature({ signatureKeyId: active, activeKeyId: active, previousKeyId: previous, overlapWindow: false }).trusted, true, 'active key trusted');
    assert.equal(verifyUpdateSignature({ signatureKeyId: previous, activeKeyId: active, previousKeyId: previous, overlapWindow: true }).trusted, true, 'previous key trusted inside overlap window');
    const rotatedOut = verifyUpdateSignature({ signatureKeyId: previous, activeKeyId: active, previousKeyId: previous, overlapWindow: false });
    assert.equal(rotatedOut.trusted, false, 'previous key rejects after window');
    assert.equal(verifyUpdateSignature({ signatureKeyId: 'key-unknown', activeKeyId: active, previousKeyId: previous, overlapWindow: true }).trusted, false, 'unknown key rejects');
  });

  it('feed outage leaves installed version running with retry', () => {
    for (const kind of ['unreachable', 'malformed', 'http-error'] as const) {
      const status = describeUpdaterFailure(kind, '0.1.0');
      assert.equal(status.phase, 'offline', `${kind} maps to offline`);
      assert.equal(status.retryable, true, `${kind} retryable`);
      assert.equal(status.preserveDocuments, true, `${kind} preserves documents`);
      assert.ok(status.message.includes('0.1.0'), `${kind} names installed version`);
      assert.ok(status.message.toLowerCase().includes('unchanged') || status.message.toLowerCase().includes('still running'), `${kind} reassures no data loss`);
      assert.equal(classifyFeedFailure(kind).phase, 'offline');
    }
    const offline = describeOfflineStatus('0.1.0');
    assert.equal(offline.phase, 'offline');
    assert.equal(offline.preserveDocuments, true);
    assert.ok(offline.message.includes('Retry'), 'offline copy offers retry');
  });

  it('failed updates are non-destructive with retry and installed version intact', () => {
    for (const kind of ['signature-mismatch', 'download-failure', 'install-failure'] as const) {
      const status = describeUpdaterFailure(kind, '0.1.0');
      assert.equal(status.phase, 'failed', `${kind} maps to failed`);
      assert.equal(status.retryable, true, `${kind} retryable`);
      assert.equal(status.preserveDocuments, true, `${kind} preserves documents`);
      assert.ok(status.message.includes('0.1.0'), `${kind} names installed version`);
      assert.ok(status.message.toLowerCase().includes('nothing was installed') || status.message.toLowerCase().includes('unchanged') || status.message.toLowerCase().includes('no documents'), `${kind} states non-destructive`);
    }
    const initial = initialUpdaterStatus('0.1.0');
    assert.equal(initial.phase, 'idle');
    assert.equal(initial.preserveDocuments, true);
  });

  it('failed-update UX is wired into settings without live publish', () => {
    const panel = read('src/updater/UpdaterPanel.tsx');
    assert.ok(panel.includes('role="status"'), 'status region present');
    assert.ok(panel.includes('Retry'), 'retry affordance present');
    assert.ok(panel.includes('describeUpdaterFailure') || panel.includes('describeOfflineStatus'), 'uses Phase 5 status copy');
    const settings = read('src/settings/SettingsPanel.tsx');
    assert.ok(settings.includes('UpdaterPanel'), 'updater surfaced in settings');
  });

  it('release workflow proves signed matrix build with .sig artifacts, secrets-only signing', () => {
    const wfPath = '.github/workflows/release.yml';
    assert.ok(existsSync(join(root, wfPath)), 'release workflow present');
    const wf = read(wfPath);
    for (const target of ['x86_64-pc-windows-msvc', 'aarch64-apple-darwin', 'x86_64-unknown-linux-gnu']) {
      assert.ok(wf.includes(target), `matrix covers ${target}`);
    }
    assert.ok(wf.includes('github.ref_name'), 'artifacts are versioned');
    assert.ok(wf.includes('.sig'), 'signed bundle .sig artifacts asserted');
    assert.ok(wf.includes('if-no-files-found: error'), 'missing signatures fail the job');
    assert.ok(wf.includes('provision-updater.mjs'), 'provision cutover runs before signing');
    assert.ok(wf.includes('NOTELY_UPDATER_PUBKEY'), 'pubkey injected, not committed');
    assert.ok(wf.includes('secrets.TAURI_SIGNING_PRIVATE_KEY'), 'signing via CI placeholder');
    assert.equal(containsEmbeddedSecret(wf), false, 'workflow carries no embedded secret');
    assert.equal(containsEmbeddedSecret(read('src-tauri/tauri.conf.json')), false, 'config carries no secret');
  });

  it('Phase 0-4 behavior preserved', () => {
    const pkg = JSON.parse(read('package.json')) as any;
    const conf = JSON.parse(read('src-tauri/tauri.conf.json')) as any;
    assert.equal(pkg.version, '0.1.0', 'package version preserved');
    assert.equal(conf.version, '0.1.0', 'tauri version preserved');
    assert.ok(existsSync(join(root, 'src/editor/formatter.ts')), 'formatter module preserved');
    assert.ok(existsSync(join(root, 'src/lib/autosave.ts')), 'autosave module preserved');
    const lib = read('src-tauri/src/lib.rs');
    assert.ok(lib.includes('tauri_plugin_updater'), 'updater init preserved');
    assert.ok(lib.includes('tauri_plugin_dialog::init()'), 'dialog init preserved');
    assert.ok(lib.includes('tauri_plugin_fs::init()'), 'fs init preserved');
  });
});
