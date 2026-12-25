# Contributing to Luna

Thank you for your interest in Luna. This document describes how to propose and submit changes.

## Before you start

- Read [specs/README.md](specs/README.md). The specifications are written in Portuguese and define the scope. Check them before implementing anything new.
- Issues and pull requests may be written in English or Portuguese.
- If a spec is missing or conflicts with your idea, open an issue first. Do not invent behavior outside the specs.
- Keep specs in sync with the code. A change that alters behavior updates the matching file in `specs/` in the same pull request.
- **UI changes** must reuse Luna's existing design tokens (`frontend/src/app.css`) and visual components (see [specs/ui.md](specs/ui.md) and [specs/componentes.html](specs/componentes.html)). No external mockup is required; when you add or change a component, state, or text, update `specs/ui.md` (and `specs/componentes.html` when visual).
- Do not add a new UI library or a new font.

## Architecture

Dependencies go in one direction:

```
frontend (Svelte) -> app (Wails bindings) -> services -> drivers / store -> external processes
```

- `internal/services` never imports Wails. It must be testable without a window.
- The frontend does not run commands or access the disk. Everything goes through `internal/app`.
- Pass process arguments as lists. Never build a shell command string.

## Security rules

These rules come from [specs/arquitetura.md](specs/arquitetura.md) ("Segurança"). Every change must keep them.

- Process arguments are always passed as a list; never build a command for a shell.
- Paths coming from the UI or from the agent are resolved (symlinks included) and checked against the session's worktree before Luna reads or writes them.
- Agent output is untrusted data: render Markdown without raw HTML and without loading remote resources; the WebView uses a restrictive CSP.
- Links open in the external browser, and only `http` and `https` links are allowed.
- Luna stores no secrets. No credentials in SQLite, logs or the frontend.
- No telemetry and no open network port.
- A worktree is not a sandbox. The UI and the documentation must say so.

## Performance budget

From [specs/arquitetura.md](specs/arquitetura.md). Excluding agent processes:

| Metric | Limit |
|---|---|
| `.deb` package size | 30 MB or less |
| Idle RAM (PSS of Luna and WebKit processes, 30 s after opening, no session) | 250 MB or less |
| Startup (exec to first drawn screen) | under 1 s |

Run `make measure` when a change may affect these numbers.

## Code and changes

- Prefer simple solutions that work. Keep functions and modules small and focused.
- Keep changes minimal and focused on one task. No unrelated refactoring; refactor only with a clear reason such as a bug, a requirement or documented debt.
- Every feature or bug fix comes with a test.
  - For a bug, write a failing test that reproduces it first, then fix it.
  - Do not change existing tests just to make them pass.

## Branches and pull requests

- Create one dedicated branch per change.
- Keep pull requests small, focused and easy to review.
- Run `make verify` before opening a pull request. It must pass.
- Fill in the pull request template.
- Merging requires green CI and approval from a maintainer.

## JavaScript and TypeScript tooling

Use only these tools in `frontend/`:

- Lint: Oxlint
- Format: Oxfmt
- Type check: `svelte-check`, which uses the TypeScript native compiler

Do not add ESLint or Prettier.

## License

Luna is licensed under the Apache License 2.0. By submitting a contribution, you agree that it is licensed under the Apache License 2.0.
