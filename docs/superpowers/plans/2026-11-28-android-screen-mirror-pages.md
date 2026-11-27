# Android Screen Mirror Pages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebrand the browser-only Android controller and publish it as a GitHub Pages site.

**Architecture:** Keep the adapted WebUSB/ADB/scrcpy client and its static Vite target. Build `dist-static/` with Node 24, publish its contents on the `gh-pages` branch, and configure branch-based GitHub Pages.

**Tech Stack:** TypeScript, React, Vite, WebUSB, ADB, scrcpy, WebCodecs, npm, GitHub Actions, GitHub Pages.

**Spec:** `docs/superpowers/specs/2026-11-28-android-screen-mirror-pages-design.md`

## Global Constraints

- GitHub Pages is static; the Android transport must stay in the user's desktop browser.
- Use HTTPS and a Chromium-family desktop browser with WebUSB/WebCodecs.
- Preserve upstream and third-party license notices.
- Do not add or run tests.
- Do not publish secrets, local environment files, or build artifacts.

## Review Focus

- Project subpath hosting: all built URLs and service-worker assets must resolve under `/android-screen-mirror-web/`.
- Browser identity: title, manifest, icon labels, and visible brand must consistently say Android Screen Mirror.
- Origin storage: ADB keys, settings, and profiles must use app-specific names to avoid collisions with other Pages projects under the same GitHub Pages origin.
- Service-worker cache cleanup: preserve other Pages projects' caches on the shared account origin by deleting only obsolete Android Screen Mirror cache names.
- Deployment integrity: publish only the static output from `dist-static/` and keep source files on `main`.
- Publication hygiene: no credential or local-only file is staged in the public repository.

---

### Task 1: Rebrand and document the browser app

**Files:**
- Modify: `index.html`, `app/layout.tsx`, `src/ui/ConnectionChrome.tsx`, `public/manifest.json`, `public/manifest.webmanifest`, `public/sw.js`
- Modify: `src/adb/StableAdbCredentialStore.ts`, `src/adb/WebUsbAdbTransport.ts`, `src/settings/AppSettings.ts`, `src/profiles/ProfileRepository.ts`, `src/App.tsx`
- Modify: `README.md`, `THIRD_PARTY_NOTICES.md`
- Modify: current docs and existing brand/PWA/ADB identity assertions under `docs/` and `tests/`
- Create: `docs/superpowers/specs/2026-11-28-android-screen-mirror-pages-design.md`

- [x] Set visible metadata and header text to Android Screen Mirror.
- [x] Use app-specific names for persisted browser state, ADB identity, and service-worker cache.
- [x] Explain Chromium/WebUSB, Android USB debugging, control setup, and public-site behavior in the README and current docs.
- [x] Update existing assertions for the app's new brand and storage identity; do not run the test suite.
- [x] Preserve OpenDroid Remote, ya-webadb, scrcpy, and React attribution/license notices.

**Verification:** inspect all changed identity strings and parse both manifests as JSON.

### Task 2: Build the static Pages artifact

**Files:**
- Modify: `package.json`, `README.md`
- Create: `public/.nojekyll`

- [x] Add the static-only build script so Pages does not build the unrelated server target.
- [x] Keep the deployable build limited to `dist-static/` and include `.nojekyll` in that output.
- [x] Run typecheck and static build with Node 24; inspect the final artifact for relative URLs.

**Verification:** `npm run typecheck` and `npm run build:static` succeed; the output contains relative URLs and `.nojekyll`.

### Task 3: Publish and open the live site

**Files:** public GitHub repository `ZiadEhab2005/android-screen-mirror-web`

- [ ] Scan the publish set for secrets, local config, and generated output.
- [ ] Push source to `main`, push the static artifact to `gh-pages`, and configure GitHub Pages to serve `gh-pages`.
- [ ] Wait for the Pages deployment to complete and confirm the site responds at the project URL.
- [ ] Open the live URL in the PC browser.

**Verification:** Pages reports the `gh-pages` deployment, the endpoint is reachable, and the browser opens the live page.
