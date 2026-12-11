# MONIX Web OS — Free-first Build Plan

## Product boundary

MONIX is a secure, installable browser workspace OS, not a replacement for a device operating system. Every security or network operation must be either real and clearly scoped, or explicitly labelled as a simulation.

## Free-first Firebase architecture

- Firebase Hosting: deploy the Vite SPA.
- Firebase Authentication: account identity and sessions.
- Cloud Firestore: profiles, settings, workspace metadata, app state and collaboration metadata.
- IndexedDB plus OPFS: local-first documents and binary files.
- PWA service worker: offline shell, queued synchronisation and installability.
- Do not use Cloud Functions or Cloud Storage in the strict no-payment phase; both require a Blaze billing account. Do not ship provider/API secrets to the browser.

## Release sequence

1. Establish contracts: data model, app manifest, capability permissions, Firestore rules and local persistence adapters.
2. In parallel: authentication, window/session manager, VFS/file explorer, and PWA/accessibility.
3. Integrate the shared OS services and migrate existing Supabase/browser-local implementations.
4. Add a safe app SDK, useful terminal commands, honest telemetry and collaboration.
5. Validate with emulator security-rules tests, unit tests, browser E2E tests, offline checks and a production build.

## Temporary bootstrap credential

For development only, show username `monish` and password `2005` in the custom boot/login UI. Firebase email/password authentication requires at least six characters, so this exact four-character password cannot be a production Firebase password. Before any public deployment, replace it with an actual Firebase account and a strong credential.

## Parallel-work rule

Each implementation chat works in its own worktree/branch, owns only the files named in its prompt, avoids formatting unrelated code, runs its stated checks, and reports changed files, tests and integration assumptions. Merge the foundation contract before starting dependent work.
