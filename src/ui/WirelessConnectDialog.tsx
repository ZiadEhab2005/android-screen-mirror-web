import { useEffect, useState, type FormEvent } from "react";
import type { ConnectWirelesslyInput } from "../adb/WirelessBridgeClient";
import { IconClose, IconWifi } from "./icons/UiIcons";

const SAVED_DEVICE_KEY = "android-screen-mirror-wireless-device-v1";

interface SavedDevice {
  host?: string;
  connectPort?: number;
}

function readSavedDevice(): SavedDevice {
  try {
    const saved = localStorage.getItem(SAVED_DEVICE_KEY);
    if (!saved) return {};
    const parsed = JSON.parse(saved) as SavedDevice;
    return {
      host: typeof parsed.host === "string" ? parsed.host : "",
      connectPort:
        typeof parsed.connectPort === "number" ? parsed.connectPort : undefined,
    };
  } catch {
    return {};
  }
}

export interface WirelessConnectDialogProps {
  onClose(): void;
  onConnect(input: ConnectWirelesslyInput): Promise<string | undefined>;
}

export function WirelessConnectDialog({
  onClose,
  onConnect,
}: WirelessConnectDialogProps) {
  const [saved] = useState(readSavedDevice);
  const [host, setHost] = useState(saved.host ?? "");
  const [connectPort, setConnectPort] = useState(
    saved.connectPort ? String(saved.connectPort) : "",
  );
  const [pairingPort, setPairingPort] = useState("");
  const [pairingCode, setPairingCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [busy, onClose]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(undefined);
    const trimmedCode = pairingCode.trim();
    const trimmedPairingPort = pairingPort.trim();
    if (Boolean(trimmedCode) !== Boolean(trimmedPairingPort)) {
      setError("For first-time pairing, enter both the pairing port and six-digit code.");
      return;
    }
    if (trimmedCode && !/^\d{6}$/.test(trimmedCode)) {
      setError("The pairing code must contain six digits.");
      return;
    }

    setBusy(true);
    try {
      const message = await onConnect({
        host: host.trim(),
        connectPort: Number(connectPort),
        ...(trimmedPairingPort
          ? { pairingPort: Number(trimmedPairingPort) }
          : {}),
        ...(trimmedCode ? { pairingCode: trimmedCode } : {}),
      });
      if (message) {
        setError(message);
        return;
      }
      try {
        localStorage.setItem(
          SAVED_DEVICE_KEY,
          JSON.stringify({ host: host.trim(), connectPort: Number(connectPort) }),
        );
      } catch {
        // Remembering the non-secret address is optional.
      }
      onClose();
    } finally {
      setBusy(false);
      setPairingCode("");
    }
  }

  return (
    <div
      className="wireless-dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <section
        className="wireless-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="wireless-dialog-title"
        aria-describedby="wireless-dialog-help"
      >
        <header className="wireless-dialog-header">
          <div className="wireless-dialog-heading">
            <span className="wireless-dialog-icon"><IconWifi size={20} /></span>
            <div>
              <h2 id="wireless-dialog-title">Connect over Wi-Fi</h2>
              <p>Android 11 or newer · same Wi-Fi network</p>
            </div>
          </div>
          <button
            type="button"
            className="icon-button subtle"
            aria-label="Close wireless connection"
            disabled={busy}
            onClick={onClose}
          >
            <IconClose size={18} />
          </button>
        </header>

        <div className="wireless-dialog-help" id="wireless-dialog-help">
          <ol>
            <li>On your phone, open <strong>Developer options → Wireless debugging</strong> and turn it on.</li>
            <li>On this PC, run <code>npm run wireless:bridge</code> in the app folder. Allow the browser’s local-network access prompt.</li>
            <li>Use the phone’s IP address and <strong>ADB port</strong> from the Wireless debugging screen below.</li>
          </ol>
          <p>First time? Choose <strong>Pair device with pairing code</strong> on your phone and enter that temporary port and six-digit code. Later, leave those two fields blank to reconnect.</p>
        </div>

        <form className="wireless-dialog-form" onSubmit={(event) => void submit(event)}>
          <div className="field-grid two">
            <label className="field">
              <span>Phone IP address</span>
              <input
                required
                inputMode="decimal"
                autoComplete="off"
                placeholder="192.168.1.25"
                value={host}
                onChange={(event) => setHost(event.target.value)}
              />
            </label>
            <label className="field">
              <span>ADB port</span>
              <input
                required
                type="number"
                min="1"
                max="65535"
                placeholder="Shown on Wireless debugging screen"
                value={connectPort}
                onChange={(event) => setConnectPort(event.target.value)}
              />
            </label>
          </div>
          <div className="field-grid two">
            <label className="field">
              <span>Pairing port <small>(first time only)</small></span>
              <input
                type="number"
                min="1"
                max="65535"
                placeholder="From Pair device with code"
                value={pairingPort}
                onChange={(event) => setPairingPort(event.target.value)}
              />
            </label>
            <label className="field">
              <span>Six-digit pairing code <small>(first time only)</small></span>
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                pattern="[0-9]{6}"
                placeholder="123456"
                value={pairingCode}
                onChange={(event) => setPairingCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              />
            </label>
          </div>

          {error ? <p className="wireless-dialog-error" role="alert">{error}</p> : null}

          <footer className="wireless-dialog-actions">
            <button type="button" className="button subtle" disabled={busy} onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="button primary" disabled={busy}>
              <IconWifi size={17} />
              {busy ? "Connecting…" : "Connect phone"}
            </button>
          </footer>
        </form>
      </section>
    </div>
  );
}
