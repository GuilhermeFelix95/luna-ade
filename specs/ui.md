# Interface

**Status: aprovado em 2026-12-23**, junto com o mockup. Mudança de layout, estados ou textos atualiza o mockup e este arquivo antes do código.

Mockup navegável (dados fictícios): [mockup/index.html](mockup/index.html).

## Visual

| Token | Escuro | Claro | Uso |
|---|---|---|---|
| `bg` | `#1a2130` | `#f4f6fa` | fundo |
| `panel` | `#222b3d` | `#ffffff` | superfícies |
| `text` | `#e6eaf2` | `#1b2436` | texto |
| `accent` | `#8fb8ff` | `#2857bd` | ação e foco |
| `moon` | `#f2c166` | `#8a5a00` | aguardando o usuário |

Fontes do sistema (sem fontes embarcadas): `system-ui` e monoespaçada.

**Status das sessões como fases da lua**, sempre acompanhado do texto: Iniciando (crescente fina), Rodando (lua crescendo, animada), Aguardando aprovação (cheia, âmbar), Ociosa (meia), Encerrada (contorno), Erro (vermelha). Na barra esquerda, os estados ativos têm animações próprias; ver "Status animado na barra esquerda". A animação respeita `prefers-reduced-motion`.

Textos adicionados pelo mockup: diálogo "Nova sessão" ("A sessão parte do último commit. Alterações não commitadas não vão junto."), aprovação ("O agente quer executar um comando", "Permitir uma vez", "Permitir sempre", "Negar", conforme as opções do agente) e erros de Git ("Abrir PR precisa do gh instalado e autenticado.").

Idioma inicial: português do Brasil, textos centralizados num único módulo. Tema escuro e claro, seguindo o sistema. Tudo operável por teclado.

## Layout

Topo (56 px) e rodapé (116 px) têm a mesma altura nas colunas; margem lateral de 14 px.

```
┌──────────────┬──────────────────────────────┬─────────────────┐
│ Projetos     │ título · agente · branch     │ Alterações      │
│  └ Sessões   │ [Conversa] [Terminal]        │  arquivos       │
│    ● status  │                              │  diff           │
│              │ conteúdo da aba              │  Aceitar/Rejeitar│
│ + Projeto    │ aprovação pendente           │ Commit · Push · │
│ + Sessão     │ [ campo de mensagem ] Enviar │ Abrir PR        │
└──────────────┴──────────────────────────────┴─────────────────┘
```

A aba Terminal existe em toda sessão, no worktree dela: em agente de terminal roda a CLI; em agente de conversa abre o shell do usuário. A aba Conversa só existe em agente de conversa (ACP).

O painel da direita pode ser recolhido. A janela mínima é 1260 × 784 px e abre com 1366 × 850 px, em janela e não em tela cheia; numa tela menor, o sistema a ajusta à área disponível.

## Componentes

| Componente | Função |
|---|---|
| `Sidebar` | projetos, sessões e status |
| `NewSessionDialog` | projeto, agente (cada um já é de conversa ou de terminal) e título |
| `ConfirmDialog` | confirmações (confiança, isolamento, `git init`, remover, excluir) |
| `Conversation` | mensagens, chamadas de ferramenta, plano, campo de mensagem |
| `Approval` | ação, comando ou entrada completa, opções do agente |
| `TerminalView` | xterm.js |
| `ChangesPanel` | arquivos e diff unificado, somente leitura, "Abrir no editor", recolhível |
| `GitActions` | mensagem, Commit, Push, Abrir PR, aviso |
| `PrDialog` | título e descrição do PR |
| `SettingsDialog` | caminhos (claude, adaptador, editor externo) e conexões |

## Estados

| Área | Vazio | Carregando | Erro |
|---|---|---|---|
| Barra lateral | "Adicione um repositório para começar." | — | "Pasta não encontrada" no item |
| Conversa | "Descreva a tarefa para o agente." | "Iniciando o agente…" | mensagem + "Tentar de novo" |
| Terminal | — | "Abrindo terminal…" | "O processo terminou (código N)." + "Reiniciar" |
| Alterações | "Nenhuma alteração ainda." | "Calculando diff…" | mensagem do git |
| Agente ausente | — | — | "Claude Code não encontrado. Informe o caminho em Configurações." |

## Fluxos

1. **Primeiro uso:** Adicionar projeto → confiar → Nova sessão → Conversa ou Terminal.
2. **Aprovação:** status vira "aguardando" na barra lateral → card na conversa → escolher opção → o agente continua.
3. **Revisão:** abrir arquivo → Aceitar ou Rejeitar → mensagem de commit → Commit → Push → Abrir PR.
4. **Excluir sessão:** menu → confirmação com o que será perdido.

## Textos de confirmação

| Ação | Texto | Botões |
|---|---|---|
| Confiar | (mostra o caminho completo) "Confiar em {projeto}? Hooks e configurações deste repositório podem executar comandos na sua máquina." | Confiar · Cancelar |
| Rejeitar | "Reverter {arquivo}? A Luna guarda um backup antes." | Reverter · Cancelar |
| Excluir | "Excluir a sessão {título}? Serão removidos o worktree e a branch {branch}, incluindo {n} arquivos não commitados e {m} commits não enviados." | Excluir · Cancelar |
| Push | "Enviar {branch} para {remoto}?" | Enviar · Cancelar |
| Aviso de isolamento | "O worktree separa os arquivos das sessões, mas não restringe o que o agente acessa." | Entendi |

## Acréscimos do M2

**Status: aprovado em 2026-12-23.**

| Onde | O quê |
|---|---|
| Item de projeto | botão "×" ("Remover o projeto {nome}") |
| Rodapé da barra lateral | ícone de arquivo "Mostrar arquivadas", ao lado do de configurações (liga/desliga: aceso quando ligado, `aria-pressed`; continua na barra recolhida; aprovado em 2026-12-24 e implementado); sessão arquivada aparece esmaecida, com "Desarquivar" no topo |
| Nome da sessão na barra lateral | uma linha só, cortado com reticências; o nome inteiro na dica |
| Área principal sem sessão | "Crie uma sessão para o agente trabalhar." + "+ Sessão" |
| Terminal de sessão reaberta | "Sessão encerrada." + "Reiniciar" (sem código de saída) |
| Pasta sem git | "Esta pasta não é um repositório git" · "Executar git init nela? Nenhum arquivo é commitado." · Executar git init · Cancelar |
| Remover projeto | "Remover {nome} da Luna? O repositório não é apagado." · Remover · Cancelar |
| Erros | "Este repositório ainda não tem commits. Faça o primeiro commit para criar sessões." · "Exclua as sessões do projeto, inclusive as arquivadas, antes." · "Claude Code não encontrado. Instale o comando claude e tente de novo." · "Não foi possível concluir: {motivo}" |

O `ConfirmDialog` e o `NewSessionDialog` usam o `<dialog>` nativo: Esc cancela. "Confiar" e o aviso de isolamento aparecem ao adicionar o projeto (ou ao criar a primeira sessão, se foi recusado).

## Diferenças do M3

**Status: aprovado em 2026-12-23.**

| Onde | Mockup aprovado | Implementado |
|---|---|---|
| Configurações, caminhos | campos de texto | caminho e versão em texto + "Escolher…" (seletor nativo), para a UI não definir o que a Luna executa |
| Configurações, chave | só o campo | também "Remover chave" |
| Cartão de aprovação | "O agente quer executar um comando" | "O agente pede permissão: {ação}" (vale para edições também); depois de respondido, "Resposta: {opção}" ou "Aprovação cancelada." |
| Raciocínio e comandos do agente | não previsto | card de atividade com rolagem própria (ver "Linha do tempo do agente", aprovado em 2026-12-26). Pedidos de aprovação e o plano ficam sempre à vista |
| Resposta do agente | parágrafos | Markdown, ver "Resposta formatada" |

Enter envia, Shift+Enter quebra a linha.

## Diferenças do M4

**Status: aprovado em 2026-12-23.**

| Onde | Mockup aprovado | Implementado |
|---|---|---|
| Painel, cabeçalho | título e recolher | também "Atualizar" |
| Commit, push e PR | no rodapé do painel | ficam para o M5; o rodapé mostra "N de M aceitos" e "Só arquivos aceitos entram no commit." |
| Estado do arquivo | pendente / aceito | igual; rejeitado sai da lista |
| Avisos | não previstos | "Sem diferença de texto: …", "Diff cortado por ser grande. …" |
| Projeto sem confiança | — | o painel mostra o erro e não roda o git |

## Diferenças do M5

**Status: aprovado em 2026-12-23.**

| Onde | Mockup aprovado | Implementado |
|---|---|---|
| Confirmação do push | "Enviar {branch} para {remoto}?" | também os commits enviados, o destino e, se houver, os arquivos não aceitos |
| Diálogo do PR | título e descrição preenchidos, "Base `main`" | campos vazios; "Base: branch padrão." |
| Aviso | toast | linha abaixo dos botões; o link do PR é texto selecionável |
| Estado do arquivo | pendente / aceito | também "no commit" |
| Linha do rodapé | "Só arquivos aceitos entram no commit." | "N de M aceitos." e, com algo para commitar, "K para o commit." |

