# Wireless Android Screen Mirroring Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add cable-free Android 11+ mirroring and control through the existing hosted UI and a loopback-only PC bridge.

**Architecture:** A local Node process uses the installed `adb` server to pair/connect over Wi-Fi and relays ADB Server protocol bytes over a localhost WebSocket. The browser adapts that WebSocket to the existing `AdbServerClient` and sends the resulting `Adb` through the current scrcpy/session lifecycle.

**Tech Stack:** TypeScript, React, existing `@yume-chan/adb` and scrcpy packages, Node.js, `ws`, GitHub Pages.

**Spec:** `docs/superpowers/specs/2026-11-28-wireless-android-screen-mirroring-design.md`

## Global Constraints

- Android 11+ Wireless debugging; PC and phone on the same Wi-Fi; no USB setup step.
- ADB pairing and transport crypto remain owned by the PC's official ADB server.
- The local bridge binds only `127.0.0.1`, allows only the production site origin and localhost development origin, and accepts only validated pairing/connect RPCs plus ADB byte streams.
- Use the existing scrcpy session and input code; keep USB mode working.
- Do not save or log the temporary six-digit pairing code.
- Do not add or run tests unless the user asks; run typecheck, static build, and syntax checks.
- Publish the updated static bundle to GitHub Pages after source verification.

## Review Focus

- Invalid or non-private host/ports/code must be rejected before invoking `adb` — validate at the bridge boundary.
- Missing bridge, denied Local Network Access, or incompatible browser must show a useful recoverable UI error — handle in the WebSocket bridge client and pairing dialog.
- ADB pair/connect failure must not be reported as a live mirror — handle before creating the ADB transport.
- A wireless disconnect must close its ADB session without touching USB sessions — implement in the wireless transport and shared manager.
- Scrcpy reverse-tunnel setup must fall back to ADB forward — connector throws `AdbReverseNotSupportedError` and existing scrcpy client handles fallback.

---

### Task 1: Build the local wireless ADB bridge

**Files:**
- Create: `scripts/wireless-bridge.mjs`
- Modify: `package.json`

**Interfaces:**
- Control WebSocket `ws://127.0.0.1:35791/control`, subprotocol `android-screen-mirror-control-v1`.
- ADB WebSocket `ws://127.0.0.1:35791/adb-server`, subprotocol `android-screen-mirror-adb-v1`.
- Pair RPC: `{ type: "pair-and-connect", host: string, pairingPort: number, pairingCode: string, connectPort: number }`; reconnect RPC: `{ type: "connect", host: string, connectPort: number }`; disconnect RPC: `{ type: "disconnect", serial: string }`. Success returns `{ type: "connected", serial: string }`.

- [x] Add pinned `ws@8.21.0` and `wireless:bridge` npm script.
- [x] Implement host/Host/Origin checks and loopback-only listener; permit only RFC1918 IPv4 addresses, integer ports 1–65535, and six-digit pairing codes.
- [x] Start or reuse `adb` server without killing it. Execute only fixed `adb pair`/`adb connect`/`adb disconnect` operations with argument arrays and no shell; do not log pairing code.
- [x] Relay binary WebSocket stream to `127.0.0.1:5037` with compression disabled, connection/payload caps, and symmetric close/error handling.
- [x] Verify `node --check scripts/wireless-bridge.mjs`; launch helper and confirm it binds only loopback and its health endpoint responds.

### Task 2: Add browser-side ADB Server transport

**Files:**
- Create: `src/adb/WebSocketAdbServerConnector.ts`
- Create: `src/adb/WirelessBridgeClient.ts`

**Interfaces:**
- `createWebSocketAdbServerConnector(url?: string): AdbServerClient.ServerConnector`.
- `connectWirelesslyOverBridge(input: ConnectWirelesslyInput): Promise<string>` pairs when a code is supplied, otherwise reconnects an already paired phone; `disconnectWirelesslyOverBridge(serial)` disconnects that validated endpoint.

- [x] Adapt browser WebSocket binary frames to `AdbServerClient.ServerConnection` readable/writable streams with abort/close handling and buffered-send backpressure.
- [x] Reject unsupported reverse tunnels with `AdbReverseNotSupportedError` to let the existing scrcpy client use ADB forward.
- [x] Implement typed pair/connect/disconnect RPC and user-facing errors for a stopped helper, denied local-network access, timeout, and ADB pairing failure.
- [x] Run `npm run typecheck`.

### Task 3: Combine USB and wireless connection lifecycles

**Files:**
- Create: `src/adb/WirelessAdbTransport.ts`
- Create: `src/adb/CombinedAdbTransport.ts`
- Modify: `src/adb/WebUsbAdbTransport.ts`
- Modify: `src/core/types.ts`
- Modify: `src/App.tsx`

**Interfaces:**
- Connected device includes `transportType: "usb" | "wireless"`; `usbDevice` is present only for USB.
- Combined manager preserves the current `AdbTransportSnapshot` API and adds `connectWirelessly(input)` plus wireless device listing.

- [x] Create wireless `Adb` with `AdbServerClient.createAdb({ serial })` only after bridge pair/connect succeeds; disconnect that exact wireless endpoint when the user disconnects.
- [x] Merge device snapshots while preserving separate connection ownership; disconnect wireless ADB without closing USB device handles, and vice versa.
- [x] Route the combined manager through the existing active-device/session path; ensure disconnected ADB transports update state and cleanup correctly.
- [x] Run `npm run typecheck`.

### Task 4: Add the wireless connection UI and setup guidance

**Files:**
- Create: `src/ui/WirelessConnectDialog.tsx`
- Modify: `src/ui/ConnectionChrome.tsx`
- Modify: `src/App.tsx`
- Modify: `README.md`
- Modify: `docs/COMPATIBILITY.md`
- Modify: `docs/ARCHITECTURE.md`

- [x] Add a separate **Connect Wi-Fi** action and form for LAN IPv4 and ADB connect port, with optional first-time pairing port/code; keep USB action available.
- [x] Show the exact phone settings location and the one-time browser Local Network Access prompt, plus a recoverable helper-not-running state.
- [x] Document Android 11+, same Wi-Fi, local helper launch, reconnect without a new code, ADB host key ownership, and how to disable Wireless debugging afterward.
- [x] Run `npm run typecheck`, `npm run build:static`, and `node --check scripts/wireless-bridge.mjs`.

### Task 5: Publish the wireless-enabled site

**Files:** public GitHub repository `ZiadEhab2005/android-screen-mirror-web`

- [x] Review source diff and publish set for secrets/config; confirm the helper never logs/saves the pairing code and binds only loopback. A read-only implementation review found and fixed wireless reconnect routing, in-flight pairing cancellation, stdin EPIPE handling, and the pair/connect timeout mismatch.
- [ ] Push source to `main`, build static site, publish output to `gh-pages`, and wait for Pages status `built`.
- [ ] Confirm live URL returns HTTP 200 and open it in the default PC browser.
