# Motor próprio de agente

Status: planejamento aprovado; implementação em andamento. Os comportamentos abaixo são requisitos, não uma declaração de que já existem.

## Arquitetura e provedores

Motor independente das CLIs, integrado aos contratos de sessão da Luna. Adaptadores para OpenAI, Anthropic e Google nativos e endpoints compatíveis com OpenAI; suportar servidor local e exigir HTTPS para endpoints remotos. Compatibilidade de ferramentas e imagens depende do modelo e do protocolo.

## Credenciais e dados

A chave é armazenada no cofre do sistema operacional. Se indisponível, fica somente em memória durante a sessão. Não gravar em SQLite, logs, histórico, prompts nem devolver a chave à interface. Ao integrar, atualizar as regras atuais que proíbem guardar segredos para documentar esta exceção explícita.

## Sessões e ferramentas

Streaming, cancelamento, retomada, arquivos e busca, edição, comandos, planejamento, perguntas, imagens, MCP e navegador. Pedir permissão para edição e comandos; permitir tudo é opção explícita por sessão. Subagentes podem ser delegados automaticamente, com concorrência configurável, mesma política de permissões e coordenação de edições em arquivos compartilhados.

## Uso e limites

Exibir uso e custo quando conhecidos. Catálogo de preços datado com ajuste manual por modelo; limites opcionais de tokens e dinheiro compartilhados por agente e subagentes. Não iniciar chamadas com limite monetário quando preço não for confiável. Um limite estimado não garante impedir ultrapassagem durante chamada já iniciada.

## Interface

Mockup aprovado: configuração de provedores em seção própria, com tipo, nome, endpoint, modelo, chave, teste de conexão e limites. Apresentar falhas, ausência de cofre, estado de conexão e custos desconhecidos sem mostrar a chave armazenada. A interface usará os componentes e tokens da Luna.

## Verificação

Testar provedores com servidores simulados, cancelamento, retomada, restrições de endpoint, proteção de chaves, aprovações, concorrência, limites e integração de sessões. Validar cofre nos sistemas suportados; não alegar compatibilidade real de provedor ou modelo sem testes correspondentes.

## Servidores MCP do usuário

Cada perfil de provedor aceita até 8 servidores MCP (`mcpServers`): nome único (letra inicial; letras, números, `_` e `-`; até 32), transporte `http` (`url`: HTTPS, ou HTTP só em loopback) ou `stdio` (`command` e até 32 `args`, sem shell). Não há campo para credenciais ou cabeçalhos.

- A conexão é feita no primeiro turno com o perfil, reaproveitada nos seguintes e refeita quando a lista muda. O processo `stdio` roda na pasta da sessão, herda o ambiente da Luna e termina com a conversa.
- Falha ao conectar encerra o turno com o nome do servidor.
- As ferramentas aparecem como `mcp_<servidor>_<ferramenta>`; nomes que o provedor recusaria são omitidos; saída limitada a 100 mil bytes.
- Sempre pedem aprovação (salvo **Permitir tudo**) e ficam bloqueadas no Planejamento antes do plano.

Na tela, a seção **Servidores MCP** fica no formulário do provedor, antes de "Uso e limites": cada servidor tem nome, tipo (HTTP ou Comando), endereço ou comando com argumentos (um por linha) e **Remover**; **+ Adicionar servidor** desabilita com 8. Aviso: "O comando roda no seu computador com as suas permissões. Não coloque senhas ou chaves nestes campos."

## Modelos de cada chave

Um perfil vale para todos os modelos da API. **Modelo padrão** é opcional e preseleciona a sessão; preço cadastrado vale só para ele (nos demais o custo fica desconhecido, e um limite de gasto bloqueia a chamada).

- A lista vem de `GET /models` do provedor, com cache em memória de 10 minutos (30 s em caso de falha) e limpo ao salvar ou remover o perfil.
- Entram os modelos de texto que aceitam ferramentas: por `supported_parameters` e `output_modalities` quando a API informa; senão, pelo nome (exclui embeddings, áudio, imagem, vídeo e afins).
- Se a lista falhar, fica o modelo padrão. A escolha na sessão é `perfil:modelo`.
- Dados opacos do provedor (raciocínio, assinaturas) só voltam ao mesmo modelo que os gerou. `reasoning_content` é devolvido em APIs compatíveis, como exige o DeepSeek.
- **Testar** sem modelo padrão apenas lista os modelos, sem custo.
- Nenhum arquivo de configuração das CLIs é lido ou alterado.

