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

export async function startLanDirectServer(input: {
  listen: string;
  logger: Logger;
  attach: (socket: WebSocket) => Promise<void>;
}): Promise<{ endpoint: string; stop: () => Promise<void> }> {
  const { host, port } = parseHostPort(input.listen);
  const findInterface = () =>
    Object.values(networkInterfaces())
      .flat()
      .find(
        (address) => address?.family === "IPv4" && address.address === host && !address.internal,
      );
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
    http.once("error", reject);
    http.listen(port, host, () => {
      http.off("error", reject);
      resolve();
    });
  }).catch((error) => {
    wss.close();
    throw error;
  });
  http.on("error", (error) => input.logger.warn({ err: error }, "LAN direct listener error"));
  input.logger.info({ endpoint }, "LAN direct listener ready");
  return {
    endpoint,
    stop: async () => {
      for (const socket of wss.clients) socket.terminate();
      wss.close();
      await new Promise<void>((resolve) => http.close(() => resolve()));
    },
  };
}