## Acréscimos do M6

**Status: aprovado (2026-12-23).**

| Onde | O quê |
|---|---|
| Nova sessão, agente | além do Claude: "Codex (conversa, usa o login do codex)" e "OpenCode (conversa, usa o login do opencode)" |
| Nova sessão, permissões | "Pedir permissão" ou "Permitir tudo" (padrão); ao marcar a segunda, aviso em vermelho: "O agente edita arquivos e executa qualquer comando com o seu usuário sem perguntar, inclusive fora do worktree. A Luna não desfaz o que ele fizer fora dele." |
| Sessão em "Permitir tudo" | a expressão em vermelho na barra lateral e no cabeçalho |

O modo é escolhido na criação e vale até excluir a sessão. A nova sessão propõe a última escolha, inclusive "Permitir tudo" (decisão do usuário em 2026-12-24); antes da primeira escolha, "Pedir permissão".

Também são lembrados entre aberturas: a CLI escolhida, modelo e effort por CLI, as barras laterais (e a largura da direita) e a aba da barra direita.

- Configurações ganhou os caminhos de `codex`, `codex-acp` e `opencode`.
- Sem o programa, a conversa mostra qual falta e o botão "Abrir Configurações". Codex e OpenCode não pedem chave de API.
- No cabeçalho, "Permitir tudo" vem antes do nome do agente, para não ser cortado em janela estreita.
- Login recusado: "O agente recusou o login. Entre de novo no terminal (codex login ou opencode auth login)."

## Conexões e barras recolhíveis

**Status: aprovado (2026-12-23) e implementado.** Ver o mockup.

| Onde | O quê |
|---|---|
| Configurações, "Conexões" | uma linha por agente, com o estado: "Conectado", "Chave guardada", "Sem chave", "Sem login" ou "Não encontrado" |
| Claude, conversa | campo da chave de API e "Remover chave" |
| Claude, terminal | só o estado e a instrução "Para entrar ou sair, use /login e /logout dentro do claude." (a Luna não oferece login do claude.ai, regra 13) |
| Codex e OpenCode | "Conectar" abre um terminal dentro das Configurações rodando o login da própria CLI (`codex login`, `opencode auth login`); "Cancelar" encerra |
| Configurações, "Caminhos dos programas" | recolhido por padrão |
| Barra esquerda | botão "Recolher projetos" / "Mostrar projetos"; recolhida (44 px), mostra só as luas das sessões, com título e estado na dica |
| Painel da direita | continua recolhível |
| As duas barras | a Luna lembra o estado ao reabrir |

Diferenças em relação ao mockup:

- Editor externo: caminho com "Escolher…", como antes (a interface não recebe caminho digitado).
- Os botões continuam "Fechar" e "Salvar"; "Salvar" só guarda a chave.
- Ao terminar o login, o botão vira "Fechar" e o estado é consultado de novo.
- Codex sem o `codex-acp`: a linha avisa que falta o adaptador.
- Enquanto a CLI não responde: "Verificando…".

## Fluxo simples (projeto e sessão)

**Status: aprovado em 2026-12-24 e implementado.** Ver o mockup. Substitui os diálogos de `git init`, confiança, isolamento e nova sessão.

| Onde | O quê |
|---|---|
| Primeiro uso | "Abra a pasta de um projeto para começar." · Abrir pasta |
| "+ Projeto" | só o seletor de pasta do sistema; a pasta entra na lista e abre a tela de nova sessão |
| "+" no projeto e "+ Sessão" | abrem a tela de nova sessão na área central, sem janela |
| Nova sessão | primeira mensagem, agente (lembra o último), "Pedir permissão" ou "Permitir tudo" (padrão), "Isolar numa cópia". Enter cria e envia. No agente de terminal não há mensagem, e o botão é "Abrir terminal". O título vem da primeira mensagem |
| Agente | lista com nomes curtos; a forma de login aparece ao passar o mouse |
| Sem cópia de segurança | o painel de alterações mostra "Não há cópia de segurança desta pasta: sem diff e sem desfazer." |
| Excluir sessão na pasta | "A conversa é apagada. Os arquivos da pasta ficam como estão." |
| Sem git ou sem commit | "Isolar numa cópia" desabilitado: "Isolar numa cópia precisa de um projeto com git e pelo menos um commit." |
| Pasta grande demais | "Esta pasta é grande demais para guardar uma cópia de segurança: não será possível desfazer." |
| Cabeçalho | "na pasta do projeto" ou "cópia isolada em luna/…" |
| Painel de alterações | Aceitar e Rejeitar nos dois modos; Commit, Push e Abrir PR só na cópia isolada |
| Rejeitar com outra sessão ativa na pasta | o diálogo acrescenta "Outra sessão está ativa nesta pasta. Desfazer pode apagar o trabalho dela neste arquivo." |

## Visual novo

**Status: aprovado em 2026-12-24 e implementado.** Ver o mockup; vale para o app inteiro.

| Item | Regra |
|---|---|
| Camadas | fundo comum para as duas barras; a área central é um painel elevado, de cantos 14 px. Sem linhas separando colunas |
| Cores (escuro / claro) | fundo `#181924` / `#eceef4`; superfície `#20212e` / `#fff`; elevado `#292b3b` / `#f1f2f7`; texto `#ecebf4` / `#1c1d2b`; secundário `#9899b0` / `#5d5f76`; ação `#aba6ff` / `#4a43c9`; lua `#f3c56b` / `#8f5d00` |
| Tipografia | fonte de interface do sistema (Inter, Ubuntu Sans, Cantarell); título da nova sessão 24 px; nenhuma fonte embutida |
| Ícones | SVG de traço, no próprio app; sem símbolos de texto como `⟨`, `×` e `+` |
| Controles | permissão em controle segmentado ("Permitir tudo" fica vermelho), "Isolar numa cópia" em chave, agente em pílula, envio em botão redondo |
| Barra esquerda | "Nova sessão" no topo; "Abrir pasta" e Configurações no rodapé; "+" e "×" do projeto aparecem ao passar o mouse ou focar |
| Status | continua sendo a lua em fases |

"+ Projeto" e "+ Sessão" passam a se chamar "Abrir pasta" e "Nova sessão".

## Provedor, modelo e effort

**Status: aprovado e implementado (2026-12-24).** Substitui as menções a chave de API nas seções anteriores.

| Onde | O quê |
|---|---|
| Provedores | Claude, Codex e OpenCode; um de cada. Sai "Claude Code, terminal" (sessões antigas ainda abrem) |
| Barra da nova sessão | provedor, modelo, effort, permissão, "Isolar numa cópia", enviar |
| Barra da conversa | provedor, modelo, effort, enviar |
| Listas | pílula que abre uma lista; mais de 8 modelos ganha "Buscar modelo"; nome longo é cortado, inteiro ao passar o mouse |
| Sem effort | o seletor some |
| Carregando | "…" no lugar de modelo e effort; dá para enviar com o padrão |
| Falha ao carregar | "Modelo padrão", com "Tentar de novo" na lista |
| Falha ao trocar | "Não foi possível trocar o modelo. Continua em <modelo>." acima da caixa |
| Não instalado | apagado na lista, com "Configurar" |
| Claude sem login | "Claude sem login. Rode claude auth login no terminal." |
| Memória | último modelo e effort por provedor |
| Textos abaixo da caixa | nenhum, fora o de sem login; "Isolar numa cópia" explica ao passar o mouse |
| Configurações | um cartão "Claude" (Conectado, Sem login, Não encontrado), sem chave de API |

## Barra direita, menu @, troca de provedor e pantera

**Status: aprovado em 2026-12-24.** Ver o mockup.

| Onde | O quê |
|---|---|
| Barras laterais | começam recolhidas; a Luna lembra se forem abertas (o estado salvo antes desta versão é descartado uma vez) |
| Abas do topo | "Conversa" e "Terminal" saem |
| Barra direita recolhida | botão "Abrir painel" (seta, como na barra esquerda), ícone "Alterações" com o número de arquivos e ícone "Terminal"; não abre sozinha |
| Barra direita aberta | abas "Alterações" e "Terminal", botão "Recolher painel"; 380 px, ajustável por arraste ou setas (mínimo 300), lembrada |
| Sessão antiga de terminal | terminal no centro; a barra direita só tem "Alterações" |
| Menu @ | ao digitar `@`: skills e comandos do provedor, com nome e descrição; filtra ao digitar; setas, Enter ou Tab escolhem, Esc fecha; vazio: "Nenhuma skill ou comando com esse nome." |
| Caixa de mensagem | o texto de exemplo termina com "@ usa skills." |
| Provedor na conversa | deixa de ser fixo; a troca vale a partir da próxima mensagem |
| Troca de modelo ou provedor | a conversa nova recebe um recorte do histórico, sem nada na interface |
| Marca | pantera enviada pelo usuário ([pantera.svg](mockup/pantera.svg)) no ícone do app, no topo da barra esquerda e na nova sessão; as fases das sessões continuam |
| Ícone na área de trabalho | vem de `dev.luna.app.desktop`; o pacote .deb instala, e `make install-user` faz o mesmo para o build desta pasta |

