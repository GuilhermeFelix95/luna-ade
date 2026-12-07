import { execCommand, spawnProcess } from "@getluna/plugin/server";
import type { ProviderLaunch } from "@getluna/plugin/server/provider";
import type { MuseAccountStatus, MuseLoginResult, MuseLogoutResult } from "../shared/contracts.js";
import { MspConnection } from "./connection.js";
import { actionableError } from "./errors.js";
import { accountSchema } from "./wire.js";

const AUTH_URL_PATTERN = /(https?:\/\/[^\s"'<>]+)/i;
const LOGIN_PROBE_TIMEOUT_MS = 5000;
const LOGIN_PROCESS_TTL_MS = 120_000;

/** Reads current Muse CLI authentication status using MSP `account/read`. */
export async function readMuseAccountStatus(
  launch: ProviderLaunch | undefined,
): Promise<MuseAccountStatus> {
  const hasApiKey = Boolean(launch?.env?.META_API_KEY?.trim());
  if (!launch?.resolved) {
    return {
      cliInstalled: false,
      state: "unavailable",
      hasApiKey,
      diagnostic: "Instale o Muse Code e garanta que `muse` esteja no PATH.",
    };
  }

  let host: MspConnection | undefined;
  try {
    host = new MspConnection({ launch, timeoutMs: 3000, startupTimeoutMs: 20000 });
    await host.initialize();
    const account = await host.request("account/read", {}, accountSchema);
    if (account.state === "loggedOut") {
      return {
        cliInstalled: true,
        state: "loggedOut",
        hasApiKey,
        diagnostic: "Conecte sua conta Muse ou configure META_API_KEY.",
      };
    }
    return { cliInstalled: true, state: "connected", hasApiKey };
  } catch (error) {
    return {
      cliInstalled: true,
      state: "unavailable",
      hasApiKey,
      diagnostic: actionableError(error, launch).message,
    };
  } finally {
    await host?.close();
  }
}

/** Starts `muse login` and returns either completion status or an OAuth URL to open. */
export async function runMuseLogin(launch: ProviderLaunch | undefined): Promise<MuseLoginResult> {
  if (!launch?.resolved) {
    return {
      ok: false,
      state: "unavailable",
      message: "Instale o Muse Code e garanta que `muse` esteja no PATH.",
    };
  }

  const probe = await probeLoginProcess(launch);
  if (probe.authUrl) {
    return {
      ok: true,
      state: "loggedOut",
      authUrl: probe.authUrl,
      message: "Conclua o login no navegador e atualize o status.",
    };
  }

  if (probe.exitCode === 0) {
    const status = await readMuseAccountStatus(launch);
    return {
      ok: status.state === "connected",
      state: status.state,
      message: status.diagnostic,
    };
  }

  return {
    ok: false,
    state: "loggedOut",
    message: probe.output || "Falha ao executar `muse login`.",
  };
}

/** Logs out of the Muse CLI session when available. */
export async function runMuseLogout(launch: ProviderLaunch | undefined): Promise<MuseLogoutResult> {
  if (!launch?.resolved) {
    return { ok: true };
  }

  try {
    await execCommand(launch.command, [...launch.args, "logout"], {
      env: launch.env,
      timeout: 10000,
      maxBuffer: 16384,
    });
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    };
  }
}

interface LoginProbeResult {
  authUrl?: string;
  exitCode: number | null;
  output: string;
}

function probeLoginProcess(launch: ProviderLaunch): Promise<LoginProbeResult> {
  return new Promise((resolve) => {
    const child = spawnProcess(launch.command, [...launch.args, "login"], {
      env: launch.env,
      stdio: "pipe",
    });

    let resolveOnce: ((result: LoginProbeResult) => void) | null = resolve;
    let output = "";
    let ttlTimer: ReturnType<typeof setTimeout> | undefined;

    const finish = (result: LoginProbeResult) => {
      const done = resolveOnce;
      if (!done) return;
      resolveOnce = null;
      clearTimeout(probeTimer);
      done(result);
    };

    const onChunk = (chunk: Buffer | string) => {
      const text = typeof chunk === "string" ? chunk : chunk.toString("utf8");
      output += text;
      const match = AUTH_URL_PATTERN.exec(output);
      if (match?.[1]) {
        finish({ authUrl: match[1], exitCode: null, output: output.trim() });
      }
    };

    child.stdout.on("data", onChunk);
    child.stderr.on("data", onChunk);
    child.on("error", (error) => {
      if (ttlTimer) clearTimeout(ttlTimer);
      finish({ exitCode: 1, output: error.message });
    });
    child.on("close", (code) => {
      if (ttlTimer) clearTimeout(ttlTimer);
      finish({ exitCode: code, output: output.trim() });
    });

    const probeTimer = setTimeout(() => {
      finish({ exitCode: null, output: output.trim() });
    }, LOGIN_PROBE_TIMEOUT_MS);

    ttlTimer = setTimeout(() => {
      if (!child.killed) child.kill();
    }, LOGIN_PROCESS_TTL_MS);
  });
}
