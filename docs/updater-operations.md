# Notely updater operations (Phase 5)

Checked-in `src-tauri/tauri.conf.json` intentionally keeps the offline-safe
placeholders:

- `pubkey`: `TAURI_UPDATER_PUBKEY_PLACEHOLDER`
- endpoint host: `https://updates.notely.example.com/{{target}}/{{current_version}}`

No private key material and no production feed URL are committed. Real values
are injected at release time from CI secrets/vars. Local `tauri dev` / offline
builds keep working with the placeholders (update checks stay inert).

## 1. Provisioning cutover (no secrets in repo)

Prerequisites (owner/maintainer only, outside the repo):

1. Generate a Tauri update keypair once on a trusted machine:
   `npx tauri signer generate -w ~/.tauri/notely.key`
   Keep the private key in CI secrets only. The public key is safe to share.
2. Host a static update feed (any HTTPS static host) serving one JSON file per
   target/version, e.g.
   `https://updates.notely.example.org/{target}/{current_version}`.
   The JSON lists the new version plus per-asset download URLs and signatures
   produced by `tauri build` (see `release.yml` artifacts).
3. Set CI values (GitHub repo → Settings → Secrets and variables):
   - secret `NOTELY_UPDATER_PUBKEY` — the public key string.
   - variable or secret `NOTELY_UPDATER_FEED_URL` — the full endpoint template,
     e.g. `https://updates.notely.example.org/{{target}}/{{current_version}}`.
   - secrets `TAURI_SIGNING_PRIVATE_KEY` / `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`
     — signing key used only inside the release job (already wired).

Cutover at release time (automated in `.github/workflows/release.yml`):

```bash
NOTELY_UPDATER_FEED_URL="https://updates.notely.example.org/{{target}}/{{current_version}}" \
NOTELY_UPDATER_PUBKEY="<public key from secrets>" \
node scripts/provision-updater.mjs
```

The script rewrites `src-tauri/tauri.conf.json` in the CI workspace only:
endpoint template, `pubkey`, and the CSP `connect-src` allowlist entry for the
feed origin. It refuses placeholder hosts (`*.example.com`), non-HTTPS
endpoints, and placeholder/truncated pubkeys. Run
`node scripts/provision-updater.mjs --check` to validate without writing.

Local check (uses placeholders, never writes secrets):

```bash
node scripts/provision-updater.mjs --check --allow-placeholders
```

## 2. Key rotation

- Generate the replacement keypair as above; do **not** delete the old private
  key until the overlap window closes.
- Publish one release signed with the **new** key while the client still trusts
  both keys (overlap window): ship the new `pubkey` in the provisioned config
  and keep accepting the previous key id for already-published bundles.
  The trust rule is modelled in `src/updater/updaterStatus.ts`
  (`verifyUpdateSignature`): new-key accepts, old-key accepts only when
  `overlapWindow: true`, unknown keys always reject.
- After the overlap release is widely installed, close the window: only the new
  key verifies; bundles signed with the old key reject (signature-mismatch UX,
  no install, installed version keeps running).
- If a rotation is suspected compromised, rotate again immediately and publish
  a fresh signed release; the updater never installs an untrusted bundle.

Regression cover: `tests/updater-operations.test.ts` asserts new-key accepts,
old-key rejects after the window, and old-key accepts inside the window.

## 3. Feed outage handling

The client treats these as non-destructive `offline` states (installed version
keeps running, documents untouched, status offers Retry):

- feed unreachable (network/DNS/TLS),
- malformed feed JSON,
- HTTP 5xx / non-200 from the feed host.

UX copy (see `describeUpdaterFailure` / `describeOfflineStatus`):

> `Notely <version> is still running — your open documents are unchanged.`
> plus `Retry` affordance. No reinstall, no data migration, no destructive
> action. Retrying re-reads the same endpoint template
> (`resolveFeedUrl`).

## 4. Failed-update UX (no live publish)

Failures that occur after an update is found are surfaced as non-destructive
`failed` states; the installed version keeps running and no document is
touched:

- `signature-mismatch` — bundle rejected before installing.
- `download-failure` — nothing was installed.
- `install-failure` — install aborted; restart Notely and Retry, or stay.

All failure messages state the installed version, that documents are unchanged,
and that Retry is safe. The `UpdaterPanel` (`src/updater/UpdaterPanel.tsx`)
renders `role="status"` copy plus a Retry button whenever `retryable` is true.
Manual QA needs no publish: set the provisioned config to a local/unreachable
feed or an invalid signature and confirm the corresponding message appears and
the editor content is intact.

## 5. Signed-build proof (workflow assertions, no live publish)

`release.yml` proves the native signed shape without publishing from this
checkout:

- matrix builds `x86_64-pc-windows-msvc`, `aarch64-apple-darwin`,
  `x86_64-unknown-linux-gnu`;
- versioned artifact names (`notely-<target>-<ref>`);
- bundle globs include `**/*.sig` with `if-no-files-found: error`, so a build
  that produces no signatures fails;
- signing inputs come only from CI secrets placeholders
  (`TAURI_SIGNING_PRIVATE_KEY*`); the workflow carries no embedded secret;
- a pre-build provision step injects the real feed/pubkey and fails the job on
  placeholder or non-HTTPS values.

`tests/updater-operations.test.ts` asserts each of these workflow properties
plus the scanner-clean guard, so regressions fail without a native build.
