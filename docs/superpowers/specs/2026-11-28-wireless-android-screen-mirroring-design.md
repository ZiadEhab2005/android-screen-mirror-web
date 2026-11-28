# Wireless Android Screen Mirroring

## Intent

Let the existing GitHub Pages app preview and control an Android phone over Wi-Fi, without a USB cable. The user should keep the current scrcpy video, touch, keyboard, and navigation controls.

## Goals

- Support Android 11+ Wireless debugging pairing with the phone and PC on the same Wi-Fi.
- Reuse the current ADB and scrcpy session rather than building another screen streaming protocol.
- Keep the hosted page static; add a small PC-side bridge to the already installed `adb` server.
- Make the bridge listen on loopback only, allow only the app origin, validate phone address/port/code inputs, and never save or log the temporary pairing code.
- Keep USB mode working as it does today.

## Non-goals

- Support Android versions without Wireless debugging, classic `adb tcpip` that needs an initial USB setup, or an Android companion APK.
- Relay screen or control data through GitHub or another cloud service.
- Expose the PC's ADB server to the LAN.

## Constraints

- The existing app uses WebUSB for ADB discovery and has no network bridge.
- Browser JavaScript cannot open arbitrary TCP sockets. A hosted page connecting to a local WebSocket bridge may prompt for Local Network Access.
- Android's Wireless debugging requires a one-time pairing code and same-network PC/phone connection. The PC ADB server owns the paired key.
- The existing page is deployed from a static GitHub Pages branch. Its source remains MIT licensed.
- The PC has `adb` installed at `/usr/bin/adb`; no new system package is needed in this environment.
- Do not add or run tests unless the user asks. Verify with typecheck, static build, syntax checks, and focused manual checks instead.

## Approaches

1. **Browser-only ADB over Wi-Fi — rejected.** Browser APIs do not provide raw TCP sockets, so the static page cannot connect directly to the phone's ADB service.
2. **Keep the current UI and add a local PC bridge — selected.** A small Node process accepts tightly scoped WebSockets on `127.0.0.1`, asks the installed ADB server to pair/connect, and relays ADB Server protocol bytes. The page uses the existing `@yume-chan/adb` server transport and existing scrcpy session. This avoids an Android APK and preserves the hosted UI.
3. **Replace this app with a native desktop or Android companion — rejected.** This adds a second full UI or a phone APK and would discard more of the working app than the bridge approach.

## Reuse report

**Task:** Add USB-free Android 11+ wireless mirroring and control to the hosted web app.

**Internal reuse:** `ScrcpySession` consumes an `Adb` connection and owns streaming/control; `@yume-chan/adb` already exports `AdbServerClient`, `AdbServerTransport`, and the `ServerConnector` interface; the existing UI and profile/input system are transport independent once given a connected `Adb`.

**External candidates:**

- [Tango Desktop Bridge](https://github.com/tango-adb/bridge-rs) — MIT, maintained Rust tray bridge for ADB Server over WebSocket. Its generic bridge pattern is useful, but its Rust/GTK desktop packaging and Tango-specific launch flow do not fit this small Node-based helper.
- [Android Device Manager](https://github.com/trexx/android-device-manager) — recent Rust WebSocket proxy with ADB-server pairing and scrcpy support; no declared license, so no source code will be reused.
- [ScrcpyDeck](https://github.com/sakku116/scrcpy-deck) — MIT, supports Android 11+ pairing without USB, but it is a separate Windows desktop app and does not fit this Ubuntu web app.
- [ws-scrcpy-web](https://github.com/bilbospocketses/ws-scrcpy-web) — active Node/WebSocket/scrcpy app under GPL-3.0; direct integration would change the current MIT licensing and replace the existing UI.

**Chosen strategy:** ADAPT the existing app and `@yume-chan/adb`; implement a narrow local WebSocket bridge and an ADB Server connector. No third-party application source will be copied.

**Risks:** The user must run the local bridge and grant the browser's local-network permission. ADB debugging grants this PC elevated control of the phone; the bridge must stay on loopback and the phone should be paired only on a trusted Wi-Fi network.

## Behavior

- Add a **Connect wirelessly** flow with fields for the phone's LAN IPv4 address, Wireless debugging pairing port/code, and active ADB connect port.
- Pair once with the temporary pairing code; later reconnect with the phone IP and current ADB connect port, without re-entering a code. Disconnecting from the app also runs `adb disconnect` for that one private IPv4 endpoint.
- Pair/connect/disconnect commands are sent only to the local bridge. The bridge invokes fixed `adb pair`, `adb connect`, and `adb disconnect` argument arrays, never a shell string.
- The local bridge accepts only the production app origin (plus localhost for development), binds only `127.0.0.1`, limits payloads/connections, and exposes only validated pairing/connect/disconnect RPCs plus raw ADB-server forwarding.
- A WebSocket `ServerConnector` adapts the local relay to `AdbServerClient`; reverse tunnels report `AdbReverseNotSupportedError` so the existing scrcpy client selects its supported ADB-forward fallback.
- The returned `Adb` connection flows through the same device/session lifecycle as USB.
- Pairing code is held only in memory for one pairing request; the phone's paired ADB key remains in the PC ADB server's normal key store.

## Acceptance

- A user on Android 11+ can pair and connect with no USB cable, then see the live screen and use the existing input controls.
- USB remains available and the current UI can hold either transport through a shared session lifecycle.
- The bridge rejects non-app browser origins, non-loopback Host headers, invalid/non-private IPv4 addresses, invalid ports, and non-six-digit codes; it does not accept arbitrary ADB commands or remote TCP destinations.
- `npm run typecheck`, `npm run build:static`, and `node --check scripts/wireless-bridge.mjs` pass. Tests are not run unless requested.
