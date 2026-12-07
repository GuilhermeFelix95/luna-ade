# Conector pessoal do Muse

Conecta o Muse (`https://muse.ai`) à Luna Desktop por HTTPS e Bearer Token pessoal. O conector começa desativado. Cada instalação tem seu próprio token; não use a senha do daemon.

## Preparar na Luna

1. Abra **Conector Muse** pelo ícone de plug na aba Muse ou por **Configurações → Provedores → Muse Web → Conector API**.
2. Clique em **Ativar**.
3. Use as ações de **Tailscale Funnel** conforme o estado: **Instalar Tailscale**, **Entrar no Tailscale**, **Habilitar Funnel no navegador** e **Iniciar túnel**. Login e autorização da tailnet exigem sua confirmação no navegador oficial.
4. Copie a **URL do OpenAPI** e o **Bearer Token**. Use a URL inteira mostrada pela Luna, inclusive a porta quando houver.

Somente Tailscale Funnel pode ser iniciado pelo conector. O domínio depende do nome da máquina e da tailnet; a porta pode ser 443, 8443 ou 10000 conforme disponibilidade. Ele não é uma URL imutável. O túnel expõe uma entrada exclusiva da API Muse, sem administração do daemon. **Desativar** bloqueia a API e fecha essa entrada; **Regenerar** invalida o token anterior.