## Aviso de atualização

**Status: aprovado em 2026-12-24.** Cenários "Atualização disponível", "Atualizando", "Atualizado" e "Falha ao atualizar" do [mockup](mockup/index.html).

| Onde | O quê |
|---|---|
| Quando | ao abrir a Luna, ela consulta a versão mais nova do Claude Code e do Codex no registro público do npm (só o nome do pacote vai na consulta); sem rede, nada aparece |
| Aviso | no topo da área central, uma linha por programa: "Claude Code X disponível (você tem Y)", botões "Atualizar" e "Depois" (esconde até a próxima abertura) |
| Atualizar | roda o atualizador oficial (`claude update`, `codex update`) somente após o clique |
| Falha | "Não foi possível atualizar o Claude Code. Rode `claude update` no terminal.", "Tentar de novo" |
| Fora | OpenCode (instalado por pacote do sistema, exige sudo), os adaptadores ACP e a própria Luna |

## Uso das CLIs

**Status: aprovado em 2026-12-24.** Cenários "Uso das CLIs" e "Uso: …" do [mockup](mockup/index.html).

| Onde | O quê |
|---|---|
| Entrada | ícone no rodapé da barra esquerda, "Uso das CLIs", recolhida ou aberta |
| Modal | "Uso", botão de consultar de novo, um bloco por CLI instalada numa grade de duas colunas (760 px), "Fechar"; o fundo escurece sem desfocar (grade aprovada em 2026-12-24) |
| Claude e Codex | plano; barras "5 horas" e "Semana" com % usado e "Zera …"; a partir de 80% muda de cor, em 100% fica vermelha |
| OpenCode | tokens de hoje e dos últimos 7 dias (entrada, saída e raciocínio, sem cache), contados neste computador; sem limite |
| Quando | consulta ao abrir a Luna, ao abrir o modal (por trás) e no botão; o modal abre já preenchido com a última resposta e troca os valores quando todas chegam |
| Estados | "Sem login. Rode `claude auth login` no terminal." (no Codex, `codex login`), "Não foi possível consultar o uso.", "Nenhuma CLI instalada. Informe os caminhos em Configurações."; uma falha mantém os últimos números conhecidos |

### De onde vem

Sempre da própria CLI, sem prompt ao modelo. A Luna não lê token de login nem histórico de conversa.

| CLI | Consulta |
|---|---|
| Claude | pedido de controle `get_usage` ao `claude` (marcado como experimental: pode mudar de formato) |
| Codex | `account/rateLimits/read` ao `codex app-server` |
| OpenCode | `opencode stats --days N --json` (0 = hoje) |

### Lista dos seletores

A lista tem 250 px; com busca (mais de 8 itens) tem 340 px. Um nome maior que a linha quebra e aumenta a própria linha, sem cobrir a seguinte. A pílula vai até 260 px e corta com reticências.

## Permissão e cópia como ícones

**Status: aprovado em 2026-12-24.** Cenários "Nova sessão" do [mockup](mockup/index.html).

| Controle | O quê |
|---|---|
| Permissão | dois ícones num só grupo: escudo (Pedir permissão) e raio (Permitir tudo, padrão, vermelho quando escolhido) |
| Cópia isolada | um ícone de branch que liga e desliga; ligado fica na cor de destaque; sem git fica apagado |
| Texto | o nome aparece na dica ao passar o mouse e é lido por leitor de tela |

## Cópia isolada dentro da conversa

**Status: aprovado em 2026-12-24.** Cenários "Conversa: …" do [mockup](mockup/index.html).

| Situação | Botão de branch, na barra da conversa |
|---|---|
| Na pasta, com git | clicável; abre a confirmação |
| Na cópia | ligado, sem clique; a dica mostra a branch |
| Pasta sem git ou sem commit | apagado; a dica diz por quê |
| Agente respondendo | apagado até o turno terminar |

Confirmação: "Levar esta conversa para uma cópia?". Da próxima mensagem em diante o agente trabalha numa branch nova, do último commit, e recebe o resumo da conversa (o mesmo da troca de modelo). O que já foi alterado continua na pasta e sai da lista de alterações. Não há volta.

## Primeiro commit para isolar

**Status: aprovado em 2026-12-24.** Cenários "Primeiro commit: …" do [mockup](mockup/index.html).

Vale quando a pasta do projeto é a raiz de um repositório git sem nenhum commit. Sem git, o botão continua apagado.

| Item | Regra |
|---|---|
| Botão na conversa e na nova sessão | disponível; dica "Isolar numa cópia: falta o primeiro commit" |
| Quando pergunta | na conversa, ao clicar no botão; na nova sessão (chat ou terminal), ao criar com a cópia marcada |
| Confirmação | "Criar o primeiro commit?", com os arquivos que entram (os primeiros e o total). Nada é enviado |
| Arquivo com cara de segredo | `.env*`, `*.pem`, `*.key`, `id_rsa*`: aviso em vermelho com o nome |
| git sem `user.name` ou `user.email` | na própria confirmação: "O git não sabe quem é o autor. Configure user.name e user.email com git config --global." |
| Pasta sem arquivos | o commit fica vazio e o texto diz isso |
| Cancelar | nada muda; na nova sessão, a mensagem continua na caixa |
| Botões | "Cancelar"; "Criar commit e levar" na conversa, "Criar commit" na nova sessão |

## Barras fluidas e medidor de contexto

**Status: aprovado em 2026-12-24.** Mockup: `specs/mockup/index.html`, botões de recolher e cenários "Contexto …".

### Barras da esquerda e da direita

| Item | Regra |
|---|---|
| Abrir e recolher | a largura anima em 220 ms; a conversa acompanha |
| Conteúdo | o que aparece entra com esmaecimento; nada quebra linha durante o movimento |
| Terminal aberto | só se reajusta ao fim do movimento |
| Arrastar a largura | sem animação: segue o ponteiro |
| "Reduzir movimento" no sistema | troca imediata, como hoje |

### Medidor de contexto

| Item | Regra |
|---|---|
| Onde | barra do compositor da conversa, à esquerda do botão de enviar |
| O que mostra | traço preenchido e `110K/272K` (milhões como `1M` ou `1,5M`); dica "Contexto: 110K de 272K tokens (40%)" |
| Largura | a barra fica numa linha só; faltando espaço, os nomes dos seletores são cortados com reticências |
| Cores | cor de destaque; âmbar a partir de 80%; vermelho em 100% |
| Fonte | o que o próprio agente informa pelo protocolo (ACP `usage_update`); a Luna não estima |
| Sem informação | o medidor não aparece (sessão recém-aberta, depois de trocar de modelo ou provedor, ou agente que não informa) |

## Antigravity e modo terminal

**Status: aprovado e implementado.** Mockup: `specs/mockup/index.html`, cenários "Antigravity …", "Modo terminal …" e "Configurações".

### Antigravity

| Item | Regra |
|---|---|
| Provedor | quarto da lista, ao lado de Claude, Codex e OpenCode |
| Chat | `agy acp`; modelos, effort, aprovações e medidor vêm do agente |
| Login | Configurações, "Conectar": roda `agy login` num terminal embutido; a Luna só consulta `agy login --status` e nunca lê o token |
| "Permitir tudo" no chat | `--dangerously-skip-permissions`; com "Pedir permissão", as regras do `settings.json` do próprio `agy` continuam valendo |
| Uso | `agy usage --json`: um bloco por grupo de modelos (Gemini; Claude e GPT), em porcentagem usada; limite desativado não aparece, e o grupo com a semana esgotada avisa que o de 5 horas não se aplica |

### Chat ou terminal

| Item | Regra |
|---|---|
| Onde se escolhe | Configurações, "Abrir sessões como": Chat (padrão) ou Terminal; vale para as quatro CLIs e só para sessões novas |
| Nova sessão no terminal | "Qual CLI abrir em <projeto>?", seletor da CLI, o comando que vai rodar, cópia isolada e "Abrir terminal". Sem mensagem, modelo nem permissão |
| Comando | `claude`, `codex`, `opencode` ou `agy`, sem argumentos; permissões seguem a configuração da própria CLI |
| Sessão | terminal no centro; a barra direita só tem "Alterações"; título "<CLI>, <hora>" |
| Processo encerrado | "O processo terminou (código N)." e "Reiniciar" |

## Links nos terminais

Um endereço `https://` impresso no terminal (login ou sessão), mesmo quebrado em várias linhas, abre no navegador ao clicar. Outros esquemas ficam como texto.

## Resposta formatada

**Status: aprovado em 2026-12-24.** Cenário "Conversa: resposta formatada" do [mockup](mockup/index.html).

