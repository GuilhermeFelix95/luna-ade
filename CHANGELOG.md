# Changelog

## 1.0.2 - 2026-12-08

### Fixed

- Fixed the desktop app ignoring `LUNA_LISTEN`, so the daemon port can be changed when 6767 is in use

## 1.0.1 - 2026-12-08

- **Workspace scripts and tunnels:** Run and stop `luna.json` workspace scripts per worktree with isolated ports, health checks, and service tunnels.

### Fixed

- Fixed agent stream rows keeping stale heights after content resizes
- Fixed Portuguese (`pt-BR`) localization failing to load on startup
- Fixed AMOLED Pure Black theme tabs blending into the background surface
- Fixed Windows default terminal shell path resolution
- Fixed Windows terminals exiting early when ConPTY startup is slow
- Fixed Muse CLI account detection when checking status, logging in, or logging out
- Fixed Muse Web provider failing to read prompts from message and slash-command turns
- Fixed `luna hub init` failing when a text prompt has no custom validator

## 1.0.0 - 2026-12-07

### Highlights

- Initial public release of **Luna ADE** (`v1.0.0`, Apache-2.0).
- Multi-provider agent workspace (Claude Code, Codex, GitHub Copilot, OpenCode, Pi, Antigravity, Muse Code, and ACP/custom providers).
- Parallel agents in isolated Git worktrees, split panes, integrated PowerShell/shell terminals, embedded browser, and Muse Personal Connector.
- GTA VI dark & light themes, in-app confirmation modals, and split-rail project launcher.
