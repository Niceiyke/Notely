import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parserForFile } from '../src/editor/formatter.ts';

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('phase2 hardening regression', () => {
  it('capabilities are least-privilege with no home-recursive scopes', () => {
    const raw = read('src-tauri/capabilities/default.json');
    const caps = JSON.parse(raw) as { permissions: string[] };
    assert.ok(Array.isArray(caps.permissions));
    assert.equal(
      caps.permissions.filter((p) => p.includes('home-recursive')).length,
      0,
      'no home-recursive FS scopes allowed',
    );
    assert.equal(
      caps.permissions.filter((p) => p === 'fs:default' || p.startsWith('fs:default:')).length,
      0,
      'fs:default must not be present',
    );
    for (const needed of [
      'fs:allow-read-text-file',
      'fs:allow-read-dir',
      'fs:allow-write-text-file',
    ]) {
      assert.ok(caps.permissions.includes(needed), `retains ${needed}`);
    }
    assert.ok(caps.permissions.includes('dialog:default'), 'retains dialog');
  });

  it('tauri.conf defines explicit restrictive CSP instead of null', () => {
    const raw = read('src-tauri/tauri.conf.json');
    assert.ok(!raw.includes('"csp":null') && !raw.includes('"csp": null'), 'csp must not be null');
    const conf = JSON.parse(raw) as any;
    const csp = conf?.app?.security?.csp;
    assert.equal(typeof csp, 'string', 'csp is explicit string');
    for (const token of [
      "default-src 'self'",
      "script-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
    ]) {
      assert.ok(csp.includes(token), `CSP contains ${token}`);
    }
  });

  it('styles.css is offline with zero remote font requests', () => {
    const css = read('src/styles.css');
    assert.equal(/@import/i.test(css), false, 'no remote @import');
    assert.equal(css.includes('googleapis'), false, 'no googleapis');
    assert.equal(css.includes('fonts.googleapis'), false, 'no fonts.googleapis');
    assert.equal(/url\(\s*['"]?https?:/i.test(css), false, 'no remote url(http)');
    assert.ok(css.includes('@font-face'), 'offline @font-face present');
  });

  it('App.tsx monolith is split into focused modules', () => {
    const size = statSync(join(root, 'src/App.tsx')).size;
    assert.ok(size < 20000, `App.tsx split (got ${size} bytes, must be <20000 vs ~37KB monolith)`);
    for (const mod of [
      'src/editor/document.ts',
      'src/editor/formatter.ts',
      'src/editor/useEditorView.ts',
      'src/tabs/useTabs.ts',
      'src/search/useSearch.ts',
      'src/search/SearchBar.tsx',
      'src/explorer/useExplorer.ts',
      'src/explorer/files.ts',
      'src/settings/useSettings.ts',
      'src/components/TopBar.tsx',
      'src/components/TabsBar.tsx',
      'src/components/StatusBar.tsx',
    ]) {
      assert.ok(existsSync(join(root, mod)), `module exists: ${mod}`);
    }
  });

  it('package.json defines lint', () => {
    const pkg = JSON.parse(read('package.json')) as any;
    assert.ok(pkg?.scripts?.lint, 'lint script defined');
    assert.ok(read('package.json').includes('tsc'), 'lint runs typecheck');
  });

  it('formatter lazy-loads prettier via dynamic import with no static import', () => {
    const fmt = read('src/editor/formatter.ts');
    const app = read('src/App.tsx');
    for (const src of [fmt, app]) {
      assert.equal(src.includes("from 'prettier"), false, 'no static from prettier');
      assert.equal(src.includes('from "prettier'), false, 'no static from prettier dbl');
      assert.equal(src.includes("require('prettier"), false, 'no require prettier');
    }
    assert.ok(fmt.includes("import('prettier/standalone')"), 'dynamic standalone import');
    assert.ok(fmt.includes("import('prettier/plugins/babel')"), 'dynamic babel import');
    assert.ok(fmt.includes("import('prettier/plugins/typescript')"), 'dynamic typescript import');
    assert.equal(parserForFile('a.json'), 'json');
    assert.equal(parserForFile('a.ts'), 'typescript');
    assert.equal(parserForFile('a.js'), 'babel');
    assert.equal(parserForFile('a.md'), 'markdown');
    assert.equal(parserForFile('a.css'), 'css');
    assert.equal(parserForFile('a.html'), 'html');
    assert.equal(parserForFile('a.txt'), null);
  });

  it('vite keeps formatter in separate chunk', () => {
    const vite = read('vite.config.ts');
    assert.ok(vite.includes('manualChunks'), 'manualChunks present');
    assert.ok(vite.includes('prettier'), 'prettier chunk present');
  });

  it('preserved Phase0/1 behavior modules remain wired', () => {
    const view = read('src/editor/useEditorView.ts');
    assert.ok(view.includes('tabStatesRef'), 'per-tab EditorState cache');
    assert.ok(view.includes('tabScrollRef'), 'scroll restore cache');
    assert.ok(view.includes('history()'), 'undo history preserved');
    const autosave = read('src/lib/autosave.ts');
    assert.ok(autosave.includes('AUTOSAVE_V2_KEY'), 'autosave v2 key');
    assert.ok(autosave.includes('migratedFromV1'), 'v1 migration path');
    const search = read('src/lib/search.ts');
    for (const fn of ['buildSearchRegExp', 'findMatches', 'replaceAllWithOptions', 'replaceOneWithOptions']) {
      assert.ok(search.includes(fn), `search engine keeps ${fn}`);
    }
  });

  it('no unapproved release or deployment artifacts introduced', () => {
    const pkg = JSON.parse(read('package.json')) as any;
    const scripts = Object.keys(pkg.scripts ?? {}).join(' ');
    assert.equal(/release/i.test(scripts), false, 'no release script');
    assert.equal(/deploy/i.test(scripts), false, 'no deploy script');
    // Baseline repo already has .github/workflows/build.yml. Phase 4 sanctions
    // exactly one signed release workflow: .github/workflows/release.yml.
    const wfDir = join(root, '.github/workflows');
    const workflows = existsSync(wfDir) ? readdirSync(wfDir) : [];
    const allowed = new Set(['build.yml', 'release.yml']);
    for (const wf of workflows) {
      assert.ok(allowed.has(wf), `only sanctioned workflows allowed: ${wf}`);
    }
    assert.equal(existsSync(join(root, 'Dockerfile')), false, 'no Dockerfile introduced');
  });
});
