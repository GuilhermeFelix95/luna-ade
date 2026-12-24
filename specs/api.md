# API

## Extensão por terceiros

Um agente novo é um **processo externo que fala ACP** por stdio, registrado nas configurações (nome, comando, argumentos, variáveis de ambiente). A interface Go abaixo é interna e pode mudar sem aviso.

## Interface interna de driver

```go
type Driver interface {
    Info() AgentInfo // id, nome, modo: "acp" | "terminal"
    Start(ctx context.Context, cfg StartConfig) (Run, error)
}

type StartConfig struct {
    SessionID string
    Dir       string   // worktree da sessão
    Env       []string
    ResumeID  string   // vazio = sessão nova
}

type Run interface {
    Events() <-chan Event // fechado quando o processo termina
    Stop() error
}

// Implementado só pelo driver ACP.
type Conversation interface {
    Run
    Prompt(ctx context.Context, text string) error
    Cancel() error
    Respond(requestID, optionID string) error
}

// Implementado só pelo driver terminal.
type Terminal interface {
    Run
    Write(p []byte) error
    Resize(cols, rows uint16) error
}
```

`Event` é um de: `Message`, `Thought`, `ToolCall`, `Plan`, `PermissionRequest`, `TurnEnd`, `Output` (terminal), `Exit`, `Error`.

## Uso do ACP (cliente)

| Método | Uso |
|---|---|
| `initialize` | versão 1 do protocolo; a Luna **não** declara as capacidades `fs` nem `terminal` no MVP |
| `authenticate` | quando o agente exigir |
| `session/new` | `cwd` = worktree |
| `session/load` / `session/resume` | só se o agente anunciar a capacidade |
| `session/prompt` | envio do usuário |
| `session/update` | mensagens, chamadas de ferramenta, plano |
| `session/request_permission` | vira aprovação na UI |
| `session/cancel` | botão Parar |

## Claude Code

| Modo | Como | Autenticação |
|---|---|---|
| Conversa (ACP) | executável standalone do `claude-agent-acp`, instalado à parte (não precisa de Node) | chave de API do usuário |
| Terminal | binário `claude` original, sem modificação | login do próprio usuário (assinatura ou chave) |

- `CLAUDE_CODE_EXECUTABLE` aponta para o `claude` já instalado; o adaptador exige 2.1.327 ou mais novo.
- A Luna localiza os executáveis, mostra o caminho e a versão, e não os baixa sozinha no MVP.
- O adaptador carrega hooks e configurações da pasta **sem o diálogo de confiança** do Claude Code. Ver regra de confiança em [regras-de-negocio.md](regras-de-negocio.md).

## Contrato UI ↔ núcleo

Chamadas (bindings Wails):

| Serviço | Métodos |
|---|---|
| Projects | `List`, `Add()`, `Init()`, `Trust(id)`, `Remove(id)` |
| Sessions | `List`, `Create(projectID, agentID, title)`, `Start(id, cols, rows)`, `Attach(id)`, `Write(id, data)`, `Resize(id, cols, rows)`, `Stop(id)`, `Archive(id)`, `Unarchive(id)`, `DeletePreview(id)`, `Delete(id)`; no M3: `Prompt(id, text)`, `Cancel(id)` |
| Approvals (M3) | `Respond(sessionID, requestID, optionID)` |
| Diffs (M4) | `Files(id)`, `File(id, path)`, `Accept(id, path)`, `Reject(id, path)` |
| Git (M5) | `Commit(id, message)`, `Push(id)`, `CreatePR(id, title, body)` |
| Agents (M3) | `List`, `Check(id)`, `SetSecret(id, value)`, `DeleteSecret(id)` |
| Settings | `Get`, `Set` |

Nenhum método recebe um caminho da UI: `Add` abre o seletor de pasta nativo no Go e `Init` age só sobre a pasta que `Add` recusou por não ter git.

`Attach` devolve a saída recente e o número `seq` do último bloco; a UI assina `terminal.output` antes e descarta blocos com `seq` já incluído.

Não existe método que devolva um segredo para a UI.

Eventos (núcleo → UI): `session.status`, `session.event`, `terminal.output`, `diff.changed`, `approval.requested`, `approval.resolved`.

Erros: a mensagem da exceção contém o `code`, estável (`not_a_repo`, `untrusted_project`, `agent_not_found`, `auth_required`, `dirty_worktree`, `path_outside_worktree`, `git_failed`, `not_running`, `no_commits`, `not_found`, `project_has_sessions`, `internal`).
