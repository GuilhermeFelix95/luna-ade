# 更新日志

## 1.0.1 - 2026-12-08

- **工作区脚本与隧道：** 在各个 worktree 中按需启动和停止 `luna.json` 工作区脚本，支持独立端口分配、健康检查与服务隧道。

### 修复

- 修复代理消息流在内容尺寸变化后保留旧行高的问题
- 修复葡萄牙语（`pt-BR`）本地化资源在启动时无法加载的问题
- 修复 AMOLED 纯黑主题中标签页与背景层对比度不足的问题
- 修复 Windows 默认终端 Shell 路径解析问题
- 修复 Windows 下 ConPTY 启动较慢时终端提前退出的问题
- 修复已配置 Muse CLI 时账号状态检查与登录检测失败的问题
- 修复 Muse Web 提供商无法读取消息和斜杠命令提示词的问题
- 修复 `luna hub init` 在未提供自定义校验器时出错的问题

## 1.0.0 - 2026-12-07

### 亮点

- **Luna ADE** 首次公开发布（`v1.0.0`，Apache-2.0）。
- 多提供商代理工作区（Claude Code、Codex、GitHub Copilot、OpenCode、Pi、Antigravity、Muse Code 及 ACP/自定义提供商）。
- 支持隔离 Git worktree 中的并行代理、分屏面板、集成 PowerShell/Shell 终端、内置浏览器与 Muse Personal Connector。
- 内置 GTA VI 深色与浅色主题、应用内确认弹窗与分栏项目启动器。
