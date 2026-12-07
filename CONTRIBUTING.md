# Contributing to Luna ADE

Thank you for your interest in contributing to **Luna ADE**! Contributions of all kinds are welcome—bug reports, documentation improvements, plugins, and pull requests.

This guide outlines clear rules so your contribution can be reviewed and merged smoothly.

---

## Ways to Contribute

1. **Report bugs** — Open an issue with clear reproduction steps, your OS/platform, Luna version, and relevant logs or screenshots.
2. **Propose features or workflows** — Open a discussion or issue describing the problem you are solving, your current workflow, and how Luna could support it cleanly across providers.
3. **Build plugins** — Specialized integrations, custom panels, themes, and provider extensions are best built as plugins. See [docs/plugins.md](docs/plugins.md).
4. **Submit pull requests** — Bug fixes, performance improvements, documentation updates, and well-scoped core features are welcome.

---

## Core vs. Plugins

Luna ADE aims to keep its core lean, fast, and consistent across all supported agent providers and platforms:

- **Belongs in core:** Bug fixes, terminal/editor/browser reliability, performance improvements, shared UI/UX refinements, and reusable capabilities that benefit multiple workflows.
- **Belongs in a plugin:** Niche integrations, company-specific tools, or custom provider wrappers. If an extension point is missing from the plugin API, propose adding the extension point rather than hardcoding the workflow in core.

---

## Pull Request Rules

### 1. Branch & Scope

- Fork the repository and create a branch from `main` using a clear prefix (`fix/...`, `feat/...`, `docs/...`, `refactor/...`).
- Keep each PR focused on **one logical change**. Avoid bundling unrelated refactors, formatting sweeps, or unrequested dependency bumps.

### 2. Code & Design Standards

- Follow [docs/coding-standards.md](docs/coding-standards.md) and [docs/design.md](docs/design.md).
- Preserve existing comments and documentation unless your change makes them inaccurate.
- Do not introduce platform-specific regressions; ensure shared features degrade gracefully or work across supported platforms (Windows, macOS, Linux).

### 3. Tests & Quality Checks

Every PR must pass the repository checks before review:

```bash
npm run format:check
npm run lint
npm run typecheck
npm run test
```

- **Bug fixes** should include a regression test that fails before the fix and passes after.
- **New features** should include unit or integration tests covering the core behavior and edge cases. See [docs/testing.md](docs/testing.md).

### 4. QA Evidence

In your PR description, include:

- A clear summary of **what changed and why**.
- The **commands you ran** and their results.
- **Screenshots or a short recording** for any UI or visual change. See [docs/qa.md](docs/qa.md).
- If you used an AI coding agent to help author the change, verify the final behavior yourself before submitting.

---

## Community & Conduct

- Be respectful, constructive, and direct in issues, discussions, and code reviews.
- Focus feedback on the code and user experience.
- Respect maintainers' and contributors' time by keeping issues reproducible and PRs well-tested.

---

## License

By contributing to Luna ADE, you agree that your contributions will be licensed under the [Apache License, Version 2.0](LICENSE).