| Item | Regra |
|---|---|
| Onde | respostas e raciocínio do agente; a mensagem do usuário e os erros ficam como texto puro |
| Formata | negrito, itálico, tachado, títulos, listas (também aninhadas), código na linha e em bloco, citação, tabela, links |
| Segurança | o texto vira elementos montados pela Luna, nunca HTML; HTML escrito pelo agente aparece como texto; imagens não são carregadas (mostram o texto alternativo) |
| Links | `http://` e `https://` são clicáveis e abrem no navegador, inclusive escritos como código, na mensagem do usuário e nos erros; o endereço aparece ao passar o mouse |
| Durante a escrita | o que ainda não fechou (ex.: `**`) fica como texto até fechar; bloco de código já aparece como bloco |
| Dependência | nenhuma: interpretador próprio |

## Ícone do projeto na barra esquerda

**Status: aprovado em 2026-12-24.** Cenários "Projetos: ícones …" do [mockup](mockup/index.html).

| Item | Regra |
|---|---|
| Sessão | o ícone do projeto, 16 px; a lua de status fica ao lado do texto de baixo ("Permitir tudo" sai da lista e continua no topo da sessão) |
| Barra recolhida | um ícone por projeto com conversas, sem as conversas na barra. Ponto amarelo se alguma pede aprovação, azul se alguma trabalha; contorno no projeto da conversa aberta. Ao passar o mouse ou focar, lista ao lado com nome e status; clicar abre. Esc fecha |
| Painel direito | aberto ou fechado e a aba são de cada projeto, lembrados ao reabrir a Luna. Projeto sem registro começa fechado |
| De onde vem | o primeiro que existir na pasta do projeto: `favicon.svg`, `favicon.png`, `favicon.ico`, `icon.svg`, `icon.png`, `logo.svg`, na raiz e em `public/`, `static/`, `assets/`, `src/assets/`, `app/` e `frontend/public/` |
| Sem ícone, ilegível ou pasta movida | a inicial do nome do projeto |
| Segurança | o arquivo tem de estar dentro da pasta do projeto (atalhos para fora são ignorados), ter até 256 KB e é mostrado só como imagem, nunca como HTML |
| Quando | lido sempre que a lista de projetos é carregada |

## Status animado na barra esquerda

**Status: aprovado em 2026-12-25.** Mockup: [sidebar-status.html](mockup/sidebar-status.html).

| Item | Regra |
|---|---|
| Barra aberta | lua em fase, 12 px, antes do texto de status; o ícone do projeto continua à esquerda do título |
| Todos os estados | a lua aparece em Iniciando, Rodando, Aguardando aprovação, Ociosa, Encerrada e Erro; só os ativos animam |
| Iniciando | pulso discreto de opacidade e brilho, sem crescer |
| Rodando | lua crescendo (fase) com halo suave na cor de destaque; o texto continua cinza |
| Aguardando aprovação | halo âmbar pulsando, sem crescer; o texto continua âmbar |
| Barra recolhida | lua de 10 px no canto do ícone do projeto, com a mesma animação do estado |
| Topo do painel | não muda: lua original, só Rodando anima |
| Movimento reduzido | com `prefers-reduced-motion`, todas as luas ficam paradas |

## Fila de mensagens e ações da sessão

**Status: aprovado em 2026-12-24.** Cenários "Fila: …" e "Barra esquerda: …" do mockup.

| Item | Regra |
|---|---|
| Parar | é o próprio botão de enviar: agente trabalhando e caixa vazia mostra o quadrado de parar |
| Enviar com o agente trabalhando | com texto, o botão volta a ser enviar (Enter também) e a mensagem entra na fila |
| Fila | acima da caixa, uma linha por mensagem, com "Na fila" e × para tirar; não é salva se a Luna fechar |
| Entrega | uma por vez, na ordem, quando a resposta termina |
| Parar com fila | interrompe só a resposta atual; a próxima da fila é enviada |
| Erro na resposta | a fila volta para a caixa, nada é enviado; o mesmo se o agente encerrar ou a abertura for cancelada |
| Onde fica a fila | no backend, em memória: é entregue mesmo com outra sessão na tela |
| Topo da sessão | só título e informações; saem Parar, Arquivar e Excluir |
| Ações na barra esquerda | ao passar o mouse ou focar pelo teclado: renomear, arquivar (ou desarquivar) e excluir, que continua pedindo confirmação |
| Renomear | edita na própria linha; Enter salva, Esc cancela, nome vazio não salva, até 80 caracteres; a branch não muda |
| Barra recolhida | sem ícones de ação |
| Modo terminal | sem botão de parar; interrompe-se pela própria CLI |

## Configurações em seções

**Status: aprovado em 2026-12-24 e implementado.** Cenários "Configurações: …" e "Antigravity: conectar conta" do [mockup](mockup/index.html).

| Item | Regra |
|---|---|
| Janela | 820 × 560, mesma altura em todas as seções; encolhe em janela pequena; fundo escurecido sem desfoque; fecha no × ou com Esc |
| Menu lateral | "Geral" e, sob "CLIs", Claude, Codex, OpenCode e Antigravity, cada um com um ponto de estado (verde conectado, vermelho sem login, cinza não encontrado), dito também em texto ao passar o mouse |
| Geral | "Abrir sessões como" (Chat ou Terminal) e "Editor externo" |
| Página da CLI | nome e estado no topo; "Conta" (estado, nota e "Conectar", com o terminal de login ali mesmo; Claude não tem botão) e "Programas" (cada programa com caminho, versão e "Escolher…") |
| Não encontrado | "Instale o <CLI> ou informe abaixo onde está o programa." |
| Onde abre | em "Geral"; trocar de seção encerra o login em andamento |

Substitui o cartão único por CLI e o bloco recolhido "Caminhos dos programas".

## Detalhes das ações e imagens

**Status: aprovado em 2026-12-24 e implementado.** Cenário "Conversa: ações abertas e imagem gerada" do [mockup](mockup/index.html).

| Item | Regra |
|---|---|
| Bloco aberto | cada ação mostra o título inteiro e, quando o agente enviar, abre com o que foi pedido e o que voltou |
| Texto longo | rola dentro da ação; guardado até 8 KB por ação, com aviso de corte |
| Imagem de uma ação | aparece na conversa, fora do bloco recolhido; ver "Imagem na conversa" abaixo |
| Origem | só os dados que o agente envia; a Luna não abre caminho nem endereço citado por ele. PNG, JPEG, GIF ou WebP, até 10 MB |
| Onde fica | arquivo na pasta de dados da Luna, apagado junto com a sessão |
| Raciocínio | aparece o que o agente enviar; há modelos que não enviam nenhum |
| Conversas antigas | o que não foi guardado não volta |

## Imagem na conversa e Visuals

Usar a miniatura recolhível do mockup aprovado “Conversa: imagem recolhida”.
Imagens de ferramentas e de respostas aparecem sob “Imagem”. Só clicar em
“Abrir no Visuals” na miniatura abre a lateral, com zoom, clique para ocupar a janela, retorno
e aviso de arquivo indisponível. Imagens avulsas não oferecem implementação.
Anexos do usuário continuam abrindo em tela cheia.

Na resposta finalizada, copiar até quatro imagens locais referenciadas (PNG,
JPEG, WebP ou GIF, até 10 MiB cada) do projeto ou de CODEX_HOME/generated_images
para o histórico da sessão. Ignorar links externos e caminhos fora dessas raízes.

## Arquivos, etapa 1: ver

**Status: aprovado em 2026-12-24 e implementado.** Cenários "Arquivos: …" no mockup.

Decisão: a Luna passa a ter gerenciador de arquivos, em três etapas: ver (esta), editar (CodeMirror 6, `Ctrl+S`) e organizar (criar, renomear, mover, excluir para a lixeira). Muda o plano original "só leitura, editar fora".

| Item | Regra |
|---|---|
| Aba "Arquivos" | terceira aba da barra direita, e ícone de pasta na barra recolhida |
| Abas do painel | só a aba ativa mostra o nome; as outras, só o ícone com o nome ao passar o mouse |
| Árvore | pasta da sessão (ou da cópia), pastas fechadas no início, pastas antes dos arquivos |
| Ignorados | `.git` e o que o `.gitignore` cobre ficam escondidos; botão de olho "Mostrar ignorados" os mostra apagados |
| Atualizar | botão "Atualizar", e ao terminar uma ação do agente |
| Abrir | um arquivo por vez, no lugar da árvore; "Voltar para a árvore", pasta e nome no topo, "Abrir no editor" |
| Markdown | abre formatado; botão "Ver como texto". Links vão para o navegador; link para arquivo do projeto abre na aba; nada remoto é carregado |
| Outros | texto e código como texto; PNG, JPEG, GIF e WebP como imagem (até 10 MB); SVG como texto |
| Na conversa | nome de arquivo nas ações e nas respostas fica clicável, só se o arquivo existe na pasta da sessão. A aba não abre sozinha |
| Estados | "A pasta está vazia.", "Grande demais ou binário para mostrar aqui." (texto acima de 1 MB), "Este arquivo não existe mais." |
| Segurança | a Luna só lê dentro da pasta da sessão; atalho que aponta para fora não é seguido; conteúdo nunca vira HTML |