## Effort, saída e respostas interrompidas

- **Effort:** aparece quando a API informa `reasoning_efforts` (tipos OpenAI e compatível); **Padrão** não envia nada. Anthropic e Google ainda não têm effort.
- **Limite de saída:** quando a API informa o do modelo, é enviado, até 32.768. Sem informação, Anthropic usa 8.192.
- **Cada chamada** pode durar até 10 minutos; cancelar é imediato.
- **Resposta cortada** no limite: é descartada e o agente é orientado a dividir o trabalho, até 2 vezes por turno. **Conexão encerrada** sem motivo: uma nova tentativa. Cada tentativa é uma chamada cobrada.

## Ferramentas

- `write_file` cria as pastas que faltam; arquivos novos seguem a permissão padrão do usuário (umask).
- `read_file` devolve até 2.000 linhas ou 50 KiB por vez (`offset`, `limit`), e informa onde continuar.
- `run_command` guarda o começo e o fim da saída (64 KiB cada) e informa quanto omitiu.
- `delegate_tasks` aceita até 8 tarefas por chamada (ou o limite de simultâneos, se maior); rodam 4 por vez por padrão (configurável de 1 a 16) e as demais aguardam.
- O confinamento das ferramentas de arquivo é a pasta da sessão, não uma subpasta pedida no texto. Comandos não são confinados.

## Limite do provedor

