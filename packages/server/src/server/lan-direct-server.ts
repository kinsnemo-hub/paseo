import { createServer, type IncomingMessage } from "node:http";
import { isIPv4 } from "node:net";
import { networkInterfaces } from "node:os";
import { parseHostPort } from "@getpaseo/protocol/daemon-endpoints";
import { MAX_RELAY_WEBSOCKET_MESSAGE_BYTES } from "@getpaseo/protocol/websocket-message-limit";
import type { Logger } from "pino";
import { WebSocketServer, type WebSocket } from "ws";

function ipv4Number(ip: string): number {
  return ip.split(".").reduce((value, part) => (value << 8) | Number(part), 0);
}

function isPrivateIPv4(ip: string): boolean {
  if (!isIPv4(ip)) return false;
  const [first, second] = ip.split(".").map(Number);
  return (
    first === 10 ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168)
  );
}

interface LanDirectServerOptions {
  listen: string;
  interfaceName?: string;
  logger: Logger;
  attach: (socket: WebSocket) => Promise<void>;
  onEndpointChanged: () => void;
}

export async function startLanDirectServer(input: LanDirectServerOptions) {
  const { host, port } = parseHostPort(input.listen);
  if (!input.interfaceName) return bindLanDirectServer(input, host, port);

  const interfaceName = input.interfaceName;
  let listener: Awaited<ReturnType<typeof bindLanDirectServer>> | null = null;
  let pending: Promise<void> | null = null;
  let stopped = false;
  let lastError: string | null = null;

  async function refresh() {
    const previous = listener?.endpoint ?? null;
    const addresses = (networkInterfaces()[interfaceName] ?? []).filter(
      (address) => address.family === "IPv4" && !address.internal && isPrivateIPv4(address.address),
    );
    if (addresses.some((address) => `${address.address}:${port}` === previous)) return;

    const oldListener = listener;
    listener = null;
    await oldListener?.stop();
    if (stopped) return;

    // Keep an existing bind while its address is valid. The configured host is only a preference.
    const address = addresses.find((entry) => entry.address === host) ?? addresses[0];
    if (address) {
      try {
        listener = await bindLanDirectServer(input, address.address, port);
        lastError = null;
      } catch (error) {
        const message = String(error);
        if (message !== lastError) {
          input.logger.warn({ err: error, interfaceName }, "LAN direct listener will retry");
          lastError = message;
        }
      }
    }
    if (!stopped && previous !== (listener?.endpoint ?? null)) input.onEndpointChanged();
  }

  await refresh();
  const timer = setInterval(() => {
    pending ??= refresh().finally(() => (pending = null));
  }, 5_000).unref();
  return {
    get endpoint() {
      return listener?.endpoint ?? null;
    },
    async stop() {
      stopped = true;
      clearInterval(timer);
      await pending;
      await listener?.stop();
      listener = null;
    },
  };
}

async function bindLanDirectServer(input: LanDirectServerOptions, host: string, port: number) {
  const findInterface = () => {
    const interfaces = networkInterfaces();
    const addresses = input.interfaceName
      ? (interfaces[input.interfaceName] ?? [])
      : Object.values(interfaces).flat();
    return addresses.find(
      (address) => address?.family === "IPv4" && address.address === host && !address.internal,
    );
  };
  if (!isPrivateIPv4(host) || !findInterface()) {
    throw new Error("LAN direct requires a private IPv4 address assigned to this PC");
  }

  const endpoint = `${host}:${port}`;
  const http = createServer((_request, response) => response.writeHead(404).end());
  const wss = new WebSocketServer({
    server: http,
    path: "/ws",
    maxPayload: MAX_RELAY_WEBSOCKET_MESSAGE_BYTES,
    verifyClient: ({ req }: { req: IncomingMessage }) => {
      const origin = req.headers.origin;
      const remote = req.socket.remoteAddress;
      const local = findInterface();
      if (!remote || !local || !isPrivateIPv4(remote)) return false;
      if (origin && origin !== `http://${endpoint}`) return false;
      const mask = ipv4Number(local.netmask);
      return (
        req.headers.host === endpoint &&
        mask !== 0 &&
        wss.clients.size < 32 &&
        (ipv4Number(remote) & mask) === (ipv4Number(host) & mask)
      );
    },
  });
  wss.on("connection", (socket) => {
    void input.attach(socket).catch((error) => {
      input.logger.warn({ err: error }, "Failed to attach LAN direct socket");
      socket.terminate();
    });
  });
  await new Promise<void>((resolve, reject) => {
    // ws forwards errors from the HTTP server, including failures to bind a changing address.
    wss.once("error", reject);
    http.listen(port, host, () => {
      wss.off("error", reject);
      wss.on("error", (error) => input.logger.warn({ err: error }, "LAN direct listener error"));
      resolve();
    });
  }).catch((error) => {
    wss.close();
    throw error;
  });
  input.logger.info({ endpoint }, "LAN direct listener ready");
  return {
    endpoint,
    stop: async () => {
      for (const socket of wss.clients) socket.terminate();
      wss.close();
      await new Promise<void>((resolve) => {
        http.close(() => resolve());
        http.closeAllConnections();
      });
    },
  };
}
