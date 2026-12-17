# Changelog

## 1.0.6 - 2026-12-16

### Added

- **Workspace tools and projects:** Open projects from a dedicated page, and access files, browser, terminal, changes, and orchestration from the workspace sidebar.
- **Live task progress:** Follow agent plans in an expanded task card, including clearly marked locally inferred steps.
- **Browser split view:** Keep browser pages in the right workspace panel, reuse its tabs, and preserve chat focus.
- **Inline image cards:** Open images from chat in a viewer, with clearer attachment previews in the composer.

### Changed

- Desktop opens directly into the workspace without the first-use onboarding screen.
- Improved Windows startup by reducing foreground work and deferring background tasks.
- Refined the workspace layout, project flows, and right sidebar, with localized interface text.

### Fixed

- Fixed agent browser tools being unavailable when Luna's built-in browser is disabled.
- Fixed newly created Orchestrator presets not refreshing in the preset list.
- Fixed Ctrl+C handling in the integrated terminal and preserved the browser favorites-bar preference.
- Fixed a desktop startup crash caused by the bottom-sheet host context.

## 1.0.5 - 2026-12-10

### Added

- **Orchestrator panel:** The Orchestrator panel shows a live graph of the real workers, with curved edges, light packets on active links, a pulsing halo on the working role, and a green check with the duration when a worker finishes. Each card shows the CLI and model the worker really runs on, and the "Latest exchanges" log is easier to read.
- **10 defined Orchestrator roles:** Researcher, Architect, Planner, Executor, Reviewer, Tester, Security, Debugger, Interface, and Data, each with what it receives, what it returns, and when it is done. Roles you used before stay available as custom roles.
- **Custom roles with `/luna-orquestrador`:** Describe a role in chat and the agent drafts it. You review the draft card and save it, and nothing is saved before you confirm.
- **Skills per role:** Add skills to a role. Only the worker of that role receives them.
- **One-line run status in the Orchestrator chat:** Shows planning, delegating, and verifying with the worker count and a link to the panel.
- **Install provider CLIs from Luna:** The Install button shows the exact command and host, then runs the official installer for Muse Code and Claude Code. Hermes, Devin CLI, and Grok appear in the default provider list.
- **Muse API key:** Set the Muse `META_API_KEY` on the provider page.
- **Luna browser instruction:** When the Luna browser is on, the agent is told to use it.
- **New visual design:** Rail layout with icon rail and session sidebar, card-based panels, a refreshed palette, the Preview tab, turn summaries, and a redesigned composer.
- **Worker metrics:** The `get_orchestration_metrics` tool reports time and usage per worker.

### Changed

- The subagents list shows only subagents in use. Finished ones leave the list and are still archived with their parent; failed ones stay.
- Opening and closing the Explorer and the right sidebar is smoother.
- Provider documentation and install links point to each CLI's official site. Luna no longer ships default addresses for luna.sh (Hub, app, plugin registry); use `--hub`, `LUNA_HUB_URL`, or `LUNA_PLUGIN_REGISTRY`.

### Fixed

- Fixed the install action running without a confirmed CLI or reinstalling a CLI that is already installed.
- Fixed the Codex update on Windows and the branch selector.
- Fixed the Orchestrator panel staying stuck on "sending" because workers were never linked to their roles.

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
