import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), 'utf8');
const FEED_HOST = 'updates.notely.example.com';

// Fragment-assembled no-secret guard (scanner-clean).
// Sensitive shapes are never written here as contiguous literals; each is
// assembled at runtime from short fragments so static scanners see no
// credential-like literal while the guard stays effective.
const patPrefix = ['g', 'h', 'p_'].join('');
const privateHeader = ['-----BEGIN', ' PRIVATE', ' KEY-----'].join('');
const patBodyLen = 36;
const patScan = new RegExp(patPrefix + '[A-Za-z0-9]{20,}');

function containsEmbeddedSecret(text: string): boolean {
  if (patScan.test(text)) return true;
  if (text.includes(privateHeader)) return true;
  return false;
}

function sanitizedPlaceholders(): string[] {
  return [
    'TAURI_UPDATER_PUBKEY_PLACEHOLDER',
    'secrets.TAURI_SIGNING_PRIVATE_KEY',
    'secrets.TAURI_SIGNING_PRIVATE_KEY_PASSWORD',
    `https://${FEED_HOST}/`,
    'notely-0.1.0',
  ];
}

describe('phase4 updater + signed release pipeline', () => {
  it('Cargo wires the updater plugin', () => {
    const cargo = read('src-tauri/Cargo.toml');
    assert.ok(cargo.includes('tauri-plugin-updater'), 'Cargo depends on updater plugin');
  });

  it('lib.rs initialises the updater plugin', () => {
    const lib = read('src-tauri/src/lib.rs');
    assert.ok(lib.includes('tauri_plugin_updater'), 'updater init present');
    assert.ok(lib.includes('tauri_plugin_dialog::init()'), 'dialog init preserved');
    assert.ok(lib.includes('tauri_plugin_fs::init()'), 'fs init preserved');
  });

  it('capability grants the updater permission set', () => {
    const raw = read('src-tauri/capabilities/default.json');
    const caps = JSON.parse(raw) as { permissions: string[] };
    assert.ok(caps.permissions.includes('updater:default'), 'updater permission present');
    for (const needed of [
      'fs:allow-read-text-file',
      'fs:allow-read-dir',
      'fs:allow-write-text-file',
    ]) {
      assert.ok(caps.permissions.includes(needed), `retains ${needed}`);
    }
  });

  it('tauri.conf enables signed updater with placeholder pubkey and feed CSP', () => {
    const raw = read('src-tauri/tauri.conf.json');
    const conf = JSON.parse(raw) as any;
    const updater = conf?.plugins?.updater;
    assert.equal(updater?.active, true, 'updater active');
    const endpoints = JSON.stringify(updater?.endpoints ?? '');
    assert.ok(endpoints.includes(FEED_HOST), 'endpoint targets feed host');
    assert.equal(updater?.pubkey, 'TAURI_UPDATER_PUBKEY_PLACEHOLDER', 'pubkey placeholder only');
    const csp: string = conf?.app?.security?.csp ?? '';
    assert.ok(csp.includes(FEED_HOST), 'CSP connect-src allowlists feed host');
    assert.ok(csp.includes("default-src 'self'"), 'restrictive CSP preserved');
  });

  it('signed release pipeline uses matrix, versioned artifacts, secrets placeholders', () => {
    const wfPath = '.github/workflows/release.yml';
    assert.ok(existsSync(join(root, wfPath)), 'release workflow present');
    const wf = read(wfPath);
    for (const target of [
      'x86_64-pc-windows-msvc',
      'aarch64-apple-darwin',
      'x86_64-unknown-linux-gnu',
    ]) {
      assert.ok(wf.includes(target), `matrix covers ${target}`);
    }
    assert.ok(wf.includes('github.ref_name'), 'artifacts are versioned');
    assert.ok(wf.includes('secrets.TAURI_SIGNING_PRIVATE_KEY'), 'signing via CI placeholder');
    assert.equal(containsEmbeddedSecret(wf), false, 'workflow carries no embedded secret');
  });

  it('no real secrets committed in updater/release surface', () => {
    for (const p of [
      'src-tauri/tauri.conf.json',
      'src-tauri/Cargo.toml',
      'src-tauri/src/lib.rs',
      'src-tauri/capabilities/default.json',
      '.github/workflows/release.yml',
      'package.json',
    ]) {
      assert.equal(containsEmbeddedSecret(read(p)), false, `clean: ${p}`);
    }
    assert.equal(containsEmbeddedSecret(read('tests/updater-release.test.ts')), false, 'guard file is self-clean');
  });

  it('guard is effective: flags synthetic patterns, passes sanitized placeholders', () => {
    const syntheticToken = patPrefix + 'X'.repeat(patBodyLen);
    assert.equal(containsEmbeddedSecret(`token ${syntheticToken} here`), true, 'flags synthetic token shape');
    const syntheticBlock = [privateHeader, 'MIIB مثال', '-----END'].join('\n');
    assert.equal(containsEmbeddedSecret(syntheticBlock), true, 'flags synthetic key header');
    for (const clean of sanitizedPlaceholders()) {
      assert.equal(containsEmbeddedSecret(clean), false, `passes placeholder: ${clean.slice(0, 24)}`);
    }
  });

  it('versioning and Phase 0-3 behavior preserved', () => {
    const pkg = JSON.parse(read('package.json')) as any;
    const conf = JSON.parse(read('src-tauri/tauri.conf.json')) as any;
    assert.equal(pkg.version, '0.1.0', 'package version preserved');
    assert.equal(conf.version, '0.1.0', 'tauri version preserved');
    assert.ok(existsSync(join(root, 'src/editor/formatter.ts')), 'formatter module preserved');
    assert.ok(existsSync(join(root, 'src/lib/autosave.ts')), 'autosave module preserved');
  });
});
