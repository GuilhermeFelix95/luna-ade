import { stripAppImageRuntimeEnv } from "./luna-env.js";

// Daemon configuration inputs. General provider credentials and executable/runtime
// controls remain available to managed launches and their agent processes.
export const DAEMON_SETTING_ENV_KEYS = [
  "MCP_DEBUG",
  "OPENAI_STT_BASE_URL",
  "OPENAI_TTS_BASE_URL",
  "LUNA_ALLOWED_HOSTS",
  "LUNA_APP_BASE_URL",
  "LUNA_CORS_ORIGINS",
  "LUNA_DICTATION_ENABLED",
  "LUNA_DICTATION_LANGUAGE",
  "LUNA_DICTATION_LOCAL_STT_MODEL",
  "LUNA_DICTATION_STT_PROVIDER",
  "LUNA_GIT_CONCURRENCY",
  "LUNA_GIT_MAX_PROCESSES_PER_SECOND",
  "LUNA_GIT_MAX_PROCESS_CONCURRENCY",
  "LUNA_HOSTNAMES",
  "LUNA_LISTEN",
  "LUNA_LOCAL_MODELS_DIR",
  "LUNA_LOG",
  "LUNA_LOG_CONSOLE_FORMAT",
  "LUNA_LOG_CONSOLE_LEVEL",
  "LUNA_LOG_FILE_LEVEL",
  "LUNA_LOG_FILE_PATH",
  "LUNA_LOG_FILE_ROTATE_COUNT",
  "LUNA_LOG_FILE_ROTATE_SIZE",
  "LUNA_LOG_FORMAT",
  "LUNA_LOG_LEVEL",
  "LUNA_LOG_ROTATE_COUNT",
  "LUNA_LOG_ROTATE_SIZE",
  "LUNA_PASSWORD",
  "LUNA_PLUGIN_REGISTRY",
  "LUNA_TRUSTED_PROXIES",
  "LUNA_VOICE_LANGUAGE",
  "LUNA_VOICE_LLM_PROVIDER",
  "LUNA_VOICE_LOCAL_STT_MODEL",
  "LUNA_VOICE_LOCAL_TTS_MODEL",
  "LUNA_VOICE_LOCAL_TTS_SPEAKER_ID",
  "LUNA_VOICE_LOCAL_TTS_SPEED",
  "LUNA_VOICE_MODE_ENABLED",
  "LUNA_VOICE_STT_PROVIDER",
  "LUNA_VOICE_TTS_PROVIDER",
  "LUNA_VOICE_TURN_DETECTION_PROVIDER",
  "LUNA_WEB_UI_DIST_DIR",
  "LUNA_WEB_UI_ENABLED",
  "PORT",
  "STT_CONFIDENCE_THRESHOLD",
  "STT_MODEL",
  "TTS_MODEL",
  "TTS_VOICE",
] as const;

const CONFIG_CONTEXT_ENV_KEYS = [
  "LUNA_NODE_ENV",
  "LUNA_DESKTOP_MANAGED",
  "OPENAI_API_KEY",
  "OPENAI_BASE_URL",
  "OPENAI_STT_API_KEY",
  "OPENAI_TTS_API_KEY",
] as const;

export function configurationEnvironment(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(
    [...DAEMON_SETTING_ENV_KEYS, ...CONFIG_CONTEXT_ENV_KEYS].map((key) => [key, env[key]]),
  );
}

export function daemonLaunchEnvironment(input: {
  env: NodeJS.ProcessEnv;
  home: string;
  mode: "managed" | "deployment";
  desktopManaged?: boolean;
  platform?: NodeJS.Platform;
}): NodeJS.ProcessEnv {
  const env = { ...input.env };
  if (input.mode === "managed") {
    // LUNA_LISTEN is Luna's own port override. Managed launches drop the other settings
    // so the persisted config wins, but an explicit listen address must still reach the daemon.
    for (const key of DAEMON_SETTING_ENV_KEYS) {
      if (key !== "LUNA_LISTEN") delete env[key];
    }
  }
  delete env.LUNA_HOST;
  delete env.LUNA_DESKTOP_MANAGED;
  stripAppImageRuntimeEnv(env, { platform: input.platform });
  env.LUNA_HOME = input.home;
  if (input.desktopManaged) env.LUNA_DESKTOP_MANAGED = "1";
  return env;
}
