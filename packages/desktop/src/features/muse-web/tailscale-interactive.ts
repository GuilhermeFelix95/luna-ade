import { spawn } from "node:child_process";
import { createServer } from "node:http";

/** Funnel authorization probes must never temporarily publish the daemon itself. */
export async function withTailscaleSetupTarget<T>(run: (url: string) => Promise<T>): Promise<T> {
  const server = createServer((_req, res) => {
    res.writeHead(404);
    res.end();
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Porta de setup indisponível.");
    return await run(`http://127.0.0.1:${address.port}`);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

/** Captures the official CLI authorization URL, including when the executable fails to spawn. */
export function runTailscaleInteractive(
  binary: string,
  args: string[],
  options: { login?: boolean; timeoutMs?: number } = {},
): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    let output = "";
    let settled = false;
    const finish = (url: string | null, error?: Error) => {
      if (settled) return;
      settled = true;
      if (url && options.login) {
        // `up` stays alive while the user authorizes; bound its lifetime even if the page is closed.
        clearTimeout(timer);
        const loginTimer = setTimeout(() => child.kill(), 180_000);
        loginTimer.unref();
        child.once("close", () => clearTimeout(loginTimer));
      } else {
        clearTimeout(timer);
        child.kill();
      }
      if (error) reject(error);
      else resolve(url);
    };
    const timer = setTimeout(
      () => finish(null, new Error("Tempo esgotado aguardando resposta do Tailscale.")),
      options.timeoutMs ?? 10_000,
    );
    const onChunk = (chunk: Buffer) => {
      output = `${output}${chunk.toString("utf8")}`.slice(-64_000);
      const match = /https:\/\/login\.tailscale\.com\/[a-z0-9/?=&_.%~-]+(?=\s)/i.exec(output);
      if (match) finish(match[0]);
      else if (/available on the internet/i.test(output)) finish(null);
    };
    child.stdout.on("data", onChunk);
    child.stderr.on("data", onChunk);
    child.once("error", (error) => finish(null, error));
    child.once("close", (code) =>
      finish(
        null,
        code === 0
          ? undefined
          : new Error(output.trim() || `Tailscale encerrou com código ${code}.`),
      ),
    );
  });
}
