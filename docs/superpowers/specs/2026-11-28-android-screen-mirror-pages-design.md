# Android Screen Mirror Pages Design

## Intent

Publish a browser app that runs on a desktop PC to preview and control an Android
phone over USB. Keep screen traffic between the browser and the phone after the
site assets load; do not add an account, relay, or Android companion app.

## Goals

- Deploy a static web app to `https://ziadehab2005.github.io/android-screen-mirror-web/`.
- Support screen preview and keyboard, mouse, touch, and clipboard control from a Chromium-family desktop browser.
- Give the app its own visible name and browser storage identity.
- Retain and clearly credit all upstream and third-party licenses.

## Constraints and non-goals

- GitHub Pages serves static files and cannot run the local ADB service required by the existing Ubuntu desktop/local-web apps.
- The hosted app must use WebUSB, ADB, scrcpy, and WebCodecs directly in a supported desktop browser over HTTPS.
- Android USB debugging and an on-phone ADB authorization are required. The browser must request device access through its normal chooser.
- No mobile-host support, wireless pairing, new relay, custom domain, or server backend is in scope.
- Automatic deployment on every source push is out of scope for this initial publish; Pages serves a built static artifact from `gh-pages`.
- Do not add or run tests; run typecheck/build and verify the published deployment instead.

## Approaches

1. **Adapt the existing local Scry web app.** Rejected because its ADB service must run on the PC and its browser client depends on that service; GitHub Pages cannot supply it.
2. **Build a new WebUSB/scrcpy client from scratch.** Rejected because the transport, authorization, streaming, decoder, and control code are substantial and already solved by a maintained MIT-licensed browser app.
3. **Adapt OpenDroid Remote for this Pages app.** Chosen because it already provides browser-only WebUSB/ADB/scrcpy, WebCodecs, and a relative-URL static build suitable for GitHub Pages. The site branding, storage namespace, docs, and workflow are the custom delta.

## Reuse report

- Internal reuse: the existing Ubuntu desktop app and local browser app both depend on a PC-side ADB service. Neither is self-contained on GitHub Pages.
- External foundation: [`hihumanzone/opendroid_remote`](https://github.com/hihumanzone/opendroid_remote), TypeScript, MIT, active as of 2026-11-02; inspected its README, MIT license, third-party notices, static Vite config, GitHub Pages workflow, dependency manifest, and runtime network calls.
- Strategy: **ADAPT**. Keep upstream transport/control and notices; customize the public app identity and Pages build/deploy path.
- Risk: WebUSB is supported only in secure contexts and a limited set of browsers; Android still requires USB debugging and user authorization.

## Design calls

- Use GitHub Pages from the `gh-pages` branch, with the static Vite output copied to the branch root.
- Build with Node 24. A temporary official Node 24 binary is used for this first publish because the local system Node is 22.
- Publish from a public GitHub repository so Pages is available on GitHub Free; the site itself is public.
- Brand the app “Android Screen Mirror”; give it unique IndexedDB/localStorage and service-worker cache names.
- Preserve MIT and third-party license files and identify the OpenDroid Remote and scrcpy/ya-webadb foundations in the README.
