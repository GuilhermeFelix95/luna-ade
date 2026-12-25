# API

## Extensão por terceiros

Um agente novo é um **processo externo que fala ACP** por stdio, registrado nas configurações (nome, comando, argumentos, variáveis de ambiente). A interface Go abaixo é interna e pode mudar sem aviso.

Plugins que mudam a própria Luna são outra coisa: ver [plugins.md](plugins.md).

## Interface interna de driver

```go
// Terminal: CLI ou shell num PTY.
type Driver interface {
    Start(ctx context.Context, cfg StartConfig) (Terminal, error) // Dir, Env, Cols, Rows
}
type Terminal interface {
    Events() <-chan Event // fechado quando o processo termina
    Write(p []byte) error
    Resize(cols, rows uint16) error
    Stop() error
}

// Conversa: agente ACP.
type Converser interface {
    Open(ctx context.Context, cfg ConversationConfig) (Conversation, error) // Dir, ResumeID, AllowAll
}
type Conversation interface {
    Events() <-chan Event
    Prompt(text string, files []File, more ...string) // assíncrono; TurnEnd avisa o fim
    Cancel() error
    Respond(requestID, optionID string) error // só aceita opção oferecida
    Options() core.ModelOptions // modelos e effort oferecidos e em uso
    Commands(ctx context.Context) []core.Command // skills e comandos publicados pelo agente
    SetOption(ctx context.Context, kind, value string) error // "model" ou "effort"
    Stop() error
    Ref() string // id da conversa no agente
    Resumed() bool
}
```

`Event` é um de: `Text` (mensagem ou raciocínio), `ToolCall`, `Plan`, `Permission`, `TurnEnd`, `Output` (terminal), `Exit`.

## Uso do ACP (cliente)

| Método | Uso |
|---|---|
| `initialize` | versão 1 do protocolo; a Luna **não** declara as capacidades `fs` nem `terminal` no MVP |
| `authenticate` | quando o agente exigir |
| `session/new` | `cwd` = worktree |
| `session/resume` | só se o agente anunciar a capacidade; se falhar, abre conversa nova e avisa. `session/load` não é usado (o histórico é o da Luna) |
| `session/set_mode` | põe o agente no modo escolhido logo após abrir e de novo após trocar o modelo; sem esse modo, a conversa não abre |
| `session/set_config_option` | modelo (categoria `model`) e effort (categoria `thought_level`) |
| `session/prompt` | envio do usuário |
| `session/update` | mensagens, chamadas de ferramenta, plano |
| `session/request_permission` | vira aprovação na UI |
| `session/cancel` | botão de parar |

Mensagem enviada com um turno em andamento fica numa fila em memória e vai, uma por vez, quando ele termina. Se o turno falhar, a fila volta para a caixa. Métodos para a UI: `Sessions.Queue`, `Sessions.Unqueue`, `Sessions.Rename`; eventos `session.queue` e `session.returned`.

## Claude Code

| Modo | Como | Autenticação |
|---|---|---|
| Conversa (ACP) | executável standalone do `claude-agent-acp`, instalado à parte (não precisa de Node) | login que o usuário fez no `claude` (assinatura) |
| Terminal (só sessões antigas) | binário `claude` original, sem modificação | login do próprio usuário |

