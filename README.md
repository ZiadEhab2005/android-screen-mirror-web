# Android Screen Mirror

Android Screen Mirror lets you preview and control an Android phone from a
Chromium-family browser on your PC. The hosted page connects directly to the
phone over USB with WebUSB, ADB, and scrcpy; it does not need an Android app, a
PC-side ADB server, an account, or a relay service.

**Live site:** <https://ziadehab2005.github.io/android-screen-mirror-web/>

After the page loads, screen video and control messages stay between the browser
and the USB-connected phone. GitHub hosts the public website and its source; it
does not receive your phone screen through this app.

## Requirements

- Desktop Chromium browser with WebUSB and WebCodecs, such as Brave, Chrome, or
  Edge. Firefox and Safari do not provide the required WebUSB support.
- Android phone with **Developer options → USB debugging** enabled.
- A data-capable USB cable, and an unlocked phone to approve the first ADB
  authorization prompt.
- On Ubuntu, browser access can depend on your USB device permissions. If the
  phone does not appear in the browser chooser, install the Android USB rules
  and reconnect it:

  ```bash
  sudo apt update && sudo apt install android-sdk-platform-tools-common
  ```

## Connect and control

1. Enable **Developer options** and **USB debugging** in Android settings.
2. Close Android Studio, `adb`, scrcpy, or another browser tab if it is already
   using the phone's USB connection.
3. Connect the phone to this PC, unlock it, and open the live site in Brave,
   Chrome, or Edge.
4. Choose **Connect USB** and select your phone in the browser's device chooser.
5. Approve **Allow USB debugging?** on the phone. You can choose **Always allow
   from this computer** to avoid repeating the prompt for this browser profile.
6. Use the live screen to click, touch, and type. The controls and navigation
   dock provide Android back/home/recents, clipboard, rotation, and other
   actions. Press **Esc** to leave mouse pointer lock.

USB debugging gives this PC ADB access to your phone. Disconnect when finished
and turn USB debugging off in Android settings if you do not need it enabled.
Only connect devices you own or are authorized to manage.

## Troubleshooting

- **No device in the chooser:** confirm USB debugging is enabled, unlock the
  phone, use a data cable, reconnect it, and check Linux USB permissions.
- **USB interface is busy:** close native ADB/scrcpy/Android Studio and other
  browser tabs using the device, then reconnect in the app.
- **The browser has no USB option:** use a current Chromium-family desktop
  browser and open the site over HTTPS.
- **A video area is black:** Android does not allow screen capture of some
  protected content.

## Local development

Requires Node.js 24.18 or newer and npm:

```bash
npm install
npm run typecheck
npm run build:static
```

The static site is written to `dist-static/`. GitHub Pages serves the built
files from the `gh-pages` branch; source changes on `main` need a new static
build and publish to update the live site.

## Source and licenses

This app adapts the browser-only WebUSB/ADB/scrcpy client from
[OpenDroid Remote](https://github.com/hihumanzone/opendroid_remote), available
under the MIT License. It uses [ya-webadb](https://github.com/yume-chan/ya-webadb)
(MIT) and the bundled [scrcpy](https://github.com/Genymobile/scrcpy) server
(Apache-2.0). Their license notices are retained in this repository; see
[LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