## Arquivos, etapa 2: editar

**Status: aprovado em 2026-12-24 e implementado.** Cenários "Editor: …" no mockup (ele simula o CodeMirror: cores e números de linha são ilustrativos). O CodeMirror somou 1,6 MB ao binário (19,0 → 20,6 MB) e só é carregado ao editar.

| Item | Regra |
|---|---|
| Editar | texto e código abrem direto no editor (CodeMirror 6, carregado só ao abrir um arquivo). Markdown abre formatado; "Ver como texto" é o modo de edição |
| Não salvo | bolinha e botão "Salvar" no topo; `Ctrl+S` salva. Na árvore, o arquivo ganha a bolinha |
| Salvando | botão "Salvando…" desligado; ao terminar, aviso "Arquivo salvo." |
| Trocar de arquivo ou de aba | a alteração fica guardada enquanto a Luna está aberta; não pergunta nada |
| Fechar a Luna | com alteração não salva: "Fechar sem salvar?", com o nome dos arquivos · Cancelar · Fechar sem salvar |
| Mudou no disco | sem alteração sua, a aba recarrega. Com alteração: "Este arquivo mudou no disco depois que você começou a editar." · "Descartar a minha e recarregar" · "Salvar a minha por cima". Nada é sobrescrito sem esse clique |
| Apagado | "Este arquivo foi apagado. Salvar cria ele de novo." · "Descartar" |
| Falha | "Não foi possível salvar: {motivo}."; o texto continua no editor |
| Não editável | binário ou acima de 1 MB, como na etapa 1; imagem só é vista |
| Segurança | grava só dentro da pasta da sessão, sem seguir atalho para fora, e mantém as permissões do arquivo. Salvar é ação sua: não passa por aprovação |

## Arquivos, etapa 3: organizar

**Status: aprovado em 2026-12-24 e implementado.** Cenários "Organizar: …" no mockup. O arrasto usa eventos de ponteiro, não o arrasto nativo do HTML (o GTK aborta o app no backend `broadway`). Em montagens internas do sistema, como `/tmp`, o `gio` não tem lixeira: aparece a mensagem de falha e nada é apagado.

| Item | Regra |
|---|---|
| Criar | botões "Novo arquivo" e "Nova pasta" no topo da árvore (na raiz); no menu de uma pasta, "Novo arquivo aqui" e "Nova pasta aqui". O nome é digitado na própria árvore: Enter cria, Esc cancela. Arquivo novo abre no editor |
| Menu | botão "⋯" na linha ou botão direito: "Renomear" (F2), "Mover para…", "Excluir" (Del) |
| Renomear | na própria árvore, com o nome selecionado sem a extensão |
| Mover | arrastar para uma pasta, ou "Mover para…" com a lista de pastas (funciona pelo teclado) |
| Nunca sobrescreve | "Já existe um item com esse nome." · "Nome inválido." (barra, "." ou "..") |
| Excluir | confirmação "Mover {nome} para a lixeira?" · pasta: "A pasta vai com tudo o que tem dentro." · "Dá para recuperar pela lixeira do sistema." · Cancelar · Mover para a lixeira |
| Avisos na confirmação | "Há alterações não salvas, que se perdem." e "O agente está trabalhando nesta pasta." |
| Sem lixeira | "Não foi possível mover para a lixeira. Nada foi apagado." A Luna nunca apaga de vez |
| Depois | arquivo aberto e alterações não salvas acompanham o novo caminho; excluído, a aba volta para a árvore |
| Protegido | `.git` e o que está dentro não é criado, renomeado, movido nem excluído pela Luna |
| Segurança | só dentro da pasta da sessão, sem seguir atalho para fora; um atalho é renomeado ou excluído como atalho, nunca o alvo |

## Anexos na mensagem

**Status: aprovado em 2026-12-24 e implementado.** Arrastar um arquivo de fora ainda precisa ser conferido numa sessão gráfica real (a janela de teste não permite). Cenários "Anexos: …" no mockup. Vale para o chat e para a nova sessão; a CLI no terminal fica para depois.

| Item | Regra |
|---|---|
| Entrada | botão de clipe "Anexar arquivo" (seletor do sistema), arrastar para a caixa ("Solte para anexar") e `Ctrl+V` de imagem ou de arquivo copiado |
| Posição | o marcador `[img1]` (imagem) ou `[arq1]` (outro arquivo) entra onde está o cursor |
| Acima da caixa | miniatura numerada da imagem ou nome do arquivo, cada um com "Remover {nome}"; clicar na miniatura abre em tela cheia |
| Sincronia | remover a miniatura tira o marcador; apagar o marcador tira o anexo |
| Limite | até 10 por mensagem, 10 MB cada. "{nome} tem mais de 10 MB e não foi anexado." · "No máximo 10 anexos por mensagem." |
| Ao agente | texto e anexos na ordem montada. Imagem (PNG, JPEG, GIF, WebP) vai como imagem; o resto, e imagem quando o agente não aceita, vai como referência à cópia |
| Enviada | texto e imagem na mesma ordem; outro arquivo aparece como etiqueta com o nome; clicar na imagem abre em tela cheia |
| Fila | a mensagem na fila leva os anexos; tirar da fila os apaga |
| Guarda | cópia na pasta de dados da Luna, por sessão; o original não é alterado; excluir a sessão apaga as cópias |
| Segurança | o tipo de imagem é conferido pelo conteúdo, não pela extensão; o nome é saneado; a interface não envia caminho de arquivo, e a imagem é mostrada só como imagem |

## Projetos, pasta e worktree

**Status: aprovado em 2026-12-24 e implementado.** Cenários "Projetos: …" e "Sem projeto: …" no mockup. Substitui "Abrir pasta" no rodapé da barra lateral e o ícone de worktree dentro da caixa de mensagem.

| Item | Regra |
|---|---|
| Rodapé da barra lateral | só os ícones de uso, arquivadas e configurações |
| "Nova sessão" | abre a janela "Nova sessão": busca, projetos salvos (o usado por último primeiro; nome e caminho), "Sem projeto" e "Abrir pasta…" |
| "+" de um projeto | vai direto à tela de nova sessão nele, sem janela |
| Janela | foco na busca; setas e Enter escolhem; Esc e clique fora fecham. "Nenhum projeto com esse nome." · "Nenhum projeto salvo ainda." · pasta movida: "Pasta não encontrada: {caminho}", sem poder escolher |
| "Abrir pasta…" | seletor de pasta do sistema; a pasta entra na lista e abre a nova sessão nela |
| Linha abaixo da caixa | dois botões com nome: o da pasta (nome do projeto ou "Sem projeto") e "Worktree". Vale na nova sessão, na conversa e na nova sessão de terminal |
| Botão da pasta | abre a mesma janela; numa conversa, a sessão atual não muda de pasta: a escolha começa outra |
| Botão "Worktree" | mesmas regras e textos do antigo ícone (isolar, primeiro commit, sem volta); apagado em "Sem projeto": "Sem projeto não há cópia isolada." |
| Sem projeto | título "O que vamos fazer?"; cabeçalho "{agente}, sem projeto"; grupo "Sem projeto" no fim da barra, só quando há sessões |
| Excluir sessão sem projeto | "Excluir a sessão {título}? Ela não tem projeto: os arquivos criados nela também são apagados." |
| Primeiro uso | continua o "Abrir pasta" do centro; "Nova sessão" abre a janela |

## Seletores das configurações

**Status: aprovado em 2026-12-24 e implementado.** Cenário "Configurações: Geral" do [mockup](mockup/index.html).

| Item | Regra |
|---|---|
| Cartões de escolha | um componente para "uma entre poucas opções, todas à vista": ilustração, nome, uma linha de texto e marca de escolhido (borda e ponto na cor de destaque); grupo de opções, com setas para trocar e Tab para entrar e sair |
| Abrir sessões como | cartões "Chat" ("A conversa aparece na Luna, com aprovações e medidor de contexto.") e "Terminal" ("A CLI abre no terminal. As permissões são as da própria CLI."), com "Vale para sessões novas." abaixo; substitui o controle segmentado |
| Tema | cartões no lugar da lista do sistema: "Luna" ("O tema da Luna, claro ou escuro como o sistema.") e um por tema de plugin ligado ("Do plugin {nome}." e, com imagem de fundo, "Do plugin {nome}, com imagem de fundo."); a ilustração é a imagem de fundo do tema, ou a inicial do nome; "Temas vêm dos plugins ligados." abaixo; clicar já aplica |
| Interruptor | o de ligar plugin vira componente próprio, com a mesma aparência |
| Sem mudança | provedor, modelo e effort e o botão de permissão já são componentes próprios; campos de texto continuam campos de texto |

## Grade de painéis

