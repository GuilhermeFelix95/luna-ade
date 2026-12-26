# Luna

[![CI](https://github.com/GuilhermeFelix95/luna-ade/actions/workflows/ci.yml/badge.svg)](https://github.com/GuilhermeFelix95/luna-ade/actions/workflows/ci.yml) [![License](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)

Luna é um ADE (Agentic Development Environment) leve e open source. Permite rodar agentes de código em paralelo, revisar as alterações deles e manter terminal e git à mão, em uma janela de desktop.

A Luna não traz um agente próprio. Ela roda as CLIs de agentes de código já instaladas na sua máquina: Claude Code, Codex, OpenCode e Antigravity.

English: [README.md](README.md).

> **Status por plataforma:** Linux é a plataforma suportada. As versões para Windows e macOS são **beta**: compiladas e testadas em parte pelo CI, mas ainda não experimentadas pelo mantenedor em uma máquina real. Veja [Windows e macOS (beta)](#windows-e-macos-beta).

## Funcionalidades

- **Sessões paralelas**: várias sessões ao mesmo tempo, em até 4 painéis lado a lado.
- **Chat ou terminal**: cada sessão conversa com o agente pelo ACP (chat) ou roda a CLI do agente em um terminal embutido.
- **Cópias isoladas**: opcionalmente, a sessão roda em um git worktree e uma branch próprios.
- **Revisão de diffs**: aceite ou rejeite cada arquivo alterado; o que for rejeitado é salvo em backup antes.
- **Aprovações**: aprove ou negue as ações que o agente pedir, com "Pedir permissão" ou "Permitir tudo" por sessão.
- **Git**: faça commit dos arquivos aceitos, envie (push) e abra um pull request com a CLI `gh`, depois de confirmar.
- **Navegador de arquivos** da pasta da sessão, com edição de texto.
- **Anexos**: cole ou arraste imagens e arquivos para o chat.
- **Modelo e effort**: escolha provedor, modelo e effort por sessão.
- **Avisos**: notificações do sistema quando um agente precisa de atenção.
- **Plugins**: plugins locais para temas, comandos, botões e painéis laterais. Eles chegam desligados e precisam ser ligados explicitamente.
- **Controle de navegador**: o chat pode usar um navegador por meio de um servidor MCP (BrowserOS neo, `@luna-browser`).
- **Atualização dos agentes**: verifica novas versões do Claude Code e do Codex e só atualiza quando você clica.
- **Privacidade**: sem telemetria e sem porta de rede exposta fora de `127.0.0.1` (servidores MCP locais usam token aleatório por execução e rejeitam requisições com `Origin` ou `Host` inválido). A Luna não guarda credenciais; cada CLI mantém o próprio login.

A Luna não é uma sandbox. Worktrees isolam arquivos, mas o agente continua com o acesso do seu usuário.

## Aviso sobre o Claude

A conversa em chat com o Claude usa o `claude` instalado na sua máquina, com o seu login. Os [termos da Anthropic](https://code.claude.com/docs/en/legal-and-compliance) não permitem que apps de terceiros usem os planos Free, Pro ou Max: sua conta pode ser limitada, e o risco é seu. A sessão de terminal roda o `claude` original, sem modificação.

## Instalar (Linux x86_64)

```bash
curl -fsSL https://github.com/GuilhermeFelix95/luna-ade/releases/latest/download/install.sh | sh
```

Instala a Luna em `~/.local/bin`, onde ela se atualiza sozinha depois do seu clique. O `.deb` da página [Releases](https://github.com/GuilhermeFelix95/luna-ade/releases) só avisa que há versão nova.

## Requisitos (Linux)

- Go 1.26+
- Node 22+
- GTK4 e WebKitGTK 6.0
- Wails CLI 3.2.0
- As CLIs de agentes que você quiser usar (por exemplo, `claude`)
- Opcional: `git` e `gh` (para worktrees, commits e pull requests)

```bash
sudo apt install build-essential pkg-config libgtk-4-dev libwebkitgtk-6.0-dev
go install github.com/wailsapp/wails/v3/cmd/wails3@v3.2.0
```

## Windows e macOS (beta)

Baixe na [release mais recente](https://github.com/GuilhermeFelix95/luna-ade/releases/latest). Nada é assinado com certificado pago, então os dois sistemas avisam na primeira abertura.

- **Windows 10/11 (x64):** execute `luna-beta-setup-windows-amd64.exe` (instala só para o seu usuário). SmartScreen: *Mais informações → Executar assim mesmo*. Precisa do runtime WebView2 (já vem no Windows 11).
- **macOS 12+:** descompacte `luna-beta-darwin-arm64.zip` (Apple Silicon) ou `luna-beta-darwin-amd64.zip` (Intel), mova `Luna.app` para Aplicativos, abra uma vez e libere em *Ajustes do Sistema → Privacidade e Segurança → Abrir Mesmo Assim*. Mover arquivos para a Lixeira exige macOS 14.

## Compilar a partir do código

```bash
git clone https://github.com/GuilhermeFelix95/luna-ade.git
cd luna-ade
make run
```

`make run` compila o frontend e o binário em `bin/luna-dev` e depois abre a Luna.

A cópia compilada do código é a **Luna Dev**: ícone e dados próprios (`~/.local/share/luna-dev`), então pode ficar aberta junto com a Luna instalada.

## Comandos

| Comando | O que faz |
|---|---|
| `make build` | Compila `bin/luna-dev` |
| `make run` | Compila e abre a Luna |
| `make test` | Roda os testes de Go e do frontend |
| `make verify` | Compilação, testes, `gofmt`, `go vet`, Oxlint, Oxfmt e checagem de tipos |
| `make deb` | Gera um pacote `.deb` em `bin/` |
| `make measure` | Mede tamanho do pacote, abertura e memória ociosa |
| `make install-user` | Adiciona o atalho "Luna Dev" no menu, para o build desta pasta |

## Estrutura do projeto

```
cmd/luna/            ponto de entrada
frontend/            interface em Svelte 5 + TypeScript (embutida no binário)
internal/app/        bindings do Wails: valida entradas e chama os serviços
internal/services/   sessões, projetos, conversas, revisão e aprovações
internal/drivers/    drivers de agentes (acp, terminal)
internal/store/      persistência em SQLite
internal/git/        chamadas ao git
specs/               especificações (em português)
packaging/           empacotamento .deb
scripts/             script de medição
```

## Especificações

As especificações em [specs/](specs/README.md) descrevem arquitetura, regras de negócio, dados, API e interface. Estão em português. Leia antes de propor uma mudança.

## Contribuições

Veja [CONTRIBUTING.md](CONTRIBUTING.md) (em inglês).

## Segurança

Para reportar uma vulnerabilidade, veja [SECURITY.md](SECURITY.md) (em inglês). Não abra issue pública para problemas de segurança.

## Código de conduta

Veja [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) (em inglês).

## Licença

Apache License 2.0. Veja [LICENSE](LICENSE).