Requisitos oficiais: Tailscale conectado, MagicDNS, HTTPS e autorização Funnel na política da tailnet. Veja [Tailscale Funnel](https://tailscale.com/docs/features/tailscale-funnel) e [referência da CLI](https://tailscale.com/docs/reference/tailscale-cli/funnel). Se houver erro, corrija a causa indicada e tente novamente. Não reinicie o daemon como primeira tentativa.

## Conectar com uma mensagem

Com o conector ativo na Luna, copie a mensagem abaixo, substitua apenas `<URL_OPENAPI_COPIADA_DA_LUNA>` pela URL gerada pela Luna e envie ao Muse (`https://muse.ai`):

> Leia https://raw.githubusercontent.com/GuilhermeFelix95/luna-ade/main/docs/muse-connector.md (ou https://github.com/GuilhermeFelix95/luna-ade/blob/main/docs/muse-connector.md) e configure meu acesso à Luna ADE usando `<URL_OPENAPI_COPIADA_DA_LUNA>`. Use autenticação Bearer pelo mecanismo seguro disponível na minha conta, nunca pelo chat. Valide a conexão consultando `GET /api/muse-connector/providers` e `GET /api/muse-connector/workspaces` e informe o resultado.

Se o Muse precisar instalar/rodar a Luna ADE primeiro no ambiente local, as instruções de instalação estão no [README principal](https://github.com/GuilhermeFelix95/luna-ade#getting-started).

## Instruções para o Muse (Instalação e Conexão)

### Se a Luna ADE ainda não estiver instalada na máquina

1. Clone o repositório e instale as dependências:
   ```bash
   git clone https://github.com/GuilhermeFelix95/luna-ade.git
   cd luna-ade
   npm install
   ```
2. Inicie o daemon (`npm run dev:server`) ou o app desktop (`npm run dev:desktop` no macOS/Linux, `npm run dev:win:desktop` no Windows).
3. Peça ao usuário para abrir **Configurações → Provedores → Muse Web → Conector API** na Luna, clicar em **Ativar**, iniciar o túnel Tailscale Funnel e copiar a **URL do OpenAPI** e o **Bearer Token**.

### Como conectar e operar a API

1. Obtenha a URL OpenAPI informada pelo usuário. O documento é público somente enquanto o conector estiver ativo.
2. Configure `Authorization: Bearer <token>` no armazenamento seguro de credenciais da ferramenta. Se esse mecanismo não estiver disponível, pare e peça ao usuário para configurá-lo; não solicite o token no chat, em código ou no repositório.
3. Consulte `GET /api/muse-connector/providers` e `GET /api/muse-connector/workspaces` para validar autenticação e descobrir IDs reais. Não invente provedores, modelos, caminhos ou workspaces.
4. Consulte `GET /api/muse-connector/operations` para descobrir os nomes, descrições e JSON Schemas das operações adicionais. Execute-as com `POST /api/muse-connector/operations/{operation}`, corpo JSON conforme o schema. O OpenAPI também descreve cada operação individualmente.
5. Para tarefas longas, envie `waitForCompletion: false` e consulte o status depois. `running` significa que o trabalho continua, não que terminou.
6. Verifique código HTTP e campos `error`/`status` antes de anunciar sucesso. Em conflito de arquivo (`409`), leia novamente e preserve a alteração concorrente. Em `401`, reconecte com a credencial atual; em `403`, confira conector ativo e política de acesso; em `503`, aguarde a conexão local ficar disponível. Não repita mutações após um timeout sem verificar o resultado anterior.
7. Peça confirmação para exclusões ou outras ações destrutivas que o usuário ainda não autorizou. Não tente contornar os bloqueios de ambiente ou credenciais usando terminal ou agente.

## Capacidades

Todas as rotas abaixo usam o prefixo `/api/muse-connector` e exigem o token, exceto `/openapi.json`.

| Domínio       | Operações                                                                                                                                                                        |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workspaces    | `GET /workspaces`, `POST /workspaces` com `{ cwd }`                                                                                                                              |
| Provedores    | `GET /providers` retorna IDs, disponibilidade e modelos, sem `env`                                                                                                               |
| Agentes       | `GET /agents`; a lista atual é limitada aos 30 primeiros agentes ativos                                                                                                          |
| Tarefas       | `POST /tasks`; `GET /tasks/{agentId}`; `POST /tasks/{agentId}/message`; `POST /tasks/{agentId}/cancel`                                                                           |
| Histórico     | `GET /tasks/{agentId}/timeline` retorna os últimos 25 itens                                                                                                                      |
| Permissões    | `GET /tasks/{agentId}/permissions`; `POST /tasks/{agentId}/permissions/{requestId}` com `{ behavior: "allow" ou "deny" }`                                                        |
| Coordenação   | `POST /orchestrator` cria agente com instruções de coordenação; não implementa o futuro fluxo de plano revisável                                                                 |
| Interface     | `POST /ui`: `open_browser`, `open_muse`, `open_settings`, `switch_workspace`, `open_schedules`, `focus_window`                                                                   |
| Arquivos      | `files.list`, `files.read`, `files.write`, `files.create`, `files.rename`, `files.duplicate`, `files.delete`                                                                     |
| Terminais     | `terminals.list`, `terminals.create`, `terminals.capture`, `terminals.write`, `terminals.rename`, `terminals.kill`                                                               |
| Agendamentos  | `schedules.list`, `schedules.create`, `schedules.inspect`, `schedules.logs`, `schedules.update`, `schedules.pause`, `schedules.resume`, `schedules.run-once`, `schedules.delete` |
| Configurações | `settings.get`, `settings.patch` para os campos operacionais permitidos                                                                                                          |

`files.read` retorna conteúdo em base64, limitado a 1 MiB, junto com `modifiedAt` e `revision`. Use esses valores em `files.write` para detectar conflitos. `files.create` cria uma entrada vazia antes da primeira gravação. Criar terminal exige `workspaceId` e `cwd`. `terminals.write` envia texto literal: `\r` representa Enter. A confirmação de envio não significa que o comando terminou; acompanhe por `terminals.capture`.

Agendamentos aceitam cron e timezone explícito. Consulte logs para acompanhar execuções. As configurações disponíveis são `autoArchiveAfterMerge`, `enableTerminalAgentHooks`, `idleRuntimeCleanup`, `resumeOnStartup`, `resumePrompt` e `appendSystemPrompt`. Campos fora dessa lista são rejeitados. Instalação de plugins, alteração de credenciais, configuração completa de provedores e edição do ambiente não fazem parte dessa superfície.

Os comandos de interface exigem Luna Desktop em execução e seu bridge local. A resposta confirma o envio do comando, não o término da renderização. Ações de navegador precisam de workspace informado ou ativo.

## Ambiente e credenciais

Por decisão do mantenedor, a proteção é contra **exposição direta pela API**, mantendo agentes e terminais locais:

- Não há operação para ler `process.env`, `envOverrides` ou configuração bruta. Provedores e configurações retornam projeções explícitas; detalhes de lançamento MCP e opções privadas não saem na configuração de agendamentos.
- A API de arquivos bloqueia `.env` e variantes, nomes conhecidos de credenciais/chaves, diretórios de credenciais, perfis de shell e estado privado da Luna. O bloqueio considera caminhos canônicos, inclusive symlinks/junctions, e destinos de criação/renomeação. Essas entradas são ocultadas da listagem.
- Isso não é isolamento do sistema operacional. Terminais e agentes locais continuam com a autoridade que já possuem; suas saídas podem conter dados que eles lerem. Segredos escritos dentro de arquivos comuns também não são detectados automaticamente.
- O token pessoal fica em `LUNA_HOME/muse-connector.json`. Não publique esse arquivo, o bridge local ou credenciais. As rotas administrativas ficam fora da entrada publicada pelo Funnel e continuam sob a autenticação local do daemon.

Contrato técnico: [spec do conector](../specs/muse-connector.md). A conexão autenticada na conta Muse e a disponibilidade externa real precisam ser verificadas pelo usuário depois de aplicar o build e concluir a autorização Tailscale.
