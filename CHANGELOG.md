# Changelog

## 1.0.4 - 2026-12-08

### Added

- **Inline screenshots in chat:** Pasted screenshots are marked in your message at the cursor as `[Image #N]`, and sent messages show a clickable "Image N" link that opens the image.
- **Live task list in chat:** The agent's tasks appear as a single card per turn that updates in place, stays open while work runs, and folds into a summary when all tasks finish.

### Fixed

- Fixed right sidebar tab buttons not lining up with the header on desktop and web.
- Fixed managed daemon launches honoring a stray `LUNA_LISTEN` environment variable instead of the saved settings.

## 1.0.3 - 2026-12-08

### Added

- **Conversational onboarding and two-pane model selector:** Guided onboarding chat with Luna and a two-pane desktop model picker (CLIs on the left rail, models on the right).
- **Composer branch switcher:** Switch branches, view remotes, create new branches, and see active-agent warnings directly from the composer.

### Fixed

- Fixed the right sidebar Terminal button opening the launcher instead of the terminal.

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
