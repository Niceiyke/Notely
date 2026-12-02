#!/usr/bin/env node
// Phase 5: provision the real updater feed + pubkey at release time.
// Reads NOTELY_UPDATER_FEED_URL and NOTELY_UPDATER_PUBKEY from the environment
// (CI secrets/vars) and rewrites src-tauri/tauri.conf.json in the workspace.
// Never commits secrets: the checked-in file keeps placeholders.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const confPath = join(root, 'src-tauri', 'tauri.conf.json');

const PLACEHOLDER_PUBKEY = 'TAURI_UPDATER_PUBKEY_PLACEHOLDER';
const EXAMPLE_HOST = 'updates.notely.example.com';

const args = new Set(process.argv.slice(2));
const checkOnly = args.has('--check');
const allowPlaceholders = args.has('--allow-placeholders');

function fail(msg) {
  console.error(`provision-updater: ${msg}`);
  process.exit(1);
}

function originOf(url) {
  try {
    return new URL(url.replace(/\{\{[^}]*\}\}/g, '0')).origin;
  } catch {
    return null;
  }
}

const feedUrl = process.env.NOTELY_UPDATER_FEED_URL ?? '';
const pubkey = process.env.NOTELY_UPDATER_PUBKEY ?? '';

if (!allowPlaceholders) {
  if (!feedUrl) fail('NOTELY_UPDATER_FEED_URL is not set');
  if (!pubkey) fail('NOTELY_UPDATER_PUBKEY is not set');
  if (feedUrl.includes(EXAMPLE_HOST) || feedUrl.includes('example.com')) {
    fail(`feed URL still uses placeholder host ${EXAMPLE_HOST}`);
  }
  if (!feedUrl.startsWith('https://')) fail('feed URL must use https://');
  if (pubkey.trim() === PLACEHOLDER_PUBKEY || pubkey.trim().length === 0) {
    fail('pubkey is still the checked-in placeholder');
  }
  if (pubkey.trim().length < 32) fail('pubkey looks truncated');
  if (!feedUrl.includes('{{target}}') || !feedUrl.includes('{{current_version}}')) {
    fail('feed URL must contain {{target}} and {{current_version}} templates');
  }
}

const raw = readFileSync(confPath, 'utf8');
const conf = JSON.parse(raw);

const effectiveFeed = allowPlaceholders && !feedUrl
  ? conf?.plugins?.updater?.endpoints?.[0] ?? `https://${EXAMPLE_HOST}/{{target}}/{{current_version}}`
  : feedUrl;
const effectivePubkey = allowPlaceholders && !pubkey
  ? (conf?.plugins?.updater?.pubkey ?? PLACEHOLDER_PUBKEY)
  : pubkey.trim();

const feedOrigin = originOf(effectiveFeed);
if (!allowPlaceholders && !feedOrigin) fail('feed URL has no parseable origin');

if (checkOnly) {
  console.log(`provision-updater --check ok: feed=${effectiveFeed} pubkeyLen=${effectivePubkey.length}`);
  process.exit(0);
}

// Apply to workspace copy only (CI job workspace, not a secret commit).
conf.plugins = conf.plugins ?? {};
conf.plugins.updater = conf.plugins.updater ?? {};
conf.plugins.updater.active = true;
conf.plugins.updater.endpoints = [effectiveFeed];
conf.plugins.updater.pubkey = effectivePubkey;

// Keep CSP connect-src allowlist in sync with the feed origin.
if (feedOrigin) {
  for (const key of ['csp', 'devCsp']) {
    const current = conf?.app?.security?.[key];
    if (typeof current === 'string') {
      let next = current;
      if (!next.includes(feedOrigin)) next = next.replace(/connect-src([^;]*)/, (m) => `${m} ${feedOrigin}`);
      // Drop the example host once a real feed is provisioned.
      next = next.split(' ').filter((t) => !t.includes(EXAMPLE_HOST)).join(' ').replace(/\s+/g, ' ');
      conf.app.security[key] = next;
    }
  }
}

writeFileSync(confPath, JSON.stringify(conf, null, 2) + '\n');
console.log(`provision-updater: wrote endpoints=[${effectiveFeed}] pubkeyLen=${effectivePubkey.length}`);
