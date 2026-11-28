export interface ConnectWirelesslyInput {
  host: string;
  connectPort: number;
  pairingPort?: number;
  pairingCode?: string;
}

type BridgeReply =
  | { type: "connected"; serial: string }
  | { type: "disconnected"; serial: string }
  | { type: "error"; message: string };

const CONTROL_URL = "ws://127.0.0.1:35791/control";
const CONTROL_PROTOCOL = "android-screen-mirror-control-v1";
// The bridge allows up to 30 seconds for each of `adb pair` and `adb connect`.
const CONTROL_TIMEOUT_MS = 75_000;

/** Pairs on first use when a code is present, or reconnects a paired device. */
export async function connectWirelesslyOverBridge(
  input: ConnectWirelesslyInput,
): Promise<string> {
  const pairingCode = input.pairingCode?.trim() || "";
  const request = pairingCode
    ? {
        type: "pair-and-connect",
        ...input,
        pairingCode,
      }
    : {
        type: "connect",
        host: input.host,
        connectPort: input.connectPort,
      };
  const reply = await requestBridge(request);
  if (reply.type !== "connected") {
    throw new Error("The local wireless bridge returned an invalid response.");
  }
  return reply.serial;
}

export async function disconnectWirelesslyOverBridge(
  serial: string,
): Promise<void> {
  const reply = await requestBridge({ type: "disconnect", serial });
  if (reply.type !== "disconnected") {
    throw new Error("The local wireless bridge returned an invalid response.");
  }
}

function requestBridge(
  request: Record<string, unknown>,
): Promise<BridgeReply> {
  return new Promise((resolve, reject) => {
    let socket: WebSocket;
    try {
      socket = new WebSocket(CONTROL_URL, CONTROL_PROTOCOL);
    } catch {
      reject(bridgeUnavailable());
      return;
    }

    let settled = false;
    let sent = false;
    const timer = window.setTimeout(() => {
      finish(new Error("Wireless ADB timed out. Check the phone and try again."));
      socket.close();
    }, CONTROL_TIMEOUT_MS);

    function finish(error?: Error, reply?: BridgeReply) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.removeEventListener("open", onOpen);
      socket.removeEventListener("message", onMessage);
      socket.removeEventListener("error", onError);
      socket.removeEventListener("close", onClose);
      if (error) reject(error);
      else if (reply) resolve(reply);
      else reject(bridgeUnavailable());
    }

    function onOpen() {
      if (sent) return;
      sent = true;
      socket.send(JSON.stringify(request));
    }

    function onMessage(event: MessageEvent<unknown>) {
      if (typeof event.data !== "string") {
        finish(new Error("The local wireless bridge returned an invalid response."));
        socket.close();
        return;
      }
      let reply: BridgeReply;
      try {
        reply = JSON.parse(event.data) as BridgeReply;
      } catch {
        finish(new Error("The local wireless bridge returned an invalid response."));
        socket.close();
        return;
      }
      if (reply.type === "error" && typeof reply.message === "string") {
        finish(new Error(reply.message));
        socket.close();
      } else if (
        (reply.type === "connected" || reply.type === "disconnected") &&
        typeof reply.serial === "string"
      ) {
        finish(undefined, reply);
        socket.close();
      }
    }

    function onError() {
      finish(bridgeUnavailable());
      socket.close();
    }

    function onClose() {
      if (!settled) finish(bridgeUnavailable());
    }

    socket.addEventListener("open", onOpen);
    socket.addEventListener("message", onMessage);
    socket.addEventListener("error", onError);
    socket.addEventListener("close", onClose);
  });
}

function bridgeUnavailable(): Error {
  return new Error(
    "Wireless bridge unavailable. Start it in the app folder with `npm run wireless:bridge`, then allow the browser's local-network prompt.",
  );
}
