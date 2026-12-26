# Luna

[![CI](https://github.com/GuilhermeFelix95/luna-ade/actions/workflows/ci.yml/badge.svg)](https://github.com/GuilhermeFelix95/luna-ade/actions/workflows/ci.yml) [![License](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)

Luna is a lightweight, open source Agentic Development Environment (ADE). It lets you run coding agents in parallel, review their changes, and keep a terminal and git at hand, in a desktop window.

Luna does not ship an agent. It runs the coding agent CLIs already installed on your machine: Claude Code, Codex, OpenCode and Antigravity.

Português: [README.pt-BR.md](README.pt-BR.md).

> **Platform status:** Linux is the supported platform. Windows and macOS builds are **beta**: compiled and partly tested by CI, but not yet tried by the maintainer on a real machine. See [Windows and macOS (beta)](#windows-and-macos-beta).

## Features

- **Parallel sessions**: several sessions at once, shown in up to 4 panes side by side.
- **Chat or terminal**: each session talks to the agent through ACP (chat) or runs the agent CLI in an embedded terminal.
- **Isolated copies**: optionally run a session in its own git worktree and branch.
- **Diff review**: accept or reject each changed file; rejected changes are backed up first.
- **Approvals**: approve or deny the actions the agent asks for, with "Ask permission" or "Allow all" per session.
- **Git**: commit accepted files, push, and open a pull request with the `gh` CLI, after confirmation.
- **File browser** for the session's folder, with text editing.
- **Attachments**: paste or drop images and files into the chat.
- **Model and effort**: choose provider, model and effort per session.
- **Notifications**: system notifications when an agent needs attention.
- **Plugins**: local plugins for themes, commands, buttons and side panels. Plugins start disabled and must be enabled explicitly.
- **Browser control**: the chat can use a browser through an MCP server (BrowserOS neo, `@luna-browser`).
- **Agent updates**: checks for new Claude Code and Codex versions and updates only when you click.
- **Privacy**: no telemetry and no network port exposed outside `127.0.0.1` (local MCP servers use a per-run random token and reject cross-origin/DNS-rebinding requests). Luna does not store credentials; each CLI keeps its own login.

Luna is not a sandbox. Worktrees isolate files, but the agent keeps your user's access.

## Warning about Claude

The chat with Claude uses the `claude` installed on your machine, with your own login. Anthropic's [terms](https://code.claude.com/docs/en/legal-and-compliance) do not allow third-party apps to use the Free, Pro or Max plans: your account may be limited, and the risk is yours. The terminal session runs the original `claude`, without modification.

## Install (Linux x86_64)

```bash
curl -fsSL https://github.com/GuilhermeFelix95/luna-ade/releases/latest/download/install.sh | sh
```

This installs Luna in `~/.local/bin`, where it updates itself after you click. The `.deb` on the [Releases](https://github.com/GuilhermeFelix95/luna-ade/releases) page only tells you about new versions.

## Requirements (Linux)

- Go 1.26+
- Node 22+
- GTK4 and WebKitGTK 6.0
- Wails CLI 3.2.0
- The agent CLIs you want to use (for example `claude`)
- Optional: `git` and `gh` (for worktrees, commits and pull requests)

```bash
sudo apt install build-essential pkg-config libgtk-4-dev libwebkitgtk-6.0-dev
go install github.com/wailsapp/wails/v3/cmd/wails3@v3.2.0
```

## Windows and macOS (beta)

Download from the [latest release](https://github.com/GuilhermeFelix95/luna-ade/releases/latest). Nothing is signed by a paid certificate, so both systems warn on first run.

- **Windows 10/11 (x64):** run `luna-beta-setup-windows-amd64.exe` (installs for your user only). SmartScreen: *More info → Run anyway*. Needs the WebView2 runtime (included in Windows 11).
- **macOS 12+:** unzip `luna-beta-darwin-arm64.zip` (Apple Silicon) or `luna-beta-darwin-amd64.zip` (Intel), move `Luna.app` to Applications, open it once, then allow it in *System Settings → Privacy & Security → Open Anyway*. Moving files to the Trash needs macOS 14.

## Build from source

```bash
git clone https://github.com/GuilhermeFelix95/luna-ade.git
cd luna-ade
make run
```

`make run` builds the frontend and the binary into `bin/luna-dev`, then starts it.

A copy built from the code is **Luna Dev**: its own icon and data (`~/.local/share/luna-dev`), so it can be open beside an installed Luna.

## Commands

| Command | What it does |
|---|---|
| `make build` | Builds `bin/luna-dev` |
| `make run` | Builds and starts Luna |
| `make test` | Runs the Go and frontend tests |
| `make verify` | Build, tests, `gofmt`, `go vet`, Oxlint, Oxfmt and type checks |
| `make deb` | Creates a `.deb` package in `bin/` |
| `make measure` | Measures package size, startup time and idle memory |
| `make install-user` | Adds a "Luna Dev" menu entry for the build in this folder |

## Project layout

```
cmd/luna/            entry point
frontend/            Svelte 5 + TypeScript interface (embedded in the binary)
internal/app/        Wails bindings: validates input, calls services
internal/services/   sessions, projects, conversations, review, approvals
internal/drivers/    agent drivers (acp, terminal)
internal/store/      SQLite persistence
internal/git/        git commands
specs/               specifications (in Portuguese)
packaging/           .deb packaging
scripts/             measurement script
```

## Specifications

The specifications in [specs/](specs/README.md) describe the architecture, business rules, data, API and UI. They are written in Portuguese. Read them before proposing a change.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Security

To report a vulnerability, see [SECURITY.md](SECURITY.md). Do not open a public issue for security problems.

## Code of conduct

See [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

## License

Apache License 2.0. See [LICENSE](LICENSE).