**Status: aprovada e implementada.** Cenários "Grade: …" do [mockup](mockup/index.html).

| Item | Regra |
|---|---|
| Painel | uma sessão livre, de qualquer projeto e CLI, em chat ou terminal; até 4; a mesma sessão não ocupa dois painéis |
| Arranjo | 2 lado a lado; 3 com um alto à esquerda e dois empilhados; 4 em 2 × 2; com 1, a tela é a de hoje |
| Adicionar | botão "+" no topo da sessão e no cabeçalho de cada painel; abre a janela "Adicionar painel", com uma busca ("Buscar sessão ou projeto") e uma só lista: "Sessão que já existe" (as que não estão na grade) e "Sessão nova em" (projetos, "Sem projeto", "Abrir pasta…"); com 4, o "+" fica apagado com "No máximo 4 painéis" |
| Cabeçalho do painel | lua de estado, título, CLI e projeto, "+" e "×" ("Tirar da grade (a sessão continua)") |
| Corpo | a conversa, com as aprovações dentro do painel, ou o terminal; cada painel com a sua caixa (anexo, CLI, modelo, effort, enviar ou parar) e, abaixo, pasta e Worktree |
| Sessão nova | o painel mostra "O que vamos fazer em {projeto}?"; a CLI é escolhida na própria caixa |
| Foco | um painel tem a borda na cor de destaque; clicar no painel o foca; alterações, terminal e arquivos da direita são os dele |
| Chat ou terminal | a janela "Nova sessão" / "Adicionar painel" tem o interruptor "Abrir a CLI no terminal". É a mesma escolha de "Abrir sessões como" das Configurações e fica lembrada; vale para as sessões criadas dali em diante, sem mudar os painéis já abertos |
| Barra lateral | clicar numa sessão a coloca no painel em foco; se ela já está na grade, o foco vai para o painel dela |
| Lembrança | painéis e foco voltam ao reabrir a Luna; sessão excluída ou arquivada sai da grade |
| Barra direita | recolhe quando a grade abre, para sobrar largura; num painel de sessão nova mostra só os arquivos do projeto (e painéis de plugin); sem projeto, não aparece, pois ainda não há pasta |
| Teclado | só o painel em foco recebe o cursor ao abrir; "×" não muda o foco, a não ser que feche o painel focado |

## Avisos do sistema

**Status: aprovada e implementada.** Cenários "Avisos: …" do [mockup](mockup/index.html).

| Item | Regra |
|---|---|
| Quando | só com a janela da Luna fora de foco. Em chat: o agente termina a resposta (sem mensagem na fila), pede permissão ou para com erro. No terminal: só quando a CLI encerra, pois a Luna não sabe o que se passa dentro dela |
| Texto | título: o nome da sessão. Corpo: "{CLI} terminou · {projeto}", "{CLI} pede permissão · {projeto}", "{CLI} parou com um erro · {projeto}" ou "A CLI encerrou · {projeto}" |
| Privacidade | nada do que o agente escreveu, nenhum comando nem caminho; o aviso pode aparecer na tela de bloqueio |
| Clicar | abre a sessão (na grade, foca o painel dela) e pede ao sistema para trazer a Luna para a frente |
| Aprovar | nunca pelo aviso: a decisão é sempre dentro da Luna |
| Configurações | Geral, grupo "Avisos", interruptor "Avisos do sistema", ligado por padrão. Som e exibição são os do sistema |
| Sem serviço de avisos | a Luna segue normal, sem erro na tela |

## Pantera animada

**Status: aprovada e implementada.** Gestos da [demo](mockup/mascote.html), em SVG e CSS, sem biblioteca. Em vez de animação contínua, ela alterna duas poses num intervalo (a animação contínua gastava mais de um núcleo de CPU na janela de teste). Com "reduzir movimento" no sistema ela fica parada. É a logo da Luna (`data-luna="logo"`), então plugins não a trocam.

| Onde | Estado | Gesto | Texto ao lado |
|---|---|---|---|
| Sessão nova (72 px; nos painéis da grade não aparece, por espaço) | parada | pisca a cada 5 s | — |
| Fim da conversa (44 px), sem resposta ainda ou raciocinando | pensando | olha para os lados, mexe a orelha | "Pensando" |
| Fim da conversa, usando ferramenta ou escrevendo | trabalhando | olhos e cabeça acompanham | "Trabalhando" |
| Fim da conversa, aguardando aprovação | pede permissão | inclina a cabeça, olhos âmbar | "Pede permissão" |
| Fim da conversa, 4 s após a resposta | terminou | pula, olhos fechados | "Terminou" |
| Fim da conversa, último item é erro | erro | cabeça tombada e olhos vermelhos, parada | "Erro" |

Fora desses casos ela não aparece na conversa. A barra lateral segue com o ícone parado.

## Preparar a worktree

**Status: aprovada e implementada.** Cenários "Preparo: …" do [mockup](mockup/index.html).

| Item | Regra |
|---|---|
| Onde configurar | botão ao lado de "Worktree" ("Preparar cópia…"; configurado, mostra o resumo, ex.: "2 arquivos · pnpm install"), na sessão nova com Worktree marcado e em sessão já numa cópia; e a linha "Preparo" no diálogo "Levar para a cópia" |
| Vale para | o projeto: toda cópia nova dele. Guardado na Luna, nunca no repositório, para um repositório clonado não fazer a Luna rodar comandos |
| Arquivos | lista dos arquivos ignorados pelo git na pasta do projeto, com caixa de marcar, mais um campo para outro caminho relativo. Marcado e fora do `.gitignore`: aviso de que aparece nas alterações. A Luna só copia; não mostra o conteúdo |
| Comando | um programa e seus argumentos, sem shell ("&&", "\|" e ">" são recusados). Com arquivo de lock conhecido, oferece a sugestão; nunca preenche sozinho. Aviso: roda sem pedir permissão, com os scripts do repositório |
| Quando roda | na sessão nova, assim que a cópia é criada, antes do agente ou da CLI abrir; depois de "Levar para a cópia", antes do próximo envio. A mensagem espera. No primeiro commit ("Criar e levar") não há a linha "Preparo" |
| Andamento | cartão na conversa (ou no painel do terminal): arquivos copiados, comando, saída e "Parar" |
| Falha | código de saída e saída; "Tentar de novo", "Enviar sem preparar" (no terminal, "Abrir sem preparar") e "Ajustar preparo". Arquivo que sumiu é pulado com aviso |
| Pronto | recolhe numa linha: "Cópia preparada · {resumo} · {tempo}" |
| Sem configuração | nada muda em relação a hoje |


## Atualização da Luna

**Status: aprovado em 2026-12-24 e implementado.** [Mockup](mockup/atualizar.html).

| Item | Regra |
|---|---|
| Quando procura | ao abrir e no botão "Procurar atualizações" de Configurações › Geral; nada é baixado sem clique. Ao abrir, falha de rede não mostra aviso |
| Aviso | cartão no canto inferior direito, sem travar a tela: versão nova, "O que mudou" (página da versão no navegador), "Depois" e "Atualizar". "Depois" vale até a próxima abertura |
| Baixando | barra com o que foi baixado e "Cancelar" |
| Pronta | "Depois" ou "Reiniciar". Com agente trabalhando, o cartão diz quantos, e "Depois" é o botão principal; o outro é "Reiniciar mesmo assim" |
| Falha | o motivo, "Nada foi alterado", "Tentar de novo" e "Abrir a página" |
| Instalada onde a Luna não pode gravar (`.deb`; no macOS, app fora de uma pasta gravável) | só avisa; "Abrir a página" no lugar de "Atualizar" |
| Compilada do código | "Versão local", botão desligado, "Esta cópia não se atualiza." |
| Segurança | só o GitHub Releases deste repositório; o arquivo só é instalado com assinatura ed25519 válida (chave pública embutida no programa). Nada do usuário é enviado além do pedido HTTP |

## Luna Dev

**Status: aprovado em 2026-12-24 e implementado.** [Mockup](mockup/dev.html).

Toda cópia compilada do código é a **Luna Dev**; só o build de release é a **Luna**.

| Item | Luna | Luna Dev |
|---|---|---|
| Id do aplicativo (janela única e ícone) | `dev.luna.app` | `dev.luna.app.dev` |
| Dados (banco, plugins, worktrees, imagens) | `~/.local/share/luna` | `~/.local/share/luna-dev`, começa vazia |
| Nome no menu e na janela | Luna | Luna Dev |
| Ícone | pantera | pantera com faixa "DEV" |
| Barra esquerda | pantera | pantera com etiqueta "DEV" embaixo |
| Menu de aplicativos | instalado pelo `install.sh` ou `.deb` | `make install-user` |
| Binário do build | `bin/luna` | `bin/luna-dev` |
| Atualização | sim | não |

As duas podem ficar abertas ao mesmo tempo. Os logins e as configurações das CLIs dos agentes são os mesmos.

## Catálogo atual de componentes e movimento

Visualização estática e interativa: [componentes.html](componentes.html).

