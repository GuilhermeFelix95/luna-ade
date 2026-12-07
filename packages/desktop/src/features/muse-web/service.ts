import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import path from "node:path";
import { promisify } from "node:util";
import {
  readDaemonInstance,
  readLocalCredentialForTarget,
  resolveLunaHome,
} from "@getluna/server/daemon-files";
import { BrowserWindow, ipcMain, session, shell } from "electron";
import { runTailscaleInteractive, withTailscaleSetupTarget } from "./tailscale-interactive.js";

const execFileAsync = promisify(execFile);

export const MUSE_WEB_PARTITION = "persist:luna-browser";
export const MUSE_WEB_URL = "https://muse.ai";
const BRIDGE_FILENAME = "muse-web-bridge.json";
const DEFAULT_PROMPT_TIMEOUT_MS = 120_000;

export interface MuseWebStatus {
  connected: boolean;
  cookieCount: number;
  url: string;
}

export interface MuseWebPromptResult {
  text: string;
}

function buildDomPromptScript(prompt: string, timeoutMs: number): string {
  const serializedPrompt = JSON.stringify(prompt);
  const serializedTimeout = JSON.stringify(timeoutMs);
  return `(() => {
    const PROMPT = ${serializedPrompt};
    const TIMEOUT_MS = ${serializedTimeout};

    function isVisible(el) {
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    }

    function findPromptInput() {
      const candidates = [
        ...document.querySelectorAll('textarea'),
        ...document.querySelectorAll('[contenteditable="true"]'),
        ...document.querySelectorAll('[role="textbox"]'),
      ];
      return candidates.find(isVisible) || null;
    }

    function findSendButton(input) {
      const form = input && input.closest ? input.closest('form') : null;
      const scope = form || document;
      const selectors = [
        'button[type="submit"]',
        'button[aria-label*="Send" i]',
        'button[aria-label*="Enviar" i]',
        'button[data-testid*="send" i]',
      ];
      for (const selector of selectors) {
        const btn = [...scope.querySelectorAll(selector)].find((b) => isVisible(b) && !b.disabled);
        if (btn) return btn;
      }
      return null;
    }

    function readPageMessages() {
      const selectors = [
        '[data-message-author-role="assistant"]',
        '[data-testid*="assistant" i]',
        'article',
        'main [class*="message" i]',
      ];
      for (const selector of selectors) {
        const nodes = [...document.querySelectorAll(selector)].filter(isVisible);
        if (nodes.length > 0) {
          return nodes.map((n) => (n.innerText || n.textContent || '').trim()).filter(Boolean);
        }
      }
      const main = document.querySelector('main') || document.body;
      const text = (main && (main.innerText || main.textContent) || '').trim();
      return text ? [text] : [];
    }

    function setInputValue(input, value) {
      input.focus();
      if (input.tagName === 'TEXTAREA' || input.tagName === 'INPUT') {
        const proto = Object.getOwnPropertyDescriptor(
          input.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype,
          'value',
        );
        if (proto && proto.set) {
          proto.set.call(input, value);
        } else {
          input.value = value;
        }
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        return;
      }
      input.textContent = value;
      input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }));
    }

    function triggerSubmit(input) {
      const btn = findSendButton(input);
      if (btn) {
        btn.click();
        return;
      }
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
      input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
    }

    return new Promise(async (resolve) => {
      const start = Date.now();
      let input = findPromptInput();
      while (!input && Date.now() - start < 15000) {
        await new Promise((r) => setTimeout(r, 300));
        input = findPromptInput();
      }
      if (!input) {
        resolve({ error: 'Sessão não autenticada ou campo de chat não encontrado em muse.ai. Faça login pelo ícone Conta Muse.' });
        return;
      }

      const beforeMessages = readPageMessages();
      const beforeLast = beforeMessages.length > 0 ? beforeMessages[beforeMessages.length - 1] : '';
      const beforeCount = beforeMessages.length;

      setInputValue(input, PROMPT);
      await new Promise((r) => setTimeout(r, 150));
      triggerSubmit(input);

      let latestResponse = '';
      let lastChangedAt = Date.now();
      let sawNewContent = false;

      while (Date.now() - start < TIMEOUT_MS) {
        await new Promise((r) => setTimeout(r, 500));
        const currentMessages = readPageMessages();
        const candidate =
          currentMessages.length > beforeCount
            ? currentMessages[currentMessages.length - 1]
            : currentMessages.length === 1 && currentMessages[0] !== beforeLast
              ? currentMessages[0]
              : '';

        if (candidate && candidate !== PROMPT && candidate !== beforeLast) {
          if (candidate !== latestResponse) {
            latestResponse = candidate;
            lastChangedAt = Date.now();
            sawNewContent = true;
          } else if (sawNewContent && Date.now() - lastChangedAt >= 2000) {
            resolve({ text: latestResponse });
            return;
          }
        }
      }

      if (latestResponse) {
        resolve({ text: latestResponse });
        return;
      }
      resolve({ error: 'Tempo esgotado aguardando resposta de muse.ai.' });
    });
  })()`;
}