Só a OpenKodo por enquanto: `GET https://api.openkodo.ai/api/plugin/usage` com a chave do perfil ([documentação](https://openkodo.ai/docs/api#subscription-usage-for-quota-plugins)). A chave só vai para esse host, sem seguir redirecionamento; a resposta fica 60 s em cache; falha não mostra o texto do provedor. Interface em [ui.md](ui.md).

## Provedores adicionais e pontes experimentais

- **OpenCode Zen (`opencode-zen`) e OpenCode Go (`opencode-go`):** usam chave de API própria no cofre, enviam `x-opencode-session` com o ID da sessão e roteiam cada modelo para o adaptador nativo correto da Luna (Anthropic Messages, Gemini, OpenAI Responses ou Chat Completions).
- **OpenAI Codex (`openai-codex`):** usa `OpenAIResponsesProvider` (`/responses`, SSE) e fluxo OAuth 2.0 PKCE (com fallback de Device Code) cujos tokens ficam exclusivamente no cofre do SO, com renovação automática. Nenhum arquivo de `~/.codex` é lido.
- **Claude Code (`claude-cli`, Experimental):** executa `claude -p` usando um relay HTTP local (`127.0.0.1`) que encaminha apenas uma chamada por turno e retorna `tool_use` para o motor da Luna. Remove variáveis de chave do ambiente filho e nunca lê credenciais do CLI.
- **Antigravity (`antigravity-cli`, Experimental):** mantém um processo `agy --input-format stream-json --output-format stream-json` por sessão (o histórico fica na Luna e a conversa do `agy` é retomada por `--conversation`). Modelo, effort, pasta ou permissão diferentes reiniciam o processo; cancelar o mata; ele é encerrado após 2 min ocioso e ao parar a sessão. O uso de tokens é somado por passo, porque o total do `result` é da conversa inteira. A lista de modelos vencida é devolvida na hora e atualizada em segundo plano. Remove `GEMINI_API_KEY` e `GOOGLE_API_KEY` do ambiente filho e avisa caso `agy` não esteja no `PATH`.
- Os drivers ACP atuais de Claude Code e Antigravity permanecem intactos.

## Resumo da conversa

- **Teto:** a janela do modelo menos 16 mil tokens de folga (como o Pi; um quarto da janela se ela for pequena). O usuário pode definir um valor menor no provedor (`compactAt`) ou na sessão com `@auto-compact-luna 100k` (`auto` volta ao padrão); mínimo de 32 mil.
- **Janela do modelo:** a informada pela API (`context_length`, `max_input_tokens`, `inputTokenLimit`); senão, a do models.dev para OpenAI, Anthropic e Google. Sem essa informação assume 400 mil (um valor definido pelo usuário vale mesmo que maior).
- **Resposta:** o `max_tokens` enviado é reduzido quando entrada e saída não caberiam na janela conhecida.
- **Comando com pedido:** o que vier nas linhas depois de `@auto-compact-luna` ou `@compactar` é executado como pedido, após o comando.
- **Contexto recusado** pelo provedor: resume na hora e tenta uma vez. O texto do erro do provedor não é exibido.
- Subagentes usam o mesmo teto e resumem a própria conversa.
- Antes de cada chamada, se passar do teto, o mesmo modelo resume a parte antiga a partir das saídas originais; o resumo copia os valores obtidos e lista o que já foi lido. Ficam intactos os cerca de 20 mil tokens mais recentes (um terço do teto, se menor), sem separar chamada de resultado. Saídas e argumentos antigos só são cortados se o resumo falhar.
- **Trava de repetição:** depois de um resumo, 3 passos seguidos só repetindo leituras já feitas (`read_file`, `list_files`, `search_files`) encerram o agente com aviso de teto pequeno.
- `@compactar` resume na hora. Se o resumo falhar, segue com o histórico encurtado.
- O chat mostra o aviso com o tamanho antes e depois; o medidor de contexto mostra o uso em relação à janela do modelo, ou ao valor do usuário quando definido. O resumo é uma chamada cobrada. O histórico visível no chat não muda.

**Chamadas de ferramenta:** nas APIs compatíveis, argumentos vazios viram `{}`, e a falta de tipo ou identificador é tolerada. Chamada inválida (sem nome ou JSON quebrado) é descartada e pedida de novo, até 2 vezes por turno.

## Comparativo Pi vs Luna e melhorias do motor

O motor próprio da Luna já compartilha decisões-chave de eficiência do Pi (`earendil-works/pi` / `pi-mono`): folga de `16.384` tokens para compactação (`windowReserve`), janela deslizante recente (~20 mil tokens), ajuste de `max_tokens`, streaming e trava de repetição (`rereads`).

| Aspecto | Pi | Luna (nesta branch) |
|---|---|---|
| System prompt | Enxuto (<1.000 tokens), estável | Enxuto e estável, com `luna-prompt-system` opcional embutido no prefixo |
| Cache de prefixo | Reaproveita prefixo estável | Anthropic recebe `cache_control: {"type": "ephemeral"}` no `system` e na última definição de ferramenta |
| Execução de ferramentas | Sequencial, 4 primitivas (`read/write/edit/bash`) | Chamadas consecutivas de leitura/busca (`read_file`, `list_files`, `search_files`) sem aprovação rodam em paralelo, mantendo ordem determinística das mensagens e checkpoints |
| Histórico / ramificação | Sessão em árvore (JSONL com `id`/`parentId`) | Campos opcionais `ID` e `ParentID` em `agent.Message` e `rewindHistory` no driver nativo para voltar/ramificar sem deixar `tool_use` órfão |
| Compactação | Reserva 16.384 + resumo + janela recente | Mesmo modelo, mais fallback e trava de repetição após resumo |

### Plugins oficiais

A seção **Plugins oficiais** em Configurações > Plugins reúne os 4 plugins mantidos pela Luna, separados dos plugins locais/comunidade e de `@luna-plugin`:

Todos chegam desligados. Desligado nunca age sozinho; o comando `@` chama mesmo assim (decisão do usuário, 2026-12-26). Ligado: Prompt System e Visuals acompanham toda mensagem; Planejamento e Navegador vêm ativos em cada conversa nova (não nas threads nem nas já abertas; quem atualiza chega com os dois desligados, porque antes da 0.1.24 o interruptor não fazia nada), e o botão da conversa os desliga. Sem navegador instalado, o Navegador não é dado. As descrições da tela dizem só o que o código faz.

- **`luna-prompt-system`** (inspirado no Ponytail): desligado por padrão, como todos os oficiais (quem já usava a Luna mantém), Entregue no `system` do motor próprio e como instrução oculta por sessão nas CLIs ACP (sem alterar arquivos de configuração do usuário).
- **`luna-visuals`** (inspirado no `/craft`, reescrito e melhorado para a Luna): comando único `@luna-visuals` com sub-modos automáticos (`setup`, `system`, `states`, `explore`, `critique`, `sync`).
- **`luna-browser`**: integração MCP com o BrowserOS neo ([navegador.md](navegador.md)).
- **`luna-question`**: entrevista estruturada com seletor interativo ([question.md](question.md)).