Alterações de UI não exigem mockup aprovado em issue; basta reutilizar os tokens de `frontend/src/app.css` e os componentes abaixo, mantendo este documento e `componentes.html` atualizados quando um componente, estado ou texto mudar.

### Tokens de movimento (`frontend/src/app.css`)

| Token | Valor | Uso |
|---|---|---|
| `--slide` | `300ms cubic-bezier(0.22, 1.08, 0.36, 1)` | largura e entrada de `Sidebar` e `RightPanel` |
| `--motion-fast` | `180ms cubic-bezier(0.2, 0.8, 0.2, 1)` | botões (`hover`, `active` com `scale(0.97)`) e transições curtas |
| `--motion-base` | `280ms cubic-bezier(0.22, 1.04, 0.36, 1)` | fundo de modais (`backdrop-in`) e expansão do `PlanCard` |
| `--motion-spring` | `310ms cubic-bezier(0.34, 1.32, 0.64, 1)` | modais (`dialog-in`), seletores/popovers (`popover-in`) e cards (`card-in`) |

Todos os tokens são zerados em `@media (prefers-reduced-motion: reduce)`.

### Componentes recentes além do M1

| Componente | Função |
|---|---|
| `QuestionButton` / `QuestionCard` | alternador **Planejamento** e seletor interativo em steps fixo acima do composer (`ask_question` ou bloco `luna-plan`) |
| `PlanCard` | card recolhível **Plano** exibindo blocos `luna-plan-summary` |
| `BranchPicker` | seletor de branch local e criação de nova branch ao lado de **Worktree** |
| `Picker` / `ModelPicker` / `ProjectPicker` | menus suspensos em pílula com busca e animação `popover-in` |
| `CommandMenu` | menu `@` de comandos/skills (com `luna-*` sempre primeiro) |
| `Switch` | interruptor binário padronizado |
| `SettingsDialog` | modal ampliado com navegação lateral em seções (**Geral**, **Aparência**, **Avisos**, **Atualizações**, **Plugins**, **Navegador**, **CLIs**) |
| `LunaVersion` | seção de atualização exibindo notas da release em Markdown inline |

## Provedores de API do agente Luna — aprovado, implementação em andamento

No diálogo Configurações, a seção **Provedores de API** lista provedores cadastrados. Cada item apresenta nome, tipo, modelo e estado da credencial: guardada no cofre, temporária, necessária ou sem chave. A ação **Adicionar provedor** abre um formulário com tipo (OpenAI, Anthropic, Google ou compatível com OpenAI), nome, endereço de API quando aplicável, modelo e campo de chave mascarado. O formulário informa que o cofre do sistema é usado quando disponível e, caso contrário, a chave fica apenas na memória enquanto a Luna estiver aberta. Em edição, campo de chave vazio mantém a chave existente. Incluir ações para salvar, cancelar, remover e testar conexão; testes de conexão que gerem tokens devem declarar que podem ter custo. Erros ficam no formulário sem repetir a chave.

Na nova sessão, **Luna** é uma opção de agente. O seletor de modelo lista os perfis configurados; não deve apresentar um perfil como utilizável se precisar de chave novamente. A execução mostra ações, solicitações de permissão e erros nos componentes de conversa existentes. Edição e comandos exigem confirmação, exceto quando o usuário escolhe **Permitir tudo** na sessão. Avisar que comandos podem acessar arquivos fora da pasta da sessão.

O campo **Modelo padrão (opcional)** substitui o modelo obrigatório: vazio, o item mostra "Todos os modelos". O seletor da sessão lista todos os modelos de texto com ferramentas, com busca; com mais de um perfil, o nome é `modelo · perfil`.

Com mais de um perfil, o seletor agrupa os modelos sob o nome do provedor (no lugar de `modelo · perfil`); a busca considera os dois.

## Horário e copiar nas mensagens

Em todos os agentes. Cada mensagem do usuário (alinhado à direita) e o fim de cada resposta terminada têm o horário (`14:32`; com `dd/MM` se não for de hoje) e o botão **Copiar**, sempre visíveis; o ícone vira ✓ por 1,5 s. O da resposta copia o Markdown de todos os textos dela, sem as ações.

**Tabelas:** as colunas não quebram palavras no meio; se a tabela não couber, rola na horizontal.

No formulário do provedor, "Uso e limites" tem o campo **Resumir a conversa ao passar de (tokens)**; 0 usa a janela do modelo (400 mil se desconhecida). O agente Luna oferece `@compactar` e `@auto-compact-luna` no menu e usa o medidor de contexto existente.

## Digitação e rolagem da conversa

**Status: aprovado em 2026-12-25.** Mockup: `specs/mockup/digitacao.html`.

| Item | Regra |
|---|---|
| Primeiro envio | Exibir a mensagem e seus anexos acima da pantera pensando desde o primeiro quadro, sem repetir a entrada ao confirmar. Em falha, restaurar o rascunho. |
| Onde | resposta e raciocínio, em todos os agentes |
| Ritmo | o que chegou aparece em até 500 ms, nunca abaixo de 200 caracteres por segundo |
| O que não anima | histórico ao abrir a conversa, mensagens do usuário, cartões de ferramenta; com "reduzir movimento", o texto aparece direto |
| Cursor | bloco discreto na cor de destaque, piscando, só no texto que está sendo escrito |
| Acompanhar | no final, a conversa acompanha mudanças de altura antes da pintura do mesmo quadro, mantendo o mascote estável; rolar para cima para; voltar ao final (ou enviar mensagem) retoma |
| Botão | "Ir para o final", redondo, seta para baixo, centralizado sobre o fim da conversa; aparece só fora do final |
| Copiar | copia o texto inteiro que já chegou, não só o revelado |

## Uso e limite do provedor (agente Luna)

**Status: aprovado em 2026-12-25.** Mockup: `specs/mockup/uso.html`. Decisões de 2026-12-25.

| Item | Regra |
|---|---|
| Embaixo do campo | uma linha, sem quebrar: `5h 12% · 7d 38%` quando o provedor informa limite; senão `2,8k tokens` |
| Cores | âmbar a partir de 80%; vermelho em 100% |
| Dica | plano, janelas e quando zeram; tokens da sessão e custo estimado quando conhecido |
| Tela "Uso" | um bloco por provedor com limite, junto das CLIs: 5 horas, Semana e Mês |
| Fonte | OpenKodo: `GET /api/plugin/usage` com a chave do cofre; consulta ao abrir e ao fim de cada resposta, no máximo uma a cada 60 s |
| Falha | a linha volta a mostrar os tokens; na tela, "Não foi possível consultar" |

## Redesenho "Palco"

**Status: aprovado e implementado (2026-12-26).** Mockup: [redesenho/index.html](mockup/redesenho/index.html). Substitui o layout das seções anteriores; os textos e as regras de negócio delas continuam valendo.

| Item | Regra |
|---|---|
| Base | direção "Palco" escolhida pelo usuário, com barra lateral à esquerda (sem abas no topo) |
| Barra lateral | 260 px: Nova sessão, Buscar (Ctrl K), sessões por projeto, ícones de uso, arquivadas e configurações; recolhe para 60 px e lembra |
| Lista de sessões | árvore compacta ([mockup](mockup/sidebar-lista/index.html), opção A): cabeçalho do projeto com seta, nome e contagem, recolhível; sessões ligadas por uma linha vertical, uma linha cada (estado, título, idade). A selecionada e a que pede permissão têm duas linhas (situação · agente · idade); nas demais o agente fica na dica ao passar o mouse. Cada projeto mostra 5 e "Mostrar mais N" (com 6, mostra todas); a selecionada e as que pedem permissão nunca ficam escondidas |
| Coluna central | conversa e caixa usam a mesma coluna (até 720 px), centralizada no espaço livre entre a barra lateral e os cards; sem cards, no painel inteiro |
| Raciocínio e ações ([mockup](mockup/atividade/index.html)) | card de atividade na conversa; regras em "Linha do tempo do agente" |
| Cards na conversa | o card do Plano fica centralizado na coluna |
| Caixa | flutuante, com anexo, um seletor único "provedor · modelo · effort", pasta, branch/Worktree, Planejar, contexto e enviar; com pouca largura os rótulos viram ícones |
| Animação dos cards | o card desliza 32 px da borda e esmaece (440 ms, entrada e saída); a conversa e a caixa deslizam para a nova posição só com `transform`. Com "reduzir movimento", sem animação |
| Cards flutuantes | "Alterações" e "Plano", no canto direito, cada um com uma pílula no topo da sessão. "Alterações" nunca abre sozinho: só ao clicar na pílula, e não é lembrado entre aberturas. "Plano" aparece quando o agente publica os passos; minimizado, é lembrado |
| Painel direito | 452 px, para Terminal, Arquivos (e editor), Worktrees, revisão de Alterações e plugins; abre pelos ícones do topo e esconde os cards; × recolhe |
| Grade | até 4 painéis, cada um com a própria caixa: anexo, seletor "provedor · effort", Planejar (ícone) e enviar. Pasta, branch, Worktree e contexto ficam na sessão sozinha |

