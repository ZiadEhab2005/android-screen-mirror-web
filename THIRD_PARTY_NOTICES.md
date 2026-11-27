# Third-party notices

Android Screen Mirror adapts the browser-only Android remote-control client
from [OpenDroid Remote](https://github.com/hihumanzone/opendroid_remote). The
upstream project is MIT-licensed; its copyright and license terms are retained
in [LICENSE](LICENSE).

| Project | Packages/assets | License |
| --- | --- | --- |
| [OpenDroid Remote](https://github.com/hihumanzone/opendroid_remote) | WebUSB/ADB/scrcpy application foundation | MIT |
| [ya-webadb](https://github.com/yume-chan/ya-webadb) | ADB transport, credential store, scrcpy protocol/client, stream helpers, WebCodecs decoder | MIT |
| [scrcpy](https://github.com/Genymobile/scrcpy) | Bundled `scrcpy-server-v3.3.3` | Apache License 2.0 |
| [React](https://github.com/facebook/react) | UI runtime | MIT |

The scrcpy server license is copied to `public/vendor/SCRCPY-LICENSE.txt`. Its
pinned SHA-256 digest is recorded in `public/vendor/SCRCPY-SHA256.txt` and
verified in the browser before the server is sent to Android.

Development and build dependencies remain governed by their respective
licenses. Their declared versions are listed in `package.json`.
