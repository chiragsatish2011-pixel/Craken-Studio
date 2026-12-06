# Updates

How Craken keeps itself current without ever touching people's work. This document separates what is **built and verified**, what was **researched and verified** (with dates), and what is **decided but not built**.

## The rule that comes first

Updating Craken never changes a user's projects, imported website source, or that website's dependencies. Application updates, project-format migrations, extension and library updates, and website deployments are separate operations, each with its own trust rules and recovery.

## What Craken is today, and what that means for updates

Craken ships today as a static web app (the hosted editor) plus a local Node engine (`npm run engine`). There is no desktop app yet. So:

- **The hosted editor updates by reloading a newer deployment.** That is the delivery mechanism, and it is built.
- **The desktop updater depends on choosing the desktop shell** (Electron or Tauri). That choice needs a proof of concept first, so it is not built. The Update Manager is designed so the desktop updater plugs in as a provider, without changing the rest.

## Built and verified

### Update Manager (`src/updates/`)

| File | Role |
| --- | --- |
| `types.ts` | Release, build identity, states and the `UpdateProvider` contract. |
| `policy.ts` | SemVer precedence, channels, deterministic rollout cohorts and the `decide()` rules. All pure functions. |
| `manager.ts` | The state machine: `idle → checking → up-to-date / available → downloading → verifying → staged → installing`, plus `failed`. Illegal transitions throw. Every transition is recorded. |
| `feed.ts` | Strict parser for the release feed, and release notes read from `CHANGELOG.md`. |
| `web.ts` | The hosted-editor provider: fetch `release.json`, and install by reloading. |
| `store.ts` | Settings, install ID, scheduling with backoff, the launch record, and checks for work that must finish first. |
| `UpdateNotice.tsx`, `UpdatesDialog.tsx` | The notice and Settings → Updates. |

#### Decision rules (`decide`), in order

1. A feed for another distribution (`app`) is ignored. A fork sets `CRAKEN_APP_ID`, so official installs never take its builds.
2. Invalid versions, and expired feed metadata (`expiresAt`), are rejected.
3. The build already running is not offered again.
4. Withdrawn releases are never offered.
5. Channels: stable installs see only stable; beta sees beta and stable; nightly sees all.
6. Downgrades are never offered.
7. Staged rollout: an install is offered a release only if its bucket (0–99) is below the rollout percentage. The bucket is a hash of the release and the install ID, so the same install always gets the same answer.

#### Safe installation

- A reload is refused while work is in flight, and the UI names it:
  - the open project still saving, or failing to save;
  - a source-file write;
  - changes waiting in Review;
  - a publish.
- The open project is saved first.
- "Remind me later" hides the notice for that build until the next launch.
- Nothing reloads by itself.

#### Failure kinds kept apart

- A failed check, download, verification, install or startup is each reported as itself.
- A cancelled download is reported as cancelled, not as a failure.
- A second check while one is running does nothing.

#### Startup check

- Before reloading, Craken records the build it expects.
- On the next launch it reports one of three things:
  - "Craken updated to …" if the new build loaded;
  - "the reload did not pick up the new version yet" if a CDN still served the old build;
  - nothing new, if the build hasn't changed.
- Every build this browser has run is listed in Version history.

### Release feed (`vite.config.ts` → `craken-release`)

- Each build gets an identity (`__CRAKEN_BUILD__`): app, version, build ID, channel and build time. The build ID is the commit SHA from Vercel, from GitHub, or from `git rev-parse`.
- The build emits `/release.json` with the same identity, plus:
  - release notes from `CHANGELOG.md`;
  - `rollout`, `withdrawn`, `security` and `expiresAt`.
- The feed is validated at build time with the same parser the app uses at runtime.
- `vercel.json` serves `release.json` with `no-cache`.
- Environment knobs: `CRAKEN_APP_ID`, `CRAKEN_CHANNEL`, `CRAKEN_ROLLOUT`, `CRAKEN_SECURITY_RELEASE=1`.

**Why the web feed is not signed.** `release.json` and the editor's code come from the same origin. Anyone who can change the feed can already change the code, so a signature would add no protection. Signatures matter where code is installed on a machine, which is the desktop app below.

### Project compatibility (`src/model/compat.ts`, `src/store/idb.ts`)

- Every project carries its format version (`DOC_VERSION`).
- **Older or unversioned project:** before it is migrated, an untouched copy goes to a separate `backups` store in IndexedDB (database version 2). Then it opens. Backups can be restored, always as a new project, or deleted, from Settings → Updates.
- **Newer project** (saved by a newer Craken): it is not opened or changed. `migrate()` refuses it everywhere, so it is never silently migrated "down".
- **Imported codebases** (Local Source Engine) are never migrated. Their files remain the source of truth.

