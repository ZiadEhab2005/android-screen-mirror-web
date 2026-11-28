# Android Screen Mirror

Android Screen Mirror is a local-only web app for previewing and controlling an
Android phone from a Chromium-family browser on your PC. It supports direct USB
with WebUSB and wireless ADB through a small local PC bridge. It does not need
an Android app, account, or cloud relay.

The app runs at `http://127.0.0.1:4173`; it is not hosted as a public website.
GitHub contains the source code only. The phone screen stays in this PC's
browser. The wireless bridge also stays on this PC and binds only to loopback.

## Requirements

- Desktop Chromium browser with WebCodecs, such as Brave, Chrome, or Edge.
  WebUSB is optional for the direct USB mode.
- Android phone with **Developer options** enabled.
- For USB: **USB debugging**, a data-capable cable, and an unlocked phone to
  approve first-time ADB authorization.
- For wireless: Android 11 or newer, **Wireless debugging**, the PC and phone
  on the same Wi-Fi network, Node.js 24.18 or newer, and Android Platform Tools
  (`adb`) installed on the PC.
- On Ubuntu, browser access can depend on your USB device permissions. If the
  phone does not appear in the browser chooser, install the Android USB rules
  and reconnect it:

  ```bash
  sudo apt update && sudo apt install android-sdk-platform-tools-common
  ```

## Connect and control

### Wireless, no USB cable

1. On the PC, clone this repository, install its dependencies, and start the
   local app in a terminal:

   ```bash
   git clone https://github.com/ZiadEhab2005/android-screen-mirror-web.git
   cd android-screen-mirror-web
   npm install
   npm run local:static
   ```

   Keep it running. In a second terminal in the repository, start
   `npm run wireless:bridge`. On Ubuntu, install ADB with
   `sudo apt install adb` if `adb` is missing.
2. On the phone, open **Developer options → Wireless debugging** and turn it
   on. Confirm the phone and PC are on the same Wi-Fi network.
3. Open `http://127.0.0.1:4173` and choose **Connect Wi-Fi**. If Brave asks to
   let the site access the local network, allow it so the page can reach the
   bridge on this PC.
4. For the first connection, on the phone choose **Pair device with pairing
   code**. Enter its pairing port and six-digit code in the page, along with
   the phone's IP address and the separate ADB port shown on the main Wireless
   debugging screen. The code is temporary and is not saved.
5. Later, enter the current phone IP and ADB port and leave the pairing fields
   blank. Wireless debugging can choose new ports after it is toggled off and
   on, so use the values currently shown on the phone.

The PC's ADB server owns the pairing key. The bridge only accepts requests from
the hosted app or the local development page, exposes no LAN listener, and
supports pair, connect, and disconnect operations. Disconnect in the app when
finished; turn Wireless debugging off on the phone if you do not need it.

### USB

1. Enable **Developer options** and **USB debugging** in Android settings.
2. Close Android Studio, `adb`, scrcpy, or another browser tab if it is already
   using the phone's USB connection.
3. Connect the phone to this PC, unlock it, and open `http://127.0.0.1:4173` in
   Brave, Chrome, or Edge.
4. Choose **Connect USB** and select your phone in the browser's device chooser.
5. Approve **Allow USB debugging?** on the phone. You can choose **Always allow
   from this computer** to avoid repeating the prompt for this browser profile.
6. Use the live screen to click, touch, and type. The controls and navigation
   dock provide Android back/home/recents, clipboard, rotation, and other
   actions. Press **Esc** to leave mouse pointer lock.

New installs start with the **Low latency** stream preset (1280-pixel maximum,
4 Mbps, 60 fps, hardware decoding preferred, and a 30 ms audio buffer). Change
the preset in **Stream** settings if you prefer higher resolution. The default
mouse mode uses raw UHID input when the phone supports it; touchscreen tap and
drag remain available as a compatibility mode.

USB debugging gives this PC ADB access to your phone. Disconnect when finished
and turn USB debugging off in Android settings if you do not need it enabled.
Only connect devices you own or are authorized to manage.

## Troubleshooting

- **No device in the chooser:** confirm USB debugging is enabled, unlock the
  phone, use a data cable, reconnect it, and check Linux USB permissions.
- **USB interface is busy:** close native ADB/scrcpy/Android Studio and other
  browser tabs using the device, then reconnect in the app.
- **The browser has no USB option:** use **Connect Wi-Fi** instead. USB needs a
  current Chromium-family desktop browser over HTTPS or localhost.
- **Wireless bridge unavailable:** keep `npm run wireless:bridge` running and
  allow the browser's local-network permission for the local page.
- **Wireless connection fails:** confirm both devices are on the same Wi-Fi,
  Wireless debugging is on, the phone IP and ADB port are current, and pairing
  fields are both filled or both blank. Pair again if the phone removed the
  PC from its paired-device list.
- **A video area is black:** Android does not allow screen capture of some
  protected content.

## Local development

Requires Node.js 24.18 or newer and npm. From the repository directory, run:

```bash
npm install
npm run local:static
```

This builds the app and starts a local-only server at
`http://127.0.0.1:4173`. Keep the terminal open while using the app; press
`Ctrl+C` to stop it. The server binds to loopback and is not reachable from
other computers on your network or the internet.

## Source and licenses

This app adapts the browser ADB/scrcpy client from
[OpenDroid Remote](https://github.com/hihumanzone/opendroid_remote), available
under the MIT License. It uses [ya-webadb](https://github.com/yume-chan/ya-webadb)
(MIT) and the bundled [scrcpy](https://github.com/Genymobile/scrcpy) server
(Apache-2.0). Their license notices are retained in this repository; see
[LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
