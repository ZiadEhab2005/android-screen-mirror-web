import { AdbReverseNotSupportedError } from "@yume-chan/adb";
import type { AdbServerClient } from "@yume-chan/adb";
import {
  MaybeConsumable,
  PushReadableStream,
} from "@yume-chan/stream-extra";
import type { AbortSignal as AdbAbortSignal } from "@yume-chan/stream-extra";

const DEFAULT_ADB_SERVER_WEBSOCKET_URL =
  "ws://127.0.0.1:35791/adb-server";
const ADB_SERVER_PROTOCOL = "android-screen-mirror-adb-v1";
const MAX_BUFFERED_BYTES = 1024 * 1024;
const CONNECT_TIMEOUT_MS = 8_000;

function socketError(): Error {
  return new Error(
    "Could not reach the local wireless bridge. Start it with `npm run wireless:bridge` and allow this site to access the local network.",
  );
}

async function waitForSocketOpen(
  socket: WebSocket,
  signal?: AdbAbortSignal,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      socket.removeEventListener("open", onOpen);
      socket.removeEventListener("error", onError);
      socket.removeEventListener("close", onClose);
      signal?.removeEventListener("abort", onAbort);
    };
    const onOpen = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(socketError());
    };
    const onClose = () => {
      cleanup();
      reject(socketError());
    };
    const onAbort = () => {
      cleanup();
      socket.close();
      reject(new DOMException("ADB connection was cancelled.", "AbortError"));
    };
    const timer = window.setTimeout(() => {
      cleanup();
      socket.close();
      reject(new Error("The local wireless bridge did not respond in time."));
    }, CONNECT_TIMEOUT_MS);

    if (signal?.aborted) {
      onAbort();
      return;
    }
    socket.addEventListener("open", onOpen, { once: true });
    socket.addEventListener("error", onError, { once: true });
    socket.addEventListener("close", onClose, { once: true });
    signal?.addEventListener("abort", onAbort);
  });
}

async function waitForSendCapacity(socket: WebSocket): Promise<void> {
  while (socket.bufferedAmount > MAX_BUFFERED_BYTES) {
    if (socket.readyState !== WebSocket.OPEN) throw socketError();
    await new Promise((resolve) => window.setTimeout(resolve, 8));
  }
  if (socket.readyState !== WebSocket.OPEN) throw socketError();
}

/** Adapts a local WebSocket byte stream to ya-webadb's ADB Server connector. */
export function createWebSocketAdbServerConnector(
  url = DEFAULT_ADB_SERVER_WEBSOCKET_URL,
): AdbServerClient.ServerConnector {
  return {
    async connect(options = {}) {
      const socket = new WebSocket(url, ADB_SERVER_PROTOCOL);
      socket.binaryType = "arraybuffer";

      let resolveClosed!: (value: undefined) => void;
      const closed = new Promise<undefined>((resolve) => {
        resolveClosed = () => resolve(undefined);
      });

      const readable = new PushReadableStream<Uint8Array>((controller) => {
        socket.addEventListener("message", (event: MessageEvent<unknown>) => {
          if (!(event.data instanceof ArrayBuffer)) {
            socket.close(1003, "ADB server sent a non-binary frame.");
            controller.error(new Error("ADB server sent a non-binary frame."));
            return;
          }
          void controller.enqueue(new Uint8Array(event.data)).then((accepted) => {
            if (!accepted) socket.close();
          }).catch(() => {
            socket.close();
          });
        });
        socket.addEventListener("error", () => {
          controller.error(socketError());
        });
        socket.addEventListener("close", () => {
          try {
            controller.close();
          } catch {
            // The stream may already be errored by the socket error handler.
          }
          resolveClosed(undefined);
        });
      });

      try {
        await waitForSocketOpen(socket, options.signal);
      } catch (error) {
        socket.close();
        throw error;
      }

      const writable = new MaybeConsumable.WritableStream<Uint8Array>({
        async write(chunk) {
          await waitForSendCapacity(socket);
          socket.send(chunk);
        },
        close() {
          socket.close();
        },
        abort() {
          socket.close();
        },
      });

      return {
        readable,
        writable,
        get closed() {
          return closed;
        },
        close() {
          socket.close();
        },
      } satisfies AdbServerClient.ServerConnection;
    },
    addReverseTunnel() {
      throw new AdbReverseNotSupportedError();
    },
    removeReverseTunnel() {},
    clearReverseTunnels() {},
  };
}