export class MuseWebService {
  private loginWindow: BrowserWindow | null = null;
  private runnerWindow: BrowserWindow | null = null;
  private bridgeServer: Server | null = null;
  private bridgeFilePath: string | null = null;
  private readonly bridgeToken = randomBytes(24).toString("hex");
  private promptQueue: Promise<unknown> = Promise.resolve();

  /** Returns whether `persist:muse` currently holds session cookies for Muse/Meta. */
  async getStatus(): Promise<MuseWebStatus> {
    const museSession = session.fromPartition(MUSE_WEB_PARTITION);
    const [museCookies, metaCookies] = await Promise.all([
      museSession.cookies.get({ domain: "muse.ai" }),
      museSession.cookies.get({ domain: "meta.ai" }),
    ]);
    const cookieCount = museCookies.length + metaCookies.length;
    return {
      connected: cookieCount > 0,
      cookieCount,
      url: MUSE_WEB_URL,
    };
  }

  /** Opens or focuses a visible Electron BrowserWindow at `https://muse.ai` for user login. */
  async openLoginWindow(): Promise<{ opened: boolean }> {
    if (this.loginWindow && !this.loginWindow.isDestroyed()) {
      this.loginWindow.show();
      this.loginWindow.focus();
      return { opened: true };
    }

    const win = new BrowserWindow({
      width: 1080,
      height: 760,
      title: "Conta Muse — muse.ai",
      autoHideMenuBar: true,
      webPreferences: {
        partition: MUSE_WEB_PARTITION,
        contextIsolation: true,
        sandbox: true,
      },
    });
    this.loginWindow = win;
    win.on("closed", () => {
      if (this.loginWindow === win) {
        this.loginWindow = null;
      }
    });
    await win.loadURL(MUSE_WEB_URL);
    return { opened: true };
  }

  /** Clears the persistent Muse web session cookies and storage data. */
  async logout(): Promise<{ ok: boolean }> {
    if (this.loginWindow && !this.loginWindow.isDestroyed()) {
      this.loginWindow.close();
      this.loginWindow = null;
    }
    if (this.runnerWindow && !this.runnerWindow.isDestroyed()) {
      this.runnerWindow.close();
      this.runnerWindow = null;
    }
    const museSession = session.fromPartition(MUSE_WEB_PARTITION);
    await museSession.clearStorageData();
    await museSession.clearAuthCache();
    return { ok: true };
  }

  /** Sends a prompt to `https://muse.ai` using the authenticated `persist:muse` session. */
  async sendPrompt(
    prompt: string,
    timeoutMs = DEFAULT_PROMPT_TIMEOUT_MS,
  ): Promise<MuseWebPromptResult> {
    const task = this.promptQueue.then(() => this.executePrompt(prompt, timeoutMs));
    this.promptQueue = task.catch(() => undefined);
    return task;
  }

  private async executePrompt(prompt: string, timeoutMs: number): Promise<MuseWebPromptResult> {
    const status = await this.getStatus();
    if (!status.connected) {
      throw new Error("Conta Muse não conectada. Faça login em muse.ai pelo ícone Conta Muse.");
    }

    const win = await this.ensureRunnerWindow();
    const raw = (await win.webContents.executeJavaScript(
      buildDomPromptScript(prompt, timeoutMs),
      true,
    )) as { text?: string; error?: string };

    if (raw?.error) {
      throw new Error(raw.error);
    }
    return { text: raw?.text ?? "" };
  }

  private async ensureRunnerWindow(): Promise<BrowserWindow> {
    if (this.runnerWindow && !this.runnerWindow.isDestroyed()) {
      const currentUrl = this.runnerWindow.webContents.getURL();
      if (!currentUrl.startsWith(MUSE_WEB_URL)) {
        await this.runnerWindow.loadURL(MUSE_WEB_URL);
      }
      return this.runnerWindow;
    }

    const win = new BrowserWindow({
      show: false,
      width: 1200,
      height: 800,
      webPreferences: {
        partition: MUSE_WEB_PARTITION,
        contextIsolation: true,
        sandbox: true,
      },
    });
    this.runnerWindow = win;
    win.on("closed", () => {
      if (this.runnerWindow === win) {
        this.runnerWindow = null;
      }
    });
    await win.loadURL(MUSE_WEB_URL);
    return win;
  }

