import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { createConnection, isIP } from "node:net";
import { createWebSocketStream, WebSocketServer } from "ws";

const HOST = "127.0.0.1";
const PORT = 35791;
const ADB_HOST = "127.0.0.1";
const ADB_PORT = 5037;
const ADB = process.env.ANDROID_SCREEN_MIRROR_ADB_PATH || "adb";
const CONTROL_PROTOCOL = "android-screen-mirror-control-v1";
const ADB_PROTOCOL = "android-screen-mirror-adb-v1";
const MAX_CONNECTIONS = 8;
const MAX_CONTROL_BYTES = 4096;
const MAX_ADB_BYTES = 8 * 1024 * 1024;
const ADB_TIMEOUT_MS = 30_000;
const ALLOWED_ORIGINS = new Set([
  "https://ziadehab2005.github.io",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
]);
const ALLOWED_HOSTS = new Set([`${HOST}:${PORT}`, `localhost:${PORT}`]);

function isPrivateIpv4(host) {
  if (typeof host !== "string" || isIP(host) !== 4) return false;
  const [first, second] = host.split(".").map(Number);
  return (
    first === 10 ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168)
  );
}

function parsePort(value, name) {
  if (!Number.isInteger(value) || value < 1 || value > 65_535) {
    throw new Error(`${name} must be a port from 1 to 65535.`);
  }
  return value;
}

function runAdb(args, { input = "", timeoutMs = ADB_TIMEOUT_MS } = {}) {
  return new Promise((resolve, reject) => {
    const childEnv = {
      ...process.env,
      ADB_SERVER_SOCKET: `tcp:${ADB_HOST}:${ADB_PORT}`,
      ANDROID_ADB_SERVER_PORT: String(ADB_PORT),
    };
    delete childEnv.ADB_SERVER_PORT;
    const child = spawn(ADB, args, {
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
      env: childEnv,
    });
    const output = [];
    let outputBytes = 0;
    let settled = false;
    let stdinError;
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish(new Error("ADB command timed out. Check the phone and try again."));
    }, timeoutMs);

    function finish(error, result) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve(result);
    }

    function collect(chunk) {
      if (outputBytes >= 8192) return;
      const remaining = 8192 - outputBytes;
      const safeChunk = chunk.subarray(0, remaining);
      output.push(safeChunk);
      outputBytes += safeChunk.length;
    }

    child.stdout.on("data", collect);
    child.stderr.on("data", collect);
    child.stdin.on("error", (error) => {
      // ADB may exit before consuming the one-time pairing code from stdin.
      stdinError = error;
    });
    child.on("error", (error) => {
      finish(
        new Error(
          error.code === "ENOENT"
            ? "ADB was not found. Install Android Platform Tools and restart the bridge."
            : "Could not start ADB.",
        ),
      );
    });
    child.on("close", (code) => {
      const text = Buffer.concat(output).toString("utf8").trim();
      if (code === 0) {
        finish(undefined, text);
      } else {
        finish(
          new Error(
            text ||
              (stdinError
                ? "ADB closed its input before completing the command."
                : `ADB command failed (${code ?? "stopped"}).`),
          ),
        );
      }
    });

    child.stdin.end(input);
  });
}

function sendJson(socket, value) {
  if (socket.readyState === socket.OPEN) {
    socket.send(JSON.stringify(value));
  }
}

async function pairAndConnect(message) {
  const { host, pairingPort, pairingCode, connectPort } = message;
  if (!isPrivateIpv4(host)) {
    throw new Error("Enter the phone's private IPv4 address on your Wi-Fi network.");
  }
  const parsedPairingPort = parsePort(pairingPort, "Pairing port");
  const parsedConnectPort = parsePort(connectPort, "ADB connect port");
  if (parsedPairingPort === ADB_PORT || parsedConnectPort === ADB_PORT) {
    throw new Error("The phone ports cannot be the PC ADB server port.");
  }
  if (typeof pairingCode !== "string" || !/^\d{6}$/.test(pairingCode)) {
    throw new Error("The pairing code must contain exactly six digits.");
  }

  await runAdb(["pair", `${host}:${parsedPairingPort}`], {
    input: `${pairingCode}\n`,
  });
  return await connectDevice(host, parsedConnectPort);
}

async function connectDevice(host, connectPort) {
  if (!isPrivateIpv4(host)) {
    throw new Error("Enter the phone's private IPv4 address on your Wi-Fi network.");
  }
  const parsedConnectPort = parsePort(connectPort, "ADB connect port");
  if (parsedConnectPort === ADB_PORT) {
    throw new Error("The phone port cannot be the PC ADB server port.");
  }
  await runAdb(["connect", `${host}:${parsedConnectPort}`]);
  return `${host}:${parsedConnectPort}`;
}

async function disconnectDevice(serial) {
  if (typeof serial !== "string") {
    throw new Error("Choose a valid wireless Android device.");
  }
  const separator = serial.lastIndexOf(":");
  const host = serial.slice(0, separator);
  const portText = serial.slice(separator + 1);
  if (separator < 0 || !/^\d+$/.test(portText) || !isPrivateIpv4(host)) {
    throw new Error("Choose a valid private wireless Android device.");
  }
  const port = parsePort(Number(portText), "ADB connect port");
  if (port === ADB_PORT) {
    throw new Error("The device port cannot be the PC ADB server port.");
  }
  await runAdb(["disconnect", `${host}:${port}`]);
  return serial;
}