### Verified

- Unit tests (`tests/updates.test.ts`) cover:
  - version precedence and channels;
  - every decision rule, including rollout proportions and stable cohorts;
  - feed validation and the changelog parser;
  - the full state machine, with failure kinds, cancellation, blockers and concurrent checks;
  - compatibility, and refusing newer formats;
  - the launch record.
- In a browser, against a production build served locally:
  - up to date;
  - a simulated 0.2.0 release (notice, dot, dialog with notes);
  - a reload while the server still sent the old build ("missed");
  - a real second build (offer, reload, "updated", history of both builds);
  - an unversioned project (backup, upgrade, restore as copy);
  - a format-99 project (refused, and left unchanged on disk);
  - the command-palette entry.

## Researched and verified (6 December 2026)

| Claim | Status |
| --- | --- |
| electron-builder stable is **26.18.x**; **27.0.0-alpha.16** is on the `next` tag | Verified with `npm view` |
| electron-updater stable is **6.8.11** (6.8.12 on the `v26` tag); 7.0.0-alpha.15 is on `next` | Verified with `npm view` |
| **Ed25519-signed update manifests**, `create-update-key`, bridge-release key rotation, `autoInstallEvent: "onNextLaunch"` | Documented only in the **v27 docs, bannered "not released yet"**. Not available in a stable release today. |
| `stagingPercentage` lives in `latest.yml`; changing it in a signed manifest requires re-signing (`sign-update-manifest`) | v27 docs. The docs don't say how a user's cohort is derived. |
| Windows `verifyUpdateCodeSignature` checks the installer's Authenticode publisher against `publisherName`; macOS apps must be signed to auto-update | electron-builder docs |
| Linux: electron-updater handles AppImage, deb, rpm and pacman; package signatures are not checked for AppImage, deb or pacman | v27 docs |
| Tauri updater (`@tauri-apps/plugin-updater` **2.14.1**): signatures are mandatory and "cannot be disabled"; static `latest.json` or a dynamic server; no downgrades by default; Windows install modes passive (default) / basicUi / quiet | Verified from v2.tauri.app (updated 25 November 2026) and `npm view` |
| TUF specification **1.0.37**, dated 2026-10-08; roles Root, Targets, Snapshot, Timestamp | Verified in `tuf-spec.md`. `tuf-js` 6.0.3 is the maintained JS client. |
| WebCrypto Ed25519 is Baseline since May 2025 (Chrome 137, Firefox 129, Safari 17) | caniuse / web.dev |

Sources: [electron-builder auto-update](https://www.electron.build/docs/features/auto-update), [electron-builder security](https://www.electron.build/docs/features/security), [Tauri updater](https://v2.tauri.app/plugin/updater/), [TUF specification](https://github.com/theupdateframework/specification), [Ed25519 in WebCrypto](https://caniuse.com/mdn-api_subtlecrypto_importkey_ed25519).

## Decided, not built

### Desktop updater

- **First, the shell proof of concept:** Electron versus Tauri, judged against Craken's real needs:
  - the Node-based Local Source Engine;
  - consistent rendering across platforms;
  - three.js performance.
- **Never** install both updaters, and never write our own installer or update cryptography.
- **If Electron:** use electron-builder and electron-updater.
  - On the 26.x stable line, rely on platform code signing: Authenticode with `publisherName` checks on Windows, Developer ID plus notarization on macOS.
  - Adopt signed manifests (`updateManifest`) once v27 is stable.
  - Implement a `desktop` `UpdateProvider` that maps electron-updater events onto the manager's states:
    - `update-available` → `available`;
    - `download-progress` → `downloading`;
    - `update-downloaded` → `staged`;
    - signature errors → `verification`.
- **If Tauri:** use the official updater plugin (signing is mandatory) the same way: `check()` → `available`, `download()` → `downloading`, `install()`.
- **Signing keys** stay out of the repository and out of ordinary CI logs. Each fork has its own keys and app identity.

### Also not built yet

- **Extension and Creative Library updates:** these need the extension host and a library catalogue first (see ROADMAP). Plan: a separate signed catalogue, evaluating `tuf-js`; per-item versions and pinning; never auto-installing new items; permission changes always shown.
- **Hosted services:** Craken has no backend today. Publishing talks directly to Vercel, Netlify and GitHub.
- **Release pipeline for installers:** signing, notarization, clean-VM install tests and SBOMs. This comes with the desktop shell.
- **Engine and editor version handshake:** the Local Source Engine reports its version, but the editor doesn't yet refuse an incompatible engine.
