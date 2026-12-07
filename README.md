<p align="center">
  <img src="packages/website/public/logo.svg" width="64" height="64" alt="Luna ADE logo">
</p>

<h1 align="center">Luna ADE</h1>

<p align="center">
  An open-source Agentic Development Environment for running, monitoring, and orchestrating local AI coding agents.
</p>

<p align="center">
  <strong>Apache-2.0 License</strong> · <strong>v1.0.0</strong>
</p>

---

Luna ADE brings your coding agents, code editor, diffs, pull requests, terminals, and an embedded browser together into a single Electron desktop application powered by a local or remote daemon. Your code, tools, and credentials stay on your machine.

## Key Capabilities

- **Multi-Provider Agent Workspace:** Run **Claude Code**, **Codex**, **GitHub Copilot**, **OpenCode**, **Pi**, **Antigravity**, **Muse Code**, and custom/ACP providers through one unified interface.
- **Parallel Agents & Worktrees:** Run multiple agents simultaneously, each isolated in its own Git worktree, and review their diffs side by side.
- **Built-in Orchestration:** Agents can create worktrees, launch subagents, and coordinate tasks across providers.
- **Integrated Workspace Panes:** Split panes for files, diffs, pull requests, terminals (PowerShell on Windows, default `$SHELL` on macOS/Linux), and an embedded browser for testing local apps.
- **Muse Personal Connector & Muse Web:** Connect `muse.ai` to Luna workspaces, agents, files, terminals, schedules, and desktop navigation over HTTPS + Tailscale Funnel. See [docs/muse-connector.md](docs/muse-connector.md).

### Connect Muse (`muse.ai`)

1. In Luna Desktop, open **Settings → Providers → Muse Web → Conector API** (or the plug icon in the Muse tab).
2. Click **Enable**, complete the **Tailscale Funnel** tunnel steps, and copy the **OpenAPI URL** and **Bearer Token**.
3. Send this command to Muse:

```text
Read https://raw.githubusercontent.com/GuilhermeFelix95/luna-ade/main/docs/muse-connector.md and configure my access to Luna ADE using <OPENAPI_URL_FROM_LUNA>. Use Bearer authentication via the secure credential store in my account (never paste tokens in chat). Validate the connection by calling GET /api/muse-connector/providers and GET /api/muse-connector/workspaces, then report the result.
```

- **Plugins & Themes:** Extend Luna with custom screens, sidebar views, slash commands, lifecycle hooks, MCP servers, providers, and themes (including built-in themes).
- **Voice Control:** Dictate tasks and interact hands-free in voice mode.
- **Self-Hosted & Privacy-First:** Zero telemetry, no forced login. Connect to local, direct TCP, SSH, or Tailscale hosts.

## Architecture

Luna ADE is an npm workspaces monorepo:

| Package            | Workspace                  | Description                                                               |
| ------------------ | -------------------------- | ------------------------------------------------------------------------- |
| `packages/desktop` | `@getluna/desktop`         | Electron desktop application                                              |
| `apps/ui`          | `@getluna/app`             | Expo Web UI rendered inside Electron                                      |
| `core/daemon`      | `@getluna/server`          | Daemon managing agent lifecycle, terminals, WebSocket API, and MCP server |
| `core/cli`         | `@getluna/cli`             | Docker-style CLI (`luna run`, `ls`, `attach`, `send`, `logs`, `wait`)     |
| `core/client`      | `@getluna/client`          | TypeScript SDK for building integrations and orchestration scripts        |
| `core/plugin`      | `@getluna/plugin`          | Plugin SDK and runtime contracts                                          |
| `core/protocol`    | `@getluna/protocol`        | Shared WebSocket protocol schemas and validation                          |
| `core/workflows`   | `@getluna/workflows`       | Workflow orchestration primitives                                         |
| `core/highlight`   | `@getluna/highlight`       | Syntax highlighting engine                                                |
| `plugins`          | `@getluna/builtin-plugins` | Built-in daemon/UI plugins                                                |

## Getting Started

### Prerequisites

- **Node.js** (see `.tool-versions` / `.mise.toml`) and **npm**
- At least one supported coding agent CLI installed and authenticated (e.g., Claude Code, Codex, Copilot, OpenCode, Pi, Antigravity, or Muse Code)

### Install & Run from Source

```bash
npm install
```

Run the daemon and desktop app in development:

```bash
# Start the daemon
npm run dev:server

# Start the Electron desktop app (macOS / Linux)
npm run dev:desktop

# Start the Electron desktop app (Windows)
npm run dev:win:desktop
```

### Build Desktop App

```bash
npm run build:desktop
```

### Docker

Run the Luna daemon in a container:

```bash
docker run -d --name luna \
  -p 6767:6767 \
  -e LUNA_PASSWORD=change-me \
  -v "$PWD/luna-home:/home/luna" \
  -v "$PWD:/workspace" \
  ghcr.io/getluna/luna:latest
```

See [docs/docker.md](docs/docker.md) for full Docker setup details.

## CLI

Manage agents and daemons from your terminal:

```bash
luna run --provider claude/opus-4.6 "implement user authentication"
luna run --provider codex/gpt-5.5 --worktree feature-x "implement feature X"

luna ls                           # list running agents
luna attach abc123                # stream live output
luna send abc123 "also add tests" # send follow-up task

# Connect to a remote daemon
luna run --host workstation.local:6767 --cwd /workspace "run the full test suite"
```

## TypeScript SDK

Automate workspaces and agents programmatically with `@getluna/client`:

```ts
import { createLunaClient } from "@getluna/client";

const client = createLunaClient({ url: "ws://127.0.0.1:6767/ws" });
await client.connect();

const agent = await client.agents.create({
  config: { provider: "codex/gpt-5.5" },
  cwd: "/path/to/repo",
  prompt: "Review the current diff and name the riskiest change.",
});

const result = await agent.waitForFinish();
console.log(result.lastMessage);

await client.close();
```

## Development Checks

```bash
npm run format:check
npm run lint
npm run typecheck
npm run test
```

## Contributing

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening an issue or pull request.

## License

Licensed under the [Apache License, Version 2.0](LICENSE). See [NOTICE](NOTICE) for copyright information.
