// A local ws:// → wss:// pass-through to the sync relay that tests can cut. Browser "offline"
// emulation can't do this: Evolu's socket lives in a SharedWorker, which it doesn't reach.
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo, Socket } from "node:net";
import { connect } from "node:tls";

export interface RelayProxy {
  url: string; // ws://localhost:<port>/
  setOnline(online: boolean): void;
  close(): Promise<void>;
}

export async function startRelayProxy(upstream = "wss://free.evoluhq.com/"): Promise<RelayProxy> {
  const target = new URL(upstream);
  const sockets = new Set<Socket>();
  let online = true;

  const server = createServer((_req, res) => res.writeHead(426).end());
  server.on("upgrade", (req: IncomingMessage, client: Socket, head: Buffer) => {
    if (!online) return void client.destroy();
    const up = connect({ host: target.hostname, port: Number(target.port || 443), servername: target.hostname }, () => {
      const headers = Object.entries(req.headers)
        .filter(([k]) => k !== "host")
        .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : v}`);
      up.write([`GET ${target.pathname.replace(/\/$/, "")}${req.url} HTTP/1.1`, `host: ${target.host}`, ...headers, "", ""].join("\r\n"));
      if (head.length) up.write(head);
      up.pipe(client).pipe(up);
    });
    for (const s of [client, up]) {
      sockets.add(s);
      s.on("close", () => sockets.delete(s));
      s.on("error", () => (client.destroy(), up.destroy()));
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

  return {
    url: `ws://localhost:${(server.address() as AddressInfo).port}/`,
    setOnline(value) {
      online = value;
      if (!value) for (const s of sockets) s.destroy();
    },
    close: () =>
      new Promise((resolve) => {
        for (const s of sockets) s.destroy();
        server.close(() => resolve());
      }),
  };
}
