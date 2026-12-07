import { createServer, type Server } from "node:http";
import express, { type Router } from "express";

/** Public tunnel target: never mount daemon administration, static files, or WebSockets here. */
export class MuseConnectorIngress {
  private server: Server | null = null;

  async start(router: Router): Promise<number> {
    if (this.server) {
      const address = this.server.address();
      if (address && typeof address !== "string") return address.port;
    }
    const app = express();
    app.disable("x-powered-by");
    app.use("/api/muse-connector", router);
    app.use((_req, res) => {
      res.status(404).json({ error: "Not found" });
    });
    const server = createServer(app);
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    this.server = server;
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("Muse ingress TCP port unavailable");
    return address.port;
  }

  async close(): Promise<void> {
    const server = this.server;
    this.server = null;
    if (!server) return;
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}
