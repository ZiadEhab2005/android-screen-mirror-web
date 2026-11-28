import { AdbServerClient } from "@yume-chan/adb";
import type { Adb } from "@yume-chan/adb";

import type {
  ConnectionPhase,
  DeviceDescriptor,
} from "../core/types";
import type { Diagnostics } from "../debug/Diagnostics";
import {
  connectWirelesslyOverBridge,
  disconnectWirelesslyOverBridge,
  type ConnectWirelesslyInput,
} from "./WirelessBridgeClient";
import { createWebSocketAdbServerConnector } from "./WebSocketAdbServerConnector";
import type {
  AdbTransportSnapshot,
  ConnectedAdbDevice,
  PendingAdbDevice,
} from "./WebUsbAdbTransport";
import { createDeviceDescriptor, mergeDeviceDescriptors } from "./deviceIdentity";

const INITIAL_SNAPSHOT: AdbTransportSnapshot = {
  phase: "idle",
  devices: [],
  connected: [],
  pending: [],
  chooserOpen: false,
};

type SnapshotListener = (snapshot: AdbTransportSnapshot) => void;

function serialParts(serial: string): { host: string; port: number } | undefined {
  const match = /^(10(?:\.\d{1,3}){3}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}|192\.168(?:\.\d{1,3}){2}):(\d{1,5})$/.exec(serial);
  if (!match) return undefined;
  const octets = match[1].split(".").map(Number);
  if (octets.some((octet) => octet < 0 || octet > 255)) return undefined;
  const port = Number(match[2]);
  if (port < 1 || port > 65_535 || port === 5037) return undefined;
  return { host: match[1], port };
}

function descriptorFromSerial(
  serial: string,
  model?: string,
  name?: string,
): DeviceDescriptor {
  return createDeviceDescriptor({
    serial,
    model,
    name: name || model || "Wireless Android device",
    transportType: "wireless",
  });
}

/** Uses the PC ADB server for wireless pairing and device transports. */
export class WirelessAdbTransport {
  readonly #diagnostics: Diagnostics;
  readonly #listeners = new Set<SnapshotListener>();
  readonly #knownDevices = new Map<string, DeviceDescriptor>();
  readonly #connections = new Map<string, ConnectedAdbDevice>();
  readonly #pending = new Map<string, PendingAdbDevice>();
  readonly #wirelessSetupPromises = new Map<string, Promise<ConnectedAdbDevice>>();
  readonly #connectionPromises = new Map<string, Promise<ConnectedAdbDevice>>();
  readonly #attempts = new Map<string, number>();
  readonly #disconnecting = new Set<string>();
  #client: AdbServerClient | undefined;
  #snapshot = INITIAL_SNAPSHOT;
  #discovering = false;
  #error: string | undefined;
  #errorSerial: string | undefined;

  constructor(diagnostics: Diagnostics) {
    this.#diagnostics = diagnostics;
  }

  get snapshot(): AdbTransportSnapshot {
    return this.#snapshot;
  }

  get connected(): readonly ConnectedAdbDevice[] {
    return [...this.#connections.values()];
  }

  get(serial: string): ConnectedAdbDevice | undefined {
    return this.#connections.get(serial);
  }

  subscribe(listener: SnapshotListener): () => void {
    this.#listeners.add(listener);
    listener(this.#snapshot);
    return () => this.#listeners.delete(listener);
  }

  async listAuthorizedDevices(): Promise<readonly DeviceDescriptor[]> {
    this.#discovering = true;
    this.#clearError();
    this.#emit();
    try {
      const devices = await this.#adbServer().getDevices();
      for (const device of devices) {
        if (device.state !== "device" || !serialParts(device.serial)) continue;
        this.#knownDevices.set(
          device.serial,
          descriptorFromSerial(device.serial, device.model, device.device),
        );
      }
      const knownSerials = new Set(
        devices
          .filter((device) => device.state === "device")
          .map((device) => device.serial),
      );
      for (const serial of this.#knownDevices.keys()) {
        if (!knownSerials.has(serial) && !this.#connections.has(serial)) {
          this.#knownDevices.delete(serial);
        }
      }
      this.#diagnostics.info(
        "adb",
        "wireless-device-list",
        `Found ${this.#knownDevices.size} wireless ADB device(s).`,
      );
      this.#emit();
      return this.#snapshot.devices;
    } catch (error) {
      this.#setError(this.#errorText(error));
      throw error;
    } finally {
      this.#discovering = false;
      this.#emit();
    }
  }

