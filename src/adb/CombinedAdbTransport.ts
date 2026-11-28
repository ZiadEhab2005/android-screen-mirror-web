import type { ConnectionPhase, DeviceDescriptor } from "../core/types";
import type { Diagnostics } from "../debug/Diagnostics";
import type { ConnectWirelesslyInput } from "./WirelessBridgeClient";
import { WirelessAdbTransport } from "./WirelessAdbTransport";
import {
  type AdbTransportSnapshot,
  type ConnectedAdbDevice,
  WebUsbAdbTransport,
} from "./WebUsbAdbTransport";
import { mergeDeviceDescriptors } from "./deviceIdentity";

const INITIAL_SNAPSHOT: AdbTransportSnapshot = {
  phase: "idle",
  devices: [],
  connected: [],
  pending: [],
  chooserOpen: false,
};

type SnapshotListener = (snapshot: AdbTransportSnapshot) => void;

/** Presents USB and wireless ADB connections through one app-facing lifecycle. */
export class CombinedAdbTransport {
  readonly #usb: WebUsbAdbTransport;
  readonly #wireless: WirelessAdbTransport;
  readonly #listeners = new Set<SnapshotListener>();
  #snapshot = INITIAL_SNAPSHOT;

  constructor(diagnostics: Diagnostics) {
    this.#usb = new WebUsbAdbTransport(diagnostics);
    this.#wireless = new WirelessAdbTransport(diagnostics);
    this.#usb.subscribe(() => this.#emit());
    this.#wireless.subscribe(() => this.#emit());
    this.#emit();
  }

  get supported(): boolean {
    return this.#usb.supported || typeof WebSocket !== "undefined";
  }

  get snapshot(): AdbTransportSnapshot {
    return this.#snapshot;
  }

  get connected(): readonly ConnectedAdbDevice[] {
    return [...this.#usb.connected, ...this.#wireless.connected];
  }

  get(serial: string): ConnectedAdbDevice | undefined {
    return this.#usb.get(serial) ?? this.#wireless.get(serial);
  }

  subscribe(listener: SnapshotListener): () => void {
    this.#listeners.add(listener);
    listener(this.#snapshot);
    return () => this.#listeners.delete(listener);
  }

  configureReconnect(enabled: boolean): void {
    this.#usb.configureReconnect(enabled);
  }

  async startTrackingDevices(): Promise<readonly DeviceDescriptor[]> {
    await this.#usb.startTrackingDevices();
    return this.#snapshot.devices;
  }

  stopTrackingDevices(): void {
    this.#usb.stopTrackingDevices();
  }

  async listAuthorizedDevices(): Promise<readonly DeviceDescriptor[]> {
    await this.#usb.listAuthorizedDevices();
    return this.#snapshot.devices;
  }

  async listWirelessDevices(): Promise<readonly DeviceDescriptor[]> {
    await this.#wireless.listAuthorizedDevices();
    return this.#snapshot.devices.filter(
      (device) => device.transportType === "wireless",
    );
  }

  requestAndConnect(): Promise<ConnectedAdbDevice | undefined> {
    return this.#usb.requestAndConnect();
  }

  async connectAuthorized(serial: string): Promise<ConnectedAdbDevice> {
    const descriptor = this.#snapshot.devices.find(
      (device) => device.serial === serial,
    );
    if (descriptor?.transportType === "wireless") {
      return this.#wireless.connectAuthorized(serial);
    }
    if (this.#usb.snapshot.devices.some((device) => device.serial === serial)) {
      return this.#usb.connectAuthorized(serial);
    }
    return this.#wireless.connectAuthorized(serial);
  }

  async reconnect(serial: string): Promise<ConnectedAdbDevice> {
    const descriptor = this.#snapshot.devices.find(
      (device) => device.serial === serial,
    );
    if (descriptor?.transportType === "wireless") {
      return this.#wireless.reconnect(serial);
    }
    if (this.#usb.snapshot.devices.some((device) => device.serial === serial)) {
      return this.#usb.reconnect(serial);
    }
    return this.#wireless.reconnect(serial);
  }

  connectWirelessly(input: ConnectWirelesslyInput): Promise<ConnectedAdbDevice> {
    return this.#wireless.connectWirelessly(input);
  }

  cancel(serial: string): void {
    this.#usb.cancel(serial);
    this.#wireless.cancel(serial);
  }

  async disconnect(serial: string): Promise<void> {
    const connected = this.get(serial);
    if (connected?.transportType === "wireless") {
      await this.#wireless.disconnect(serial);
      return;
    }
    if (connected?.transportType === "usb") {
      await this.#usb.disconnect(serial);
      return;
    }
    if (this.#usb.snapshot.devices.some((device) => device.serial === serial)) {
      await this.#usb.disconnect(serial);
      return;
    }
    await this.#wireless.disconnect(serial);
  }

  async disconnectAll(): Promise<void> {
    await Promise.all([this.#usb.disconnectAll(), this.#wireless.disconnectAll()]);
  }

  #emit(): void {
    const usb = this.#usb.snapshot;
    const wireless = this.#wireless.snapshot;
    const connected = [...this.#usb.connected, ...this.#wireless.connected];
    const connectedDescriptors = connected.map((device) => device.descriptor);
    const pending = [...usb.pending, ...wireless.pending].sort(
      (left, right) => left.startedAt - right.startedAt,
    );
    const phase: ConnectionPhase =
      usb.chooserOpen || usb.phase === "discovering" || wireless.phase === "discovering"
        ? "discovering"
        : pending.some((item) => item.stage === "authorizing")
          ? "authorizing"
          : pending.some((item) => item.stage === "reconnecting")
            ? "reconnecting"
            : pending.length > 0
              ? "connecting"
              : usb.phase === "disconnecting" || wireless.phase === "disconnecting"
                ? "disconnecting"
                : connected.length > 0
                  ? "connected"
                  : usb.error || wireless.error
                    ? "error"
                    : "idle";
    this.#snapshot = {
      phase,
      devices: mergeDeviceDescriptors(usb.devices, wireless.devices),
      connected: mergeDeviceDescriptors(connectedDescriptors),
      pending,
      chooserOpen: usb.chooserOpen,
      error: wireless.error ?? usb.error,
      errorSerial: wireless.errorSerial ?? usb.errorSerial,
    };
    for (const listener of this.#listeners) listener(this.#snapshot);
  }
}
