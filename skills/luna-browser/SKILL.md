---
name: luna-browser
description: Control Luna's embedded browser for navigating pages, testing web apps, taking annotated screenshots, reading console/network logs, and interacting with elements via @e refs. Use when opening, testing, inspecting, or automating web pages inside Luna.
user-invocable: true
argument-hint: "<url or task>"
---

# Luna Embedded Browser

Use Luna's **built-in embedded browser** — NEVER launch an external system browser (Chrome, Edge, Firefox, or standalone Playwright) when asked to browse, inspect, or test a page inside Luna.

Prefer the built-in `browser_*` MCP tools (`browser_list_tabs`, `browser_new_tab`, `browser_navigate`, `browser_snapshot`, `browser_click`, `browser_fill`, `browser_screenshot`, `browser_pdf`, `browser_logs`, `browser_cookies`) when available, or use the `luna browser` CLI commands below.
All `luna browser` commands target the **active embedded browser tab** automatically — pass `--tab <browserId>` only when targeting a specific tab.

## Typical Workflow

1. **Open or navigate to a URL** (automatically opens a new tab if none is open):
   ```bash
   luna browser goto http://localhost:3000
   ```
2. **Inspect interactive elements** and get `@e1`, `@e2`, ... refs:
   ```bash
   luna browser snapshot -i
   ```
3. **Interact using refs** (actions automatically report `effects` when URL/title changes or console errors fire):
   ```bash
   luna browser fill @e2 "user@example.com"
   luna browser click @e5
   ```
4. **Check only what changed** with incremental delta snapshots:
   ```bash
   luna browser snapshot -i --delta
   ```
5. **Debug visually or inspect logs**:
   ```bash
   luna browser screenshot --annotate --out page.png
   luna browser console --level error
   luna browser network --url /api/
   ```

## Command Reference

- **Tabs & navigation**: `tabs`, `new [url]`, `goto <url>`, `back`, `forward`, `reload`, `close`
- **Inspection**: `snapshot [-i|--interactive] [--delta] [--selector <css>] [--depth <n>]`, `screenshot [--full-page] [--annotate] [--out <path>]`, `pdf [--out <path>]`
- **Interaction**: `click <ref> [--button left|right|middle] [--double]`, `fill <ref> <value>`, `type <text> [--ref <ref>]`, `keypress <key> [--ref <ref>]`, `select <ref> <value>`, `check <ref> [--uncheck]`, `focus <ref>`, `hover <ref>`, `scroll [--ref <ref>] [--dx <n>] [--dy <n>]`, `wait [--text <text>] [--url <url>] [--timeout <ms>]`
- **Diagnostics & state**: `eval <fn> [--ref <ref>]`, `console [--level <level>] [--limit <n>]`, `network [--url <pattern>] [--limit <n>]`, `cookie [--action get|set|clear] [--url <url>] [--name <name>] [--value <value>]`

## Security

- Cookies operate on the active tab's isolated session partition.
- Saved user passwords are encrypted via OS `safeStorage` and are never exposed to `luna browser` or `browser_*` tools.