async function startAdbServer() {
  try {
    await runAdb(["start-server"]);
  } catch (error) {
    if (error instanceof Error && error.message.includes("ADB was not found")) {
      throw error;
    }
    throw new Error(
      `Could not start or reach the local ADB server: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

const server = createServer((request, response) => {
  if (!ALLOWED_HOSTS.has(request.headers.host?.toLowerCase() || "")) {
    response.writeHead(403).end("Forbidden");
    return;
  }
  if (request.method === "GET" && request.url === "/health") {
    response.writeHead(200, { "content-type": "application/json" });
    response.end('{"status":"ready"}');
    return;
  }
  response.writeHead(404).end("Not found");
});

const webSockets = new WebSocketServer({
  noServer: true,
  perMessageDeflate: false,
  maxPayload: MAX_ADB_BYTES,
  clientTracking: true,
  handleProtocols(protocols) {
    if (protocols.has(CONTROL_PROTOCOL)) return CONTROL_PROTOCOL;
    if (protocols.has(ADB_PROTOCOL)) return ADB_PROTOCOL;
    return false;
  },
});

server.on("upgrade", (request, socket, head) => {
  let requestUrl;
  try {
    requestUrl = new URL(request.url || "/", `http://${HOST}:${PORT}`);
  } catch {
    socket.write("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
    socket.destroy();
    return;
  }
  const origin = request.headers.origin;
  const protocolHeader = request.headers["sec-websocket-protocol"] || "";
  const protocols = new Set(
    protocolHeader
      .split(",")
      .map((protocol) => protocol.trim())
      .filter(Boolean),
  );
  const isControl =
    requestUrl.pathname === "/control" && protocols.has(CONTROL_PROTOCOL);
  const isAdb =
    requestUrl.pathname === "/adb-server" && protocols.has(ADB_PROTOCOL);

  if (
    !ALLOWED_HOSTS.has(request.headers.host?.toLowerCase() || "") ||
    typeof origin !== "string" ||
    !ALLOWED_ORIGINS.has(origin) ||
    (!isControl && !isAdb)
  ) {
    socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
    socket.destroy();
    return;
  }
  if (webSockets.clients.size >= MAX_CONNECTIONS) {
    socket.write("HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n");
    socket.destroy();
    return;
  }

  const expectedProtocol = isControl ? CONTROL_PROTOCOL : ADB_PROTOCOL;
  webSockets.handleUpgrade(request, socket, head, (webSocket) => {
    webSockets.emit(
      "connection",
      webSocket,
      request,
      isControl ? "control" : "adb",
      expectedProtocol,
    );
  });
});

webSockets.on("connection", (webSocket, _request, kind, _protocol) => {
  if (kind === "control") {
    let requestHandled = false;
    webSocket.on("message", (data, isBinary) => {
      if (requestHandled || isBinary || data.length > MAX_CONTROL_BYTES) {
        webSocket.close(1003, "Expected a small JSON request.");
        return;
      }
      requestHandled = true;
      void (async () => {
        let pairingCode = "";
        try {
          const message = JSON.parse(data.toString("utf8"));
          if (message?.type === "pair-and-connect") {
            pairingCode =
              typeof message.pairingCode === "string" ? message.pairingCode : "";
            const serial = await pairAndConnect(message);
            sendJson(webSocket, { type: "connected", serial });
            webSocket.close(1000, "Connected");
          } else if (message?.type === "connect") {
            const serial = await connectDevice(message.host, message.connectPort);
            sendJson(webSocket, { type: "connected", serial });
            webSocket.close(1000, "Connected");
          } else if (message?.type === "disconnect") {
            const serial = await disconnectDevice(message.serial);
            sendJson(webSocket, { type: "disconnected", serial });
            webSocket.close(1000, "Disconnected");
          } else {
            throw new Error("Unsupported bridge request.");
          }
        } catch (error) {
          const message =
            error instanceof Error ? error.message : "Wireless pairing failed.";
          sendJson(webSocket, {
            type: "error",
            message: pairingCode ? message.split(pairingCode).join("[hidden]") : message,
          });
          webSocket.close(1011, "Pairing failed");
        }
      })();
    });
    return;
  }

  const tcp = createConnection({ host: ADB_HOST, port: ADB_PORT });
  const webSocketStream = createWebSocketStream(webSocket, {
    highWaterMark: 256 * 1024,
  });
  let connected = false;
  tcp.once("connect", () => {
    connected = true;
    tcp.pipe(webSocketStream).pipe(tcp);
  });
  tcp.on("error", () => {
    if (webSocket.readyState === webSocket.OPEN) {
      webSocket.close(1011, "Local ADB server is unavailable.");
    }
  });
  tcp.on("close", () => {
    if (webSocket.readyState === webSocket.OPEN) webSocket.close();
  });
  webSocket.on("message", (_data, isBinary) => {
    if (!isBinary) webSocket.close(1003, "ADB transport requires binary frames.");
  });
  webSocket.on("close", () => {
    if (connected) tcp.end();
    else tcp.destroy();
    webSocketStream.destroy();
  });
  webSocket.on("error", () => {
    tcp.destroy();
    webSocketStream.destroy();
  });
});

await startAdbServer();
server.listen(PORT, HOST, () => {
  console.log(`Android Screen Mirror wireless bridge listening on ${HOST}:${PORT}`);
  console.log(`Health: http://${HOST}:${PORT}/health`);
  console.log("Stop with Ctrl+C. The ADB server stays available to other local tools.");
});

function shutdown() {
  for (const client of webSockets.clients) client.close(1001, "Bridge stopping");
  webSockets.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
