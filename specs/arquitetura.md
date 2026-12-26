# Arquitetura

## Stack

| Camada | Escolha |
|---|---|
| Núcleo | Go 1.26+ |
| Janela | Wails v3 (GTK4 + WebKitGTK 6.0 no Linux) |
| Frontend | Svelte 5 + TypeScript + Vite |
| Protocolo de agentes | ACP v1 (JSON-RPC 2.0 sobre stdio), biblioteca `github.com/coder/acp-go-sdk` |
| Terminal | PTY (`creack/pty`) + xterm.js |
| Banco | SQLite, driver `modernc.org/sqlite` |
| Git / PR | binários `git` e `gh` do sistema |

Versões de bibliotecas são fixadas no `go.mod` / `package.json` no marco que as introduzir, após conferência.

## Camadas

```
frontend (Svelte)
   │ bindings e eventos Wails
app        adaptação Wails: valida entrada, chama serviços
   │
services   sessões, projetos, diffs, git, aprovações
   │
drivers    acp | terminal        store (SQLite)
   │
processos externos: adaptador ACP, claude, git, gh
```

Regras de dependência:
- `services` não importa Wails; é testável sem janela.
- `drivers` e `store` são usados por `services` através de interfaces.
- O frontend não executa comandos nem acessa o disco; tudo passa por `app`.

## Pastas

```
cmd/luna/                 main
frontend/embed.go         embute o frontend compilado no binário
internal/app/             bindings Wails
internal/core/            tipos de domínio
internal/services/        session, project, conversation, review (diffs), approval
internal/drivers/         driver.go, acp/, terminal/
internal/store/           sqlite/, secrets/
internal/git/             chamadas ao git
frontend/src/lib/         components/, stores/, api/
specs/
```

## Repositório

