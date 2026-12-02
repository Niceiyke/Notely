# Notely

A small personal text editor built with React, TypeScript, Vite, and CodeMirror 6.

## Editor

- Multiple tabs with unsaved indicators. Closing a dirty tab asks for
  confirmation; the last tab cannot be closed. Per-tab undo history, cursor,
  and scroll position are preserved when switching tabs. A `Welcome.txt`
  starter document is used on first run.
- Syntax highlighting by filename via `src/editor/language.ts`: JSON,
  JavaScript/JSX, TypeScript/TSX, CSS/SCSS, Go, Rust, Markdown, and Python
  (plain `.txt` files get a heuristic guess; anything else stays plain text).
- Find and replace bar (`Ctrl/Cmd+F`): case-sensitive, regex, and whole-word
  options, live match counts (`Match n of m`), next/previous navigation,
  in-editor match highlighting, safe handling of invalid regex, plus
  **Replace** (current match) and **Replace all**.
- One-shot formatting via lazily loaded Prettier (`Shift+Alt+F` or the Format
  button): JSON, JavaScript, TypeScript, Markdown, CSS/SCSS, and HTML. Files
  without a supported parser report
  `Formatting supports JSON, JavaScript, TypeScript, CSS, HTML, and Markdown`.
- Local recovery autosave: tabs and the active tab persist to
  `localStorage` under `notely-autosave-v2` (debounced ~800ms, legacy v1
  payloads migrated). Refreshing restores open work; the status bar shows
  `Auto-saved` and `Recovery on`. Closing or refreshing with dirty tabs also
  triggers the browser before-unload guard. Storage failures (private mode,
  quota) are ignored.
- File explorer panel: open a folder (Tauri), browse and open files as tabs,
  recent-files list with reopen, plus native open/save dialogs on desktop and
  the browser file picker as fallback.
- Settings panel: dark/light theme, word-wrap toggle, font size (10–24px),
  and tab size (2/4/8 spaces, persisted to `localStorage`).
- Status bar: status message, `Ln`/`Col` cursor position, line count,
  character count, `UTF-8`, wrap state, and the recovery indicator.
- Shortcuts: `Ctrl/Cmd+N` new file, `Ctrl/Cmd+O` open,
  `Ctrl/Cmd+S` save, `Ctrl/Cmd+Shift+S` save as, `Ctrl/Cmd+F` find,
  `Shift+Alt+F` format.

## Run locally

```bash
npm install
npm run dev
```

Other scripts (`package.json`):

- `npm run build` — typecheck plus Vite production build (`tsc -b && vite build`)
- `npm run preview` — preview the production build
- `npm run typecheck` — `tsc -b`
- `npm run lint` — `tsc --noEmit -p tsconfig.app.json`
- `npm test` — `node --test tests/*.test.ts` (autosave, formatter, search,
  sync/conflict, updater operations/release, hardening — no native build needed)

CI parity: workflows install with `npm ci` on Node 22.

## Desktop app with Tauri

Install Rust and the Windows WebView2 runtime, then run:

```bash
npm run tauri:dev
```

To build an installable desktop bundle:

```bash
npm run tauri:build
```

The desktop shell is configured in `src-tauri/`. Native file dialogs and
real file-system saving are available there. Desktop capabilities are
least-privilege (`src-tauri/capabilities/default.json`: read-text-file,
read-dir, write-text-file, dialog — no `home-recursive` or `fs:default`
scopes) behind an explicit restrictive CSP in `src-tauri/tauri.conf.json`.

## Cloud workspaces (optional)

1. Create a Supabase project and apply **both** migrations in its SQL editor,
   in order:
   - `supabase/migrations/20260615000000_cloud_workspaces.sql` (groups +
     documents tables, owner-only RLS)
   - `supabase/migrations/20260616000000_sync_tombstones.sql` (adds
     `version` / `deleted_at` tombstones for delete propagation and
     optimistic concurrency; additive only, RLS preserved)
2. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and
   `VITE_SUPABASE_ANON_KEY`.
3. Restart Notely, open the cloud panel, create an account, and sign in.
   Create a workspace, then sync your open tabs. Sign in on another computer,
   select that workspace, and open its cloud documents.

Sync behavior (`src/lib/syncPlan.ts`, `src/CloudWorkspace.tsx`):

- Syncing writes the currently open tabs into the selected workspace. Cloud
  documents are copies managed by Notely; opening one creates (or activates)
  a linked local tab. Local filesystem files stay local until opened as tabs
  and explicitly synced.
- Conflict rule: a cloud row whose `updated_at` differs from the tab's known
  base **and** whose content differs is a conflict and needs a user choice —
  keep mine, take cloud, or keep both. Identical content (version-only drift)
  fast-forwards metadata with no prompt; unchanged-base tabs upsert cleanly.
- Deletes propagate as tombstones (`deleted_at`): a tombstoned cloud row
  closes/removes the linked local tab on pull and is never resurrected.
  Deleting from the cloud panel unlinks the local tab after the tombstone is
  written.
- RLS policies restrict groups and documents to their owner.

## Signed updates (Phase 5 operations)

Checked-in `src-tauri/tauri.conf.json` keeps offline-safe placeholders
(`TAURI_UPDATER_PUBKEY_PLACEHOLDER` and the `updates.notely.example.com`
feed). Real feed + public key are injected at release time from CI
secrets/vars via `scripts/provision-updater.mjs` — no private keys or
production URLs are committed. The script rewrites the endpoint template,
`pubkey`, and CSP `connect-src` entry in the CI workspace copy only, refuses
placeholder/`example.com` hosts and non-HTTPS endpoints, and supports
`--check` (validate without writing) plus `--allow-placeholders` for local
`tauri dev`. Signing keys (`TAURI_SIGNING_PRIVATE_KEY[_PASSWORD]`) exist only
as release-job secrets.

Update checks, key rotation (overlap window where the old key is accepted,
then new-key-only), feed outages (unreachable/malformed/HTTP-error), and
failed-update states (signature-mismatch, download/install failure) are
documented in `docs/updater-operations.md`. All are non-destructive: the
installed version keeps running, documents are untouched, and the Settings
panel (`UpdaterPanel`) surfaces a `role="status"` message with a Retry button.

## Workflows

- `.github/workflows/build.yml` — `Build Notely installer`: runs on every
  push plus manual dispatch. Checks out, sets up Node 22 (`npm ci`) and
  stable Rust (`x86_64-pc-windows-msvc`), runs `npm run tauri:build`
  (`CI=true`), and uploads `notely-windows-<sha>` (`.exe`/`.msi`, failed if
  no files). Read-only (`contents: read`).
- `.github/workflows/release.yml` — `Release Notely (signed)`: runs on
  `v*` tags plus manual dispatch. Matrix over
  `x86_64-pc-windows-msvc` / `aarch64-apple-darwin` /
  `x86_64-unknown-linux-gnu`; provisions the real feed/pubkey
  (`--check`, write, re-`--check`), runs `npx tauri build --target`
  with signing secrets, asserts at least one `.sig` sidecar exists under
  `bundle/`, and uploads versioned `notely-<target>-<ref>` artifacts
  (`contents: write`).

Release and updater-shape regressions are covered without a native build by
`tests/updater-operations.test.ts` and `tests/updater-release.test.ts`
(config placeholders, feed/provisioning rules, key-rotation states,
artifact/signature workflow assertions, scanner-clean no-secret guards),
alongside `tests/autosave.test.ts`, `tests/formatter-behavior.test.ts`,
`tests/phase2-hardening.test.ts`, `tests/search.test.ts`, and
`tests/sync-conflict.test.ts`.