  async connectWirelessly(
    input: ConnectWirelesslyInput,
  ): Promise<ConnectedAdbDevice> {
    const serial = `${input.host}:${input.connectPort}`;
    if (!serialParts(serial)) {
      throw new Error("Enter a private Wi-Fi IPv4 address and valid ADB port.");
    }
    const existing = this.#connections.get(serial);
    if (existing) return existing;
    const inFlight = this.#wirelessSetupPromises.get(serial);
    if (inFlight) return inFlight;

    const promise = this.#connectWirelesslyInternal(input, serial).finally(() => {
      if (this.#wirelessSetupPromises.get(serial) === promise) {
        this.#wirelessSetupPromises.delete(serial);
      }
      this.#emit();
    });
    this.#wirelessSetupPromises.set(serial, promise);
    return promise;
  }

  async #connectWirelesslyInternal(
    input: ConnectWirelesslyInput,
    serial: string,
  ): Promise<ConnectedAdbDevice> {
    const attempt = (this.#attempts.get(serial) ?? 0) + 1;
    this.#attempts.set(serial, attempt);
    const descriptor = descriptorFromSerial(serial);
    const startedAt = Date.now();
    this.#pending.set(serial, { descriptor, stage: "connecting", startedAt });
    this.#clearError();
    this.#emit();
    try {
      const connectedSerial = await connectWirelesslyOverBridge(input);
      if (!serialParts(connectedSerial) || connectedSerial !== serial) {
        throw new Error("The local ADB bridge returned an invalid device address.");
      }
      if (this.#attempts.get(serial) !== attempt) {
        try {
          await disconnectWirelesslyOverBridge(connectedSerial);
        } catch (error) {
          this.#diagnostics.warn(
            "adb",
            "wireless-cancel-cleanup",
            "Cancelled wireless pairing could not be disconnected automatically.",
            error,
          );
        }
        throw new Error("Wireless connection was cancelled.");
      }
      this.#knownDevices.set(serial, descriptor);
      this.#emit();
      return await this.#connect(serial);
    } catch (error) {
      if (this.#attempts.get(serial) === attempt) {
        this.#pending.delete(serial);
        this.#setError(this.#errorText(error), serial);
      }
      throw error;
    }
  }

  async connectAuthorized(serial: string): Promise<ConnectedAdbDevice> {
    if (!serialParts(serial)) {
      throw new Error("Choose an authorized wireless Android device.");
    }
    return this.#connect(serial);
  }

  async reconnect(serial: string): Promise<ConnectedAdbDevice> {
    const endpoint = serialParts(serial);
    if (!endpoint) {
      throw new Error("Choose an authorized wireless Android device.");
    }
    await connectWirelesslyOverBridge({
      host: endpoint.host,
      connectPort: endpoint.port,
    });
    return this.#connect(serial);
  }

  cancel(serial: string): void {
    this.#attempts.set(serial, (this.#attempts.get(serial) ?? 0) + 1);
    this.#pending.delete(serial);
    this.#emit();
  }

  async disconnect(serial: string): Promise<void> {
    const current = this.#connections.get(serial);
    this.cancel(serial);
    if (!current) return;

    this.#disconnecting.add(serial);
    this.#connections.delete(serial);
    this.#emit();
    let bridgeError: unknown;
    try {
      await disconnectWirelesslyOverBridge(serial);
    } catch (error) {
      bridgeError = error;
    }
    try {
      await current.adb.close();
    } catch (error) {
      this.#diagnostics.warn(
        "adb",
        "wireless-disconnect-cleanup",
        "Wireless ADB transport was already closed during cleanup.",
        error,
      );
    } finally {
      this.#disconnecting.delete(serial);
      this.#diagnostics.info(
        "adb",
        "wireless-disconnected",
        `Disconnected ${current.descriptor.label}.`,
      );
      this.#emit();
    }
    if (bridgeError) throw bridgeError;
  }

  async disconnectAll(): Promise<void> {
    const serials = new Set([
      ...this.#connections.keys(),
      ...this.#pending.keys(),
    ]);
    await Promise.all([...serials].map((serial) => this.disconnect(serial)));
  }

  async #connect(serial: string): Promise<ConnectedAdbDevice> {
    const existing = this.#connections.get(serial);
    if (existing) return existing;
    const inFlight = this.#connectionPromises.get(serial);
    if (inFlight) return inFlight;

    const promise = this.#connectInternal(serial).finally(() => {
      if (this.#connectionPromises.get(serial) === promise) {
        this.#connectionPromises.delete(serial);
      }
      this.#emit();
    });
    this.#connectionPromises.set(serial, promise);
    return promise;
  }

  async #connectInternal(serial: string): Promise<ConnectedAdbDevice> {
    const descriptor =
      this.#knownDevices.get(serial) ?? descriptorFromSerial(serial);
    const attempt = (this.#attempts.get(serial) ?? 0) + 1;
    this.#attempts.set(serial, attempt);
    this.#pending.set(serial, {
      descriptor,
      stage: "connecting",
      startedAt: Date.now(),
    });
    this.#clearError(serial);
    this.#emit();
    let adb: Adb | undefined;
    try {
      const server = this.#adbServer();
      const device = (await server.getDevices()).find(
        (candidate) => candidate.serial === serial && candidate.state === "device",
      );
      if (!device) {
        throw new Error(
          "Phone is not connected to ADB. Confirm Wireless debugging is on and the PC and phone use the same Wi-Fi.",
        );
      }
      adb = await server.createAdb({ serial });
      if (this.#attempts.get(serial) !== attempt) {
        await adb.close();
        throw new Error("Wireless connection was cancelled.");
      }
      const connectedDescriptor = descriptorFromSerial(
        serial,
        adb.banner.model || adb.banner.product,
        adb.banner.device,
      );
      const connected: ConnectedAdbDevice = {
        adb,
        transportType: "wireless",
        descriptor: connectedDescriptor,
      };
      const duplicate = this.#connections.get(serial);
      if (duplicate && duplicate.adb !== adb) {
        await adb.close();
        throw new Error(
          `Wireless ADB reported duplicate serial ${serial}; refusing to replace an existing connection.`,
        );
      }
      this.#connections.set(serial, connected);
      this.#knownDevices.set(serial, connectedDescriptor);
      this.#pending.delete(serial);
      this.#clearError(serial);
      this.#emit();
      this.#diagnostics.info(
        "adb",
        "wireless-connected",
        `ADB connected to ${connectedDescriptor.label} over Wi-Fi.`,
      );
      void adb.disconnected.then(
        () => this.#handleDisconnect(serial, adb),
        (error) => this.#handleDisconnect(serial, adb, error),
      );
      return connected;
    } catch (error) {
      if (this.#attempts.get(serial) === attempt) {
        this.#pending.delete(serial);
      }
      this.#setError(this.#errorText(error), serial);
      throw error;
    }
  }

  #handleDisconnect(serial: string, adb?: Adb, error?: unknown): void {
    if (!adb || this.#connections.get(serial)?.adb !== adb) return;
    const current = this.#connections.get(serial);
    this.#connections.delete(serial);
    const message = error ? this.#errorText(error) : "Wireless device disconnected.";
    this.#diagnostics.warn(
      "adb",
      "wireless-transport-disconnected",
      `${current?.descriptor.label ?? serial} disconnected from wireless ADB.`,
      error,
    );
    this.#setError(message, serial);
  }

  #adbServer(): AdbServerClient {
    this.#client ??= new AdbServerClient(createWebSocketAdbServerConnector());
    return this.#client;
  }

  #errorText(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }

  #clearError(serial?: string): void {
    if (serial && this.#errorSerial && this.#errorSerial !== serial) return;
    this.#error = undefined;
    this.#errorSerial = undefined;
  }

  #setError(message: string, serial?: string): void {
    this.#error = message;
    this.#errorSerial = serial;
    this.#emit();
  }

  #phase(): ConnectionPhase {
    if (this.#discovering) return "discovering";
    if (this.#pending.size > 0) return "connecting";
    if (this.#disconnecting.size > 0) return "disconnecting";
    if (this.#connections.size > 0) return "connected";
    if (this.#error) return "error";
    return "idle";
  }

  #emit(): void {
    const connected = [...this.#connections.values()].map(
      (connection) => connection.descriptor,
    );
    this.#snapshot = {
      phase: this.#phase(),
      devices: mergeDeviceDescriptors(
        [...this.#knownDevices.values()],
        connected,
      ),
      connected: mergeDeviceDescriptors(connected),
      pending: [...this.#pending.values()].sort(
        (left, right) => left.startedAt - right.startedAt,
      ),
      chooserOpen: false,
      error: this.#error,
      errorSerial: this.#errorSerial,
    };
    for (const listener of this.#listeners) listener(this.#snapshot);
  }
}
