// Recompile the Electron main process and restart it after a successful build.
// Metro handles refreshes to the renderer independently.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const desktopDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const electron = require("electron");
let child;
let restarting = false;
let stopping = false;
let starting = false;

function waitForPort(port, timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const attempt = () => {
      if (stopping) {
        reject(new Error("aborted"));
        return;
      }
      const socket = net.connect({ port, host: "127.0.0.1" });
      socket.once("connect", () => {
        socket.destroy();
        resolve();
      });
      socket.once("error", () => {
        socket.destroy();
        if (Date.now() >= deadline) {
          reject(new Error(`Timed out waiting for Metro on port ${port}`));
          return;
        }
        setTimeout(attempt, 150);
      });
    };
    attempt();
  });
}

async function startElectron() {
  if (stopping || starting) return;
  starting = true;
  try {
    const expoPort = Number(process.env.EXPO_PORT);
    if (Number.isInteger(expoPort) && expoPort > 0) {
      await waitForPort(expoPort);
    }
    if (stopping) return;
    console.log("[watch] Iniciando Electron");
    child = spawn(electron, [desktopDir], { cwd: desktopDir, stdio: "inherit", env: process.env });
    child.on("error", (error) => {
      console.error("[watch] Falha ao iniciar Electron:", error.message);
      stop(1);
    });
    child.on("exit", (code) => {
      child = undefined;
      if (stopping) return;
      if (restarting) {
        restarting = false;
        void startElectron();
      } else {
        stop(code ?? 0);
      }
    });
  } catch (error) {
    if (!stopping) {
      console.error(`[watch] ${error instanceof Error ? error.message : String(error)}`);
      stop(1);
    }
  } finally {
    starting = false;
  }
}

function stop(code) {
  if (stopping) return;
  stopping = true;
  watcher.close();
  child?.kill();
  process.exitCode = code;
}

const report = (diagnostic) =>
  console.error(ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"));
const host = ts.createWatchCompilerHost(
  path.join(desktopDir, "tsconfig.json"),
  {},
  ts.sys,
  ts.createEmitAndSemanticDiagnosticsBuilderProgram,
  report,
  (diagnostic) =>
    console.log(`[watch] ${ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n")}`),
);
const afterBuild = host.afterProgramCreate;
host.afterProgramCreate = (builder) => {
  afterBuild?.(builder);
  const program = builder.getProgram();
  if (
    ts
      .getPreEmitDiagnostics(program)
      .some((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error)
  ) {
    console.error("[watch] Compilação falhou; mantendo Electron atual.");
    return;
  }
  if (!child) {
    void startElectron();
  } else if (!restarting) {
    console.log("[watch] Código principal alterado; reiniciando Electron.");
    restarting = true;
    child.kill();
  }
};
const watcher = ts.createWatchProgram(host);
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => stop(0));