- Público, `GuilhermeFelix95/luna-ade`, Apache 2.0. Documentos públicos em inglês (README também em português); specs em português.
- `main` protegida: só por pull request, com o CI verde e uma aprovação; o administrador pode passar pela aprovação nos próprios PRs.
- CI (`.github/workflows/ci.yml`): um job em `ubuntu-24.04` que roda `make verify`. Actions fixadas por commit.
- Linux é a plataforma suportada. Windows (x64) e macOS (arm64 e amd64) são **beta**: ver [Windows e macOS](#windows-e-macos-beta).

## Distribuição e atualização

- Uma tag `vX.Y.Z` dispara `.github/workflows/release.yml`, que roda `make verify`, gera os arquivos (`scripts/darwin.sh` num runner macOS; `scripts/dist.sh`, que chama `scripts/windows.sh`, no Linux), assina (`scripts/sign.sh`) e publica a release. Os arquivos beta têm `beta` no nome.
- Arquivos: `install.sh` (instala em `~/.local/bin`, onde a Luna se atualiza sozinha), `luna-install-linux-amd64.tar.gz`, `luna_amd64.deb`, `luna-linux-amd64.tar.gz` (o que a atualização baixa), `update.json` e `SHA256SUMS`.
- `update.json` descreve a versão e traz a assinatura ed25519ph. A chave pública fica em `cmd/luna/updates.pub`; a privada, só com o mantenedor e no segredo `UPDATE_KEY` do ambiente `release`, liberado apenas para tags de versão.
- A versão entra no programa só no build de release; o build feito do código não se atualiza.
- A atualização usa o `pkg/updater` do Wails: baixa ao lado do programa, confere a assinatura, troca o arquivo e reabre.
- `install.sh` confere o `SHA256SUMS` da mesma release; não verifica a assinatura.

## Windows e macOS (beta)

| Ponto | Linux | Windows | macOS |
|---|---|---|---|
| Fim dos processos | grupo + `/proc` | job object + árvore por pai | grupo + `sysctl` |
| Terminal | PTY | ConPTY | PTY |
| Lixeira | `gio trash` | Lixeira (`SHFileOperationW`) | `/usr/bin/trash` (macOS 14+) |
| Dados | `~/.local/share/luna` | `%LOCALAPPDATA%\luna` | `~/Library/Application Support/luna` |
| Shell da aba de terminal | `$SHELL` | PowerShell | `$SHELL` |
| Colar imagem/arquivo | GTK | só o que o WebView entrega à página | idem |

- Windows: um console oculto é criado ao abrir, para os programas filhos não piscarem janelas. Programas `.cmd` (instalados por npm) rodam via `cmd.exe`; argumentos com `& | < > ^ % ! "` são recusados.
- macOS: o `PATH` é completado com Homebrew e `~/.local/bin`; a assinatura é só ad-hoc (sem conta Apple).
- O CI roda a suíte completa só no Linux; no Windows e no macOS compila e testa os pacotes de sistema. O comportamento da interface nesses dois não foi verificado.

## Segurança

- Argumentos de processo sempre como lista; nunca montar comando em shell.
- Caminhos vindos da UI ou do agente são resolvidos (symlinks incluídos) e validados contra o worktree da sessão antes de a Luna ler ou escrever.
- Saída de agente é dado não confiável: renderizar Markdown sem HTML cru, sem carregar recursos remotos; CSP restritiva no WebView.
- Links abrem no navegador externo, só `http` e `https`.
- A Luna não guarda segredos; nada de credencial em SQLite, log ou frontend.
- Sem telemetria e sem porta de rede exposta fora de `127.0.0.1`; servidores MCP locais (`luna-question`, `luna-plugins`) exigem token aleatório por execução, validam `Host` local, rejeitam `Origin` e limitam o corpo da requisição.
- Worktree **não é sandbox**: o agente continua com o acesso do usuário. A UI e a documentação dizem isso.

## Desempenho (orçamento, sem contar os processos dos agentes)

| Métrica | Limite | Como medir |
|---|---|---|
| Instalador (`.deb`, WebKitGTK como dependência do sistema) | ≤ 30 MB | tamanho do arquivo |
| RAM ociosa | ≤ 250 MB | soma de PSS da Luna e dos processos WebKit, 30 s após abrir, sem sessão |
| Abertura | < 1 s | do exec à primeira tela desenhada |

Comandos: `make build`, `make test`, `make verify`, `make deb`, `make measure`.

### Medição do M1 (2026-12-23, Ubuntu 26.04, WebKitGTK 2.52.6, sem sessão)

| Métrica | Medido | Limite na medição |
|---|---|---|
| Instalador | 4,1 MB | 30 MB |
| Abertura | 237 a 632 ms | 1 s |
| RAM ociosa, padrão | 206 a 210 MB | 150 MB, **estourado** |
| RAM com `WEBKIT_DISABLE_COMPOSITING_MODE=1` | 175 a 183 MB | 150 MB, **estourado** |

O limite de RAM foi elevado de 150 para **250 MB** em 2026-12-23: a base do WebKitGTK não cabe em 150 MB. A composição gráfica do WebKit fica ligada (padrão).

### Medição do M2 (2026-12-23, mesma máquina, sem sessão aberta)

| Métrica | Medido | Limite |
|---|---|---|
| Instalador | 5,9 MB | 30 MB |
| Abertura (3 leituras válidas) | 475 a 810 ms | 1 s |
| RAM ociosa | 205 MB | 250 MB |

### Medição do M3 (2026-12-23, mesma máquina, sem sessão aberta)

| Métrica | Medido | Limite |
|---|---|---|
| Instalador | 6,2 MB | 30 MB |
| Abertura | 346 a 387 ms | 1 s |
| RAM ociosa | 206 a 210 MB | 250 MB |

### Medição do M4 (2026-12-23, mesma máquina, sem sessão aberta)

| Métrica | Medido | Limite |
|---|---|---|
| Instalador | 6,2 MB | 30 MB |
| Abertura | 353 a 366 ms | 1 s |
| RAM ociosa | 208 a 210 MB | 250 MB |

### Medição do M5 (2026-12-23, mesma máquina, sem sessão aberta)

| Métrica | Medido | Limite |
|---|---|---|
| Instalador | 6,2 MB | 30 MB |
| Abertura | 349 a 356 ms | 1 s |
| RAM ociosa | 208 a 210 MB | 250 MB |

Saída de agente e terminal é agrupada antes de ir à UI (no máximo ~60 eventos por segundo por sessão); listas longas usam renderização virtual; só a sessão visível é renderizada.

## Ferramentas

| Função | Go | Frontend |
|---|---|---|
| Testes | `go test` | `node --test` (lógica fora dos componentes) |
| Lint | `go vet` | Oxlint (só `<script>`; ainda não analisa template Svelte) |
| Formatação | `gofmt` | Oxfmt com a opção `svelte` habilitada |
| Tipos | compilador Go | `svelte-check` com TypeScript 7 (tsgo); suporte experimental |
| Compilação | `go build` | compilador Svelte + Vite padrão (Oxc) |

A última linha é uma exceção aprovada (2026-12-23) à regra global de usar SWC.

## Ambiente de desenvolvimento

Dependências de compilação no Linux (Wails CLI 3.2.0 via `go install`):

```bash
sudo apt install build-essential pkg-config libgtk-4-dev libwebkitgtk-6.0-dev
```

## Referências

- Wails v3: https://v3.wails.io/quick-start/installation/
- ACP: https://agentclientprotocol.com/protocol/v1/overview
- Adaptador Claude: https://github.com/agentclientprotocol/claude-agent-acp
- Oxc: https://oxc.rs/compatibility
- svelte-check: https://www.npmjs.com/package/svelte-check

## Motor Luna — implementação em andamento

O pacote `internal/agent` reúne o loop do agente, limites compartilhados, adaptadores de provedores, ferramentas e registro de provedores; `internal/drivers/native` adapta eventos e aprovações ao contrato de conversas existente. Credenciais dos provedores do motor são uma exceção aprovada à regra anterior sobre segredos: usam o cofre do sistema, ou memória volátil se o cofre não estiver disponível; jamais SQLite ou logs.