### Linha do tempo do agente

**Status: aprovado e implementado (2026-12-26).** Mockup: [atividade/index.html](mockup/atividade/index.html). `components/ActivityCard.svelte` e `components/TimelineStep.svelte`.

| Item | Regra |
|---|---|
| Card | cada trecho seguido de raciocínio e ações vira um card; uma mensagem (ou aprovação, pergunta) encerra o trecho |
| Cabeçalho | "Atividade" enquanto roda; depois "Concluído" ou "Interrompido", com o número de ações, a duração e as falhas |
| Altura | sempre 1 ação (52 px); continua aberto quando o turno termina |
| Rolagem | própria, seguindo a ação mais nova com desaceleração; rolar, clicar ou usar o teclado pausa e mostra "Acompanhar" no cabeçalho |
| Linha | ícone de traço, verbo, objeto e, à direita, check ou ×; um fio liga os ícones quando há detalhe aberto |
| Nome | deduzido do título e da entrada da ferramenta; o não reconhecido vira "Rodou <programa>", "Usou <ferramenta>" ou o título do agente |
| Abrir | a linha mostra "Comando" ou "Entrada" e "Saída" dentro do card, que cresce para 264 px; um detalhe por vez |
| Raciocínio | fechado; "Pensando…" enquanto chega |
| Em andamento | verbo no gerúndio com brilho, ícone destacado, tempo decorrido e luz no topo do card |
| Falha | linha em vermelho e contagem no cabeçalho; não abre sozinha |
| Parada sem terminar | "interrompida" |
| Repetidas | leituras seguidas iguais viram uma linha com "×N" |
| Imagens | abaixo do card, sempre à vista; lado a lado com 160 px de altura, sem rótulo, quebrando a linha quando não cabem (vale também nas mensagens) |
| Movimento | o card entra subindo e a linha nova desliza; com "reduzir movimento", sem animação |

### Plano ao vivo

Com "Card flutuante de etapas" ligado, cada pedido pede ao agente que publique etapas em tarefas com vários passos, mesmo sem Planejamento (quem não tem ferramenta de tarefas não publica). Desligar o modo de perguntas avisa o agente, na mensagem seguinte, que as regras anteriores não valem mais (2026-12-26).

| Item | Regra |
|---|---|
| Origem | a lista de passos publicada pelo agente (`TaskCreate`/`TaskUpdate`, `TodoWrite`, `todowrite`, `update_plan` do agente nativo ou, para quem não tem ferramenta própria, `update_plan` no MCP `luna-question`). O pedido no modo Planejar instrui o agente a publicar e atualizar os passos durante a implementação |
| Onde | card "Plano" na sessão sozinha (a lista não se repete na conversa); na grade, lista dentro da conversa |
| Estados do passo | concluído (✓, texto apagado), em andamento (anel girando enquanto o agente trabalha, em negrito), pendente (círculo tracejado) |
| Contagem | "N de M" no card; "Plano N/M" na pílula do topo quando minimizado |
| Agente nativo | `update_plan` existe só com Planejar ligado, até 30 passos, só no agente principal |

Agente que não publica passos não mostra o card: a Luna não inventa o progresso.

Em aberto: o "Planejamento" aparece como "Planejar" na caixa; "Preparar cópia…" não está na caixa da conversa (fica em "Levar para a cópia" e na nova sessão de terminal).

### Revisão de alterações
[Mockup aprovado](mockup/alteracoes.png). “Arquivos” mostra o total e a quantidade de pendentes, excluindo aceitos e commitados. Agrupar por diretório na ordem recebida, com “Raiz” para arquivos sem pasta. Cada cabeçalho mostra a quantidade e permite recolher e expandir pelo teclado ou clique. Preservar a seleção e o estado de expansão durante atualizações. Exibir status Git, nome, seleção e confirmação de revisão. No diff, destacar nome e estatísticas acima do caminho. Aceitar, Rejeitar e editar passam para a linha seguinte quando faltar espaço. Preservar confirmação de rejeição, carregamento, vazio, erro e truncamento.

A partir de 520 px úteis, a lista à esquerda ocupa 25% (160–230 px) e o diff ocupa o restante à direita, com rolagens independentes. Em áreas menores, “Arquivos” abre a lista sobre o diff. Selecionar, pressionar Escape ou clicar fora fecha a lista. O rodapé Git permanece em toda a largura.

## Luna Visuals
Com o plugin ativo, enviar o guia completo a cada turno. Cada resposta com bloco
luna-visual válido representa uma versão da conversa, recuperada do histórico carregado.
Durante a geração mostrar progresso, em erro indicar prévia inválida sem aprovação.
Cartão com miniatura e “Abrir no Visuals”. Abrir a aba direita ao receber uma versão.
Selecionar uma tela e um elemento adiciona referência removível à mensagem.
“Ver todas” expande para comparar versões com zoom e rolagem. “Voltar ao chat”
restaura o painel. “Aprovar e implementar” envia a versão inteira ao agente ocioso
sem alterar rascunhos ou permissões. A aprovação fica registrada na conversa.
Prévia em iframe sem scripts, formulários nem rede, com HTML reconstruído
por lista de tags permitidas e CSS inline. Sem execução no documento da Luna.

### Visuals — navegação local e imagens
Ícone de paisagem presente na barra e na aba, inclusive sem conteúdo.
A miniatura abre a lateral. Clique na imagem ajusta à janela da Luna.
Esc ou novo clique retorna. Ctrl + roda altera zoom sem mudar o zoom da Luna.
Campo “HTML do projeto ou URL” aceita .html/.htm relativos ao projeto
com os limites do leitor de texto. Prévia estática sem scripts, navegação ou rede.
Sites locais e externos por HTTP(S) abrem somente por envio explícito, em iframe
com scripts, sem mesma origem. Fechar retorna à imagem ou ao mockup.
Erro de leitura ou endereço inválido exibe aviso. Servidores podem bloquear iframe.

### Links do chat
O campo do Visuals inicia vazio, com nome acessível e sem exemplo visível.
Clique esquerdo abre o navegador padrão. Botão direito nos links HTTP(S)
locais e externos abre, junto ao ponteiro e acima da conversa, “Abrir no Visuals” e “Abrir no navegador padrão”.
Aceitar também endereço local com porta sem esquema. Esc fecha o menu.
Abrir no Visuals usa a sessão da mensagem e preenche o endereço.

O menu mostra host e porta acima das ações com ícones. A seleção por teclado
fica dentro da linha. Antes de abrir localhost, 127.0.0.1 ou [::1], verificar
a conexão TCP local. Se falhar, mostrar o destino e “Tentar novamente”.
A verificação não faz requisições HTTP nem acessa hosts externos.

### Melhorias de 2026-12-26
**Status: aprovado e implementado.** Substitui o que as duas seções acima dizem sobre o campo de endereço e o iframe sem origem. Mockup: `node specs/mockup/visuals-melhorias/serve.mjs`, `http://127.0.0.1:5199/?cena=antes` ou `?cena=depois`. O mockup não mostra a barra recolhida: o primeiro desenho foi reprovado.

| Item | Regra |
|---|---|
| Caixa de endereço | sai. Não há campo nem URL à vista: com um site aberto, aparecem o site e o botão **Fechar página** |
| Sites | iframe com `allow-scripts allow-same-origin allow-forms`, para apps locais terem origem, cookies e módulos. Recusar endereço com a mesma origem da Luna |
| Servidor local fora do ar | continua "Servidor local indisponível" com **Tentar novamente** |
| HTML do projeto | abre só pelo menu do chat; segue estático, sem scripts |
| Menu "Abrir no Visuals" | em endereços `http`, `https` e `localhost` de texto, código na linha, bloco de código, saída de comando e mensagem do usuário; e em arquivos `.html`/`.htm`. Nunca em `.md` nem código-fonte. Clique esquerdo não muda |
| Resumo do Luna Visuals | o guia deixa de mostrar o modelo dentro de bloco de código; o resumo sai como texto. Código de verdade mantém a caixa |
| Barra recolhida | 72 px; itens de 40×40 com as iniciais do título e um ponto de status; projetos separados por linha; nome completo ao passar o mouse |

### Encerramento após merge
Em Plugins, Worktree por conversa ativo revela o Switch “Voltar à main após o merge” (global, persistente, desligado inicialmente). Desligado abre o início do projeto, assim como na ausência de conversa na main ativa. Sem checkout. Após merge local confirmado e sessão ociosa, remover a cópia sem alterações, levando os ignorados que a instalação ou o build refaz e os iguais aos da pasta do projeto (outro ignorado mantém a cópia), arquivar e recolher a linha em 180 ms. Preservar foco em segundo plano. Aviso por 4 s com Ver histórico. Com movimento reduzido, transição imediata. Alterações, processos, falha de acesso ou estado incerto impedem a remoção. Exibir Limpeza pausada e permitir revisão.