  /** Registers Electron IPC handlers and starts the local loopback bridge for the daemon plugin. */
  async start(): Promise<void> {
    ipcMain.handle("luna:muse-web:status", () => this.getStatus());
    ipcMain.handle("luna:muse-web:open-login", () => this.openLoginWindow());
    ipcMain.handle("luna:muse-web:logout", () => this.logout());
    ipcMain.handle("luna:muse-connector:status", () =>
      this.callDaemonConnectorAdmin("/api/muse-connector/admin/status", "GET"),
    );
    ipcMain.handle("luna:muse-connector:enable", (_event, body: unknown) =>
      this.callDaemonConnectorAdmin("/api/muse-connector/admin/enable", "POST", body),
    );
    ipcMain.handle("luna:muse-connector:regenerate-token", () =>
      this.callDaemonConnectorAdmin("/api/muse-connector/admin/regenerate-token", "POST"),
    );
    ipcMain.handle("luna:muse-connector:tunnel", (_event, body: unknown) =>
      this.callDaemonConnectorAdmin("/api/muse-connector/admin/tunnel", "POST", body),
    );
    ipcMain.handle("luna:muse-connector:tailscale-status", () => this.getTailscaleStatus());
    ipcMain.handle("luna:muse-connector:tailscale-install", () => this.installTailscale());
    ipcMain.handle("luna:muse-connector:tailscale-setup", () => this.openTailscaleFunnelSetup());

    if (this.bridgeServer) return;
    const server = createServer((req, res) => {
      void this.handleBridgeRequest(req, res);
    });
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => resolve());
    });
    this.bridgeServer = server;

    const address = server.address();
    if (address && typeof address === "object") {
      const home = resolveLunaHome(process.env);
      await mkdir(home, { recursive: true });
      this.bridgeFilePath = path.join(home, BRIDGE_FILENAME);
      await writeFile(
        this.bridgeFilePath,
        JSON.stringify({
          url: `http://127.0.0.1:${address.port}`,
          token: this.bridgeToken,
          pid: process.pid,
        }),
        "utf8",
      );
    }
  }

  private async callDaemonConnectorAdmin(
    routePath: string,
    method: "GET" | "POST",
    body?: unknown,
  ): Promise<unknown> {
    const home = resolveLunaHome(process.env);
    const instance = await readDaemonInstance(home);
    const listen = instance?.listen?.trim();
    if (!listen) {
      throw new Error("Daemon local não está rodando.");
    }
    const credential = await readLocalCredentialForTarget(home, listen);
    const headers: Record<string, string> = {};
    if (credential) {
      headers.Authorization = `Bearer ${credential}`;
    }
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    const baseUrl =
      listen.startsWith("http://") || listen.startsWith("https://") ? listen : `http://${listen}`;
    const response = await fetch(`${baseUrl}${routePath}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(35_000),
    });
    const payload = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    if (!response.ok) {
      throw new Error(
        typeof payload?.error === "string" ? payload.error : `Erro HTTP ${response.status}`,
      );
    }
    if (!payload || typeof payload !== "object" || !("enabled" in payload)) {
      throw new Error("O daemon atual não possui a rota do Conector Muse.");
    }
    return payload;
  }

  private dispatchUiCommand(command: Record<string, unknown>): void {
    const mainWin = BrowserWindow.getAllWindows().find(
      (win) => !win.isDestroyed() && win !== this.loginWindow && win !== this.runnerWindow,
    );
    if (!mainWin) return;
    if (mainWin.isMinimized()) mainWin.restore();
    mainWin.show();
    mainWin.focus();
    mainWin.webContents.send("luna:event:muse-connector-ui", command);
  }

  private findTailscaleBinary(): string | null {
    if (process.platform === "win32") {
      const candidates = [
        "C:\\Program Files\\Tailscale\\tailscale.exe",
        "C:\\Program Files (x86)\\Tailscale\\tailscale.exe",
      ];
      for (const candidate of candidates) {
        if (existsSync(candidate)) return candidate;
      }
      const pathEntries = (process.env.PATH ?? process.env.Path ?? "").split(";").filter(Boolean);
      for (const dir of pathEntries) {
        const full = path.join(dir.trim(), "tailscale.exe");
        if (existsSync(full)) return full;
      }
      return null;
    }
    return "tailscale";
  }

  async getTailscaleStatus(): Promise<{
    installed: boolean;
    loggedIn: boolean;
    dnsName: string | null;
  }> {
    const bin = this.findTailscaleBinary();
    if (!bin) return { installed: false, loggedIn: false, dnsName: null };
    try {
      const { stdout } = await execFileAsync(bin, ["status", "--json"], {
        timeout: 4000,
        windowsHide: true,
      });
      const parsed = JSON.parse(stdout) as {
        BackendState?: string;
        Self?: { DNSName?: string };
      };
      const loggedIn = parsed.BackendState === "Running";
      const dnsName =
        typeof parsed.Self?.DNSName === "string" ? parsed.Self.DNSName.replace(/\.$/, "") : null;
      return { installed: true, loggedIn, dnsName };
    } catch {
      return {
        installed: process.platform === "win32",
        loggedIn: false,
        dnsName: null,
      };
    }
  }

  async installTailscale(): Promise<{ ok: boolean; message: string }> {
    if (process.platform !== "win32") {
      await shell.openExternal("https://tailscale.com/download");
      return { ok: true, message: "Página de download do Tailscale aberta." };
    }
    await execFileAsync(
      "winget",
      [
        "install",
        "--id",
        "Tailscale.Tailscale",
        "-e",
        "--accept-package-agreements",
        "--accept-source-agreements",
      ],
      { timeout: 180_000, windowsHide: true },
    );
    return { ok: true, message: "Tailscale instalado. Faça login no Tailscale para continuar." };
  }

  async openTailscaleFunnelSetup(): Promise<{ ok: boolean; url?: string; message: string }> {
    const bin = this.findTailscaleBinary();
    if (!bin) {
      throw new Error("Tailscale não está instalado.");
    }
    const status = await this.getTailscaleStatus();
    if (!status.loggedIn) {
      const url = await runTailscaleInteractive(bin, ["up"], { login: true });
      if (url) {
        await shell.openExternal(url);
        return {
          ok: true,
          url,
          message:
            "Login do Tailscale aberto. Conclua no navegador e clique em Verificar novamente.",
        };
      }
      const next = await this.getTailscaleStatus();
      if (!next.loggedIn)
        throw new Error(
          "Tailscale ainda não está conectado. Abra o aplicativo e entre na sua conta.",
        );
    }

    const { stdout } = await execFileAsync(bin, ["funnel", "status", "--json"], {
      timeout: 5000,
      windowsHide: true,
    });
    const configuration = JSON.parse(stdout || "{}") as {
      TCP?: Record<string, unknown>;
      Web?: Record<string, unknown>;
      AllowFunnel?: Record<string, unknown>;
    };
    const occupied = new Set(
      Object.keys({ ...configuration.TCP, ...configuration.Web, ...configuration.AllowFunnel }).map(
        (key) => Number(key.split(":").pop()),
      ),
    );
    const port = [443, 8443, 10000].find((candidate) => !occupied.has(candidate));
    if (!port)
      throw new Error("As portas do Funnel estão ocupadas. Feche uma exposição e tente novamente.");
    const activationUrl = await withTailscaleSetupTarget((target) =>
      runTailscaleInteractive(bin, ["funnel", `--https=${port}`, target]),
    );

    if (activationUrl) {
      await shell.openExternal(activationUrl);
      return {
        ok: true,
        url: activationUrl,
        message:
          "Página de ativação do Tailscale Funnel aberta no navegador. Confirme lá e depois clique em Iniciar túnel.",
      };
    }
    return { ok: true, message: "Tailscale pronto para iniciar o túnel." };
  }

  /** Stops the bridge HTTP server and removes the bridge discovery file. */
  async stop(): Promise<void> {
    if (this.bridgeServer) {
      await new Promise<void>((resolve) => {
        this.bridgeServer?.close(() => resolve());
      });
      this.bridgeServer = null;
    }
    if (this.bridgeFilePath) {
      await rm(this.bridgeFilePath, { force: true }).catch(() => undefined);
      this.bridgeFilePath = null;
    }
  }

  private async handleBridgeRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const auth = req.headers.authorization;
    if (auth !== `Bearer ${this.bridgeToken}`) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Unauthorized" }));
      return;
    }

    try {
      if (req.method === "GET" && req.url === "/status") {
        const status = await this.getStatus();
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(status));
        return;
      }

      if (req.method === "POST" && req.url === "/prompt") {
        const body = await readJsonBody(req);
        const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
        if (!prompt) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Missing prompt" }));
          return;
        }
        const result = await this.sendPrompt(prompt);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(result));
        return;
      }

      if (req.method === "POST" && req.url === "/ui-command") {
        const body = await readJsonBody(req);
        this.dispatchUiCommand(body);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
        return;
      }

      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Not found" }));
    } catch (error) {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? (JSON.parse(text) as Record<string, unknown>) : {};
}