- Ambiente do processo: o da Luna sem `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN` e `CLAUDE_CODE_OAUTH_TOKEN`, mais `CLAUDE_CODE_EXECUTABLE`.
- `CLAUDE_CODE_EXECUTABLE` aponta para o `claude` já instalado; o adaptador exige 2.1.327 ou mais novo.
- Conferido na versão 0.119.2 do adaptador (código-fonte). Instalação: arquivo `claude-agent-acp-linux-x64.tar.gz` (~244 MB) das [releases](https://github.com/agentclientprotocol/claude-agent-acp/releases), com `claude-agent-acp` e `claude` na mesma pasta; a Luna o procura no `PATH` e em `~/.local/bin`.
- A Luna localiza os executáveis, mostra o caminho e a versão, e não os baixa sozinha no MVP.
- O adaptador carrega hooks e configurações da pasta **sem o diálogo de confiança** do Claude Code. Ver regra de confiança em [regras-de-negocio.md](regras-de-negocio.md).

## Contrato UI ↔ núcleo

Chamadas (bindings Wails):

| Serviço | Métodos |
|---|---|
| Projects | `List`, `Add()` (devolve o id, vazio se cancelado), `Remove(id)` |
| Sessions | `List`, `Create(projectID, agentID, title, allowAll, isolate)` (`projectID` vazio: sessão sem projeto, numa pasta própria; `isolate` é recusado), `Inspect(projectID)` (`canIsolate`, `canUndo`), `Start(id, cols, rows)`, `Attach(id)`, `Write(id, data)`, `Resize(id, cols, rows)`, `Stop(id)`, `Archive(id)`, `Unarchive(id)`, `DeletePreview(id)`, `Delete(id)`, `Prompt(id, text, files)`, `PickAttachments()`, `AttachPasted(name, base64)`, `Detach(fileID)`, `Cancel(id)`, `Respond(id, requestID, optionID)`, `History(id)`, `HistoryPage(id, beforeSeq, limit)` (últimos itens antes de `beforeSeq`, ou os mais recentes com zero; padrão 40, máximo 200; devolve `items` e `hasMore`), `Context(id)` (tokens usados e tamanho da janela; zero se o agente não informou; evento `session.context`), `Options(agentID, sessionID)`, `Choose(agentID, sessionID, kind, value)`, `Commands(agentID, sessionID)`, `Switch(id, agentID)`, `Isolate(id)` (leva uma conversa da pasta para uma cópia, sem volta; `busy` durante um turno) |
| Diffs (em Sessions) | `Files(id)`, `FileDiff(id, path)`, `Accept(id, path, fingerprint)`, `Reject(id, path, fingerprint)`, `Edit(id, path)` |
| Git (em Sessions) | `Publication(id)`, `Commit(id, message)`, `Push(id, head, url)`, `CreatePR(id, title, body)` (devolve a URL do PR) |
| Settings | `Get()` (caminhos e versões), `PickPath(programa)` (seletor nativo) |

Nenhum método recebe um caminho da UI: `Add` abre o seletor de pasta nativo no Go e `Init` age só sobre a pasta que `Add` recusou por não ter git.

`Attach` devolve a saída recente e o número `seq` do último bloco; a UI assina `terminal.output` antes e descarta blocos com `seq` já incluído.

Não existe método que devolva um segredo para a UI.

Eventos (núcleo → UI): `session.status`, `session.item` (item novo ou alterado; vale a maior `rev`), `terminal.output`, `shell.exit`, `session.open` (clique num aviso do sistema; leva só o id da sessão), `session.prep` (andamento do preparo da cópia). Não há `diff.changed`: o painel reconsulta após ferramenta do agente, saída do terminal (no máximo a cada 1,5 s), mudança de status, foco da janela e "Atualizar".

Erros: a mensagem da exceção contém o `code`, estável (`not_a_folder`, `not_isolated`, `no_undo`, `agent_not_found`, `dirty_worktree`, `path_outside_worktree`, `git_failed`, `not_running`, `no_commits`, `not_found`, `adapter_not_found`, `busy`, `agent_failed`, `agent_timeout`, `file_changed`, `unsupported_file`, `editor_not_found`, `no_remote`, `empty_message`, `nothing_to_commit`, `wrong_branch`, `no_identity`, `repo_changed`, `login_required`, `codex_not_found`, `codex_adapter_not_found`, `opencode_not_found`, `gh_unavailable`, `not_pushed`, `project_has_sessions`, `bad_command`, `prep_failed`, `internal`).

## Agentes de conversa (M6)

| `agentID` | Processo | Credencial | Modo "pedir" / "tudo" |
|---|---|---|---|
| `claude-acp` | `claude-agent-acp`, `CLAUDE_CODE_EXECUTABLE` | `claude auth login` | `session/set_mode`: `default` / `bypassPermissions` |
| `codex-acp` | `codex-acp` ([agentclientprotocol/codex-acp](https://github.com/agentclientprotocol/codex-acp)), `CODEX_PATH` | `codex login` | `session/set_mode` e `INITIAL_AGENT_MODE`: `read-only` / `agent-full-access` |
| `opencode-acp` | `opencode-cli acp` | `opencode auth login` | `OPENCODE_CONFIG_CONTENT`, `OPENCODE_DISABLE_PROJECT_CONFIG=1` e `OPENCODE_DISABLE_FILEWATCHER=1` (sem instância de inotify livre, o vigia impede a conversa de abrir; medido em 2026-12-24, OpenCode 2.6.7) |
| `antigravity-acp` | `agy acp` (`--dangerously-skip-permissions` em "Permitir tudo") | `agy login` | remove `GEMINI_API_KEY` e `GOOGLE_API_KEY` |

Se o agente não oferece o modo pedido, a conversa não abre. O OpenCode procurado é `/usr/share/opencode/opencode-cli` ou `~/.opencode/bin/opencode`; `opencode` no PATH fica por último, porque o app desktop instala uma janela com esse nome.

## Conexões e janela

| Serviço | Métodos |
|---|---|
| Settings | `Connections()` → `{claude, codex, openCode, antigravity}`, cada um `connected`, `disconnected` ou `missing`; `StartLogin(program, cols, rows)` (só `codex`, `opencode` e `agy`), `WriteLogin(data)`, `StopLogin()` |
| Window | `OpenAs()` → `chat` ou `term`; `SetOpenAs(value)` |
| Window | `Notices()` → ligado ou não; `SetNotices(on)`. Os avisos saem do Go (D-Bus); a UI não escolhe título nem texto |
| Usage | `Programs()`, `Get(program)` (`claude`, `codex` ou `opencode`; nunca recebe caminho) |
| Updates | `Check()`, `Run(program)` (`claude` ou `codex`; nunca recebe caminho) |
| Window | `Ready()`, `Layout()`, `SetLayout({left, right, width})` |
| Window | `Panes()` → `{keys, focus}`; `SetPanes({keys, focus})`: a grade. Cada chave é o id de uma sessão ou, para uma ainda não criada, o do projeto (`-` sem projeto), com `~n` quando há mais de uma. O núcleo descarta o que não tem esse formato e o que passa de 4 |

Eventos: `login.output` `{data}` (base64) e `login.exit` `{exitCode}`.

Instalação testada do adaptador do Codex: `npm install --ignore-scripts --omit=optional @agentclientprotocol/codex-acp@2.17.0` em `~/.local/share/codex-acp/2.17.0`, com link em `~/.local/bin/codex-acp`.

## Plugins

`Plugins.List`, `Safe`, `SetEnabled(id, ligado)`, `Load(id)`, `Publish(id, compilados)`, `Theme`, `SetTheme`, `OpenFolder`, `Call(id, método, parâmetros em JSON)` (programa em Go), `Install(endereço git)`, `CheckUpdate(id)`, `Update(id, commit confirmado)`. O código compilado é servido em `/plugins/<id>/<rodada>/<arquivo>`, só de memória e só de plugin ligado; a rodada muda a cada carregamento.

## Ações e imagens

O item `tool` leva `input`, `output` (até 8 KB cada) e `images`, nomes `sessão/arquivo` servidos em `/session-images/`. Os arquivos ficam em `images/` na pasta de dados e são apagados com a sessão. Mensagens do agente com `messageId` diferente viram itens separados.

## Modelo e effort

- Os três adaptadores publicam as listas em `configOptions` de `session/new` e `session/resume` (conferido em 2026-12-24 com `claude-agent-acp` 0.119.2, `codex-acp` 2.17.0 e `opencode-cli acp`).
- Sem sessão aberta, a Luna abre o agente numa pasta temporária vazia, lê as listas, encerra e guarda a resposta enquanto roda (uma por agente e modelo). Nenhuma mensagem é enviada.
- A escolha é salva em `settings` (`<agentID>_model`, `<agentID>_effort`) e aplicada ao abrir o agente; valor que ele não oferece mais é ignorado.

## Menu @

- Modelos, effort e a lista vêm salvos do banco e são conferidos em segundo plano, uma vez por abertura (evento `agent.catalog` se mudarem).
- A lista vem de `available_commands_update`. Com a sessão rodando, inclui o que é do projeto; antes disso vem de um agente aberto numa pasta vazia (só o que vale em qualquer pasta), para não carregar configuração do projeto sem uma sessão.
- `@luna-plugin` é da própria Luna e vem primeiro: a mensagem segue com o guia de plugins ([plugins.md](plugins.md)); o histórico guarda só o digitado.
- Todos os comandos oficiais da Luna (`luna-*`) aparecem sempre primeiro por padrão no menu `@`, antes das skills do agente.
- `@luna-question` ([question.md](question.md)): entrega o guia de entrevista e a ferramenta MCP `ask_question` para exibir o seletor inline na conversa.
- No envio, `@nome` conhecido vira `/nome` (ou `$nome`, nas skills do Codex). O histórico guarda o que foi digitado. Outros `@` ficam como estão.

## Sessões no terminal

Os agentes `claude-terminal`, `codex-terminal`, `opencode-terminal` e `antigravity-terminal` rodam `claude`, `codex`, `opencode` e `agy` na pasta da sessão, só com os argumentos de retomada abaixo. `allowAll` é sempre falso: as permissões são as da própria CLI.

### Retomar a conversa

O ID fica em `agent_ref`. Da pasta das CLIs a Luna lê só IDs, pastas e datas, nunca o que foi dito.

| CLI | ID | Argumentos | Verificado em 2026-12-24 |
|---|---|---|---|
| Claude | a Luna cria | `--session-id <id>`; `--resume <id>` quando já existe `projects/*/<id>.jsonl` | opções na ajuda (2.1.358) e layout dos arquivos; CLI falsa na janela |
| OpenCode | a Luna cria (`ses_…`) | `--session <id>` (abre ou cria) | CLI real 2.6.7 |
| Codex | lido ao encerrar, da primeira linha do `rollout-*.jsonl` (`codex-tui`, mesma pasta, criado nesta execução) | `resume <id>` | formato do arquivo 0.180.0 |
| Antigravity | lido ao encerrar de `cache/last_conversations.json` | `--conversation <id>` | **não testado com o `agy` real** |

Duas sessões da mesma CLI na mesma pasta ao mesmo tempo: o Codex abre a lista (`resume`); o Antigravity fica com o ID que já tinha. Trocar de conversa dentro do Claude ou do OpenCode não muda o ID guardado.

## Navegador

`Sessions.BrowserOn(id)`, `Sessions.BrowserOff(id)`, `Browser.Status()`, `Browser.SetAddress(endereço)` (só desta máquina), `Browser.Open()`. Regras em [navegador.md](navegador.md).

## Primeiro commit

`Sessions.Inspect` devolve `needsCommit`. `Sessions.FirstCommitPreview(projeto)` lista o que entraria; `Sessions.CreateFirstCommit(projeto)` cria o commit, só após a confirmação.

## Arquivos

Todos recebem a sessão e só alcançam a pasta dela. `Sessions.Browse(id, pasta, mostrarIgnorados)`, `Sessions.ReadFile(id, caminho)` (`text`, `image`, `binary` ou `gone`), `Sessions.Existing(id, nomes)` (quais nomes da conversa são arquivos) e `Sessions.EditFile(id, caminho)`.

## Escolhas lembradas

`Window.Choices` / `Window.SetChoices`: CLI, permissão da nova sessão e aba da barra direita.

## Editar arquivos

`Sessions.ReadFile` devolve também `print` (identifica o texto lido). `Sessions.SaveFile(id, caminho, texto, print)` devolve o novo `print`; recusa com `file_changed` se o disco mudou e `no_permission` sem permissão de escrita. `Window.SetUnsaved(sim)` faz o fechar da janela emitir `window.unsaved` em vez de fechar; `Window.Quit` fecha.

## Organizar arquivos

`Sessions.NewEntry(id, caminho, pasta)`, `Sessions.Move(id, de, para)` e `Sessions.Trash(id, caminho)` recebem caminhos relativos à pasta da sessão. `Sessions.Folders(id)` lista até 500 pastas não ignoradas, como destinos de "Mover para…". Erros: `already_exists`, `bad_name`, `protected_path` (`.git`), `path_outside_worktree`, `not_found`, `no_permission`, `trash_failed`. A lixeira é a do sistema, via `gio trash --`; a Luna nunca apaga de vez.

## Preparar a worktree

`Sessions.PrepSetup(projeto)` devolve o preparo salvo, os arquivos ignorados pelo git que podem ser marcados e a sugestão pelo arquivo de lock. `Sessions.SetPrep(projeto, arquivos, comando)` salva: caminhos relativos ao projeto (`path_outside_worktree` fora dele ou em `.git`) e um programa com argumentos, sem shell (`bad_command`). `Sessions.PrepState(id)`, `Sessions.StopPrep(id)` e `Sessions.SkipPrep(id)` (seguir sem preparar) valem para a sessão. O preparo roda sozinho antes do agente ou da CLI abrir; falha responde `prep_failed`.

## Agente adiantado

`Sessions.Wake(id)` (conversa aberta) e `Sessions.WakeNew(projeto, agente, permitirTudo, worktree)` (tela de sessão nova) abrem o agente antes da primeira mensagem. Nada aparece nem é guardado até uma mensagem adotá-lo; um erro só é mostrado no envio. Na tela nova há no máximo um esperando; com worktree só o programa inicia, e a conversa aguarda a pasta da cópia. Não vale para "Sem projeto", terminal, sessão com navegador ou cópia ainda por preparar.

O agente sem nada a fazer é encerrado após 2 minutos (30 minutos se não sabe retomar; aí a próxima mensagem leva o resumo da conversa). O status da sessão não muda. Nunca com turno em andamento, aprovação pendente ou fila.

## Anexos

- `PickAttachments()` abre o seletor do sistema e devolve `{files, tooBig}`. Arrastar e soltar chega pelo evento `attachments.dropped` (`target` é o `id` da caixa marcada com `data-file-drop-target`). `AttachPasted(name, base64)` recebe os bytes do que foi colado. `AttachClipboard()` é chamado num colar sem texto: o WebKitGTK anterior à 2.54.1 não entrega à página imagem nem arquivo copiados, então o núcleo os lê pelo GTK e só nesse momento. Nenhum método recebe caminho da interface.
- Cada arquivo é `{mark, id, name, image}`: `mark` é o marcador no texto (`img1`, `arq1`). Antes do envio a cópia fica em `images/staging/<id>/` (limpa ao abrir o app); no envio passa para `images/<sessão>/<id>/` e é apagada com a sessão. O núcleo relê nome e tipo da cópia, não confia no que a interface devolve.
- O driver ACP parte o texto depois de cada marcador: imagem vira bloco `image` se o agente anuncia `promptCapabilities.image`; o resto vira `resource_link` `file://` para a cópia.
- A fila guarda `{text, files}`; `Unqueue` apaga as cópias; `session.returned` devolve `messages`.
- A imagem é servida em `/session-images/<sessão ou staging>/<id>`.

## Atualização da Luna

Serviço `Self`. Nenhum método recebe endereço ou caminho.

| Método | Faz |
|---|---|
| `Build()` | `{version, manual}`; versão vazia: build do código |
| `Check()` | versão nova publicada, ou vazio |
| `Download()` | baixa e confere; progresso no evento `wails:updater:download-progress` (`written`, `total`) |
| `Cancel()` | interrompe o download |
| `Restart()` | reabre na versão nova; recusa com arquivos não salvos |
| `OpenPage()` | abre a página da release no navegador |

## Provedores de API do agente Luna — implementação em andamento

Serviço `APIProviders`: `List()` retorna metadados e estado de credencial; `Save(config, key)` cria ou altera perfil e aceita chave uma única vez, sem devolvê-la; `Delete(id)` remove o perfil e solicita remoção da credencial. Endpoints remotos exigem HTTPS; HTTP só é permitido em loopback. A API não expõe chave ou identificador do cofre em nenhuma resposta. O log de nível debug dos argumentos de chamadas deve permanecer desativado.

O perfil inclui `mcpServers: [{name, transport: "http"|"stdio", url, command, args}]`, validado em `Save` (regras em `motor-agente.md`).
