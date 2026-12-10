# Visual Trilho (direção B)

Substitui o layout de [ui-redesign.md](ui-redesign.md) quando aprovado. Mockup aprovado: [mockups/luna-visual-novo/index.html](mockups/luna-visual-novo/index.html), aba "B · Trilho". Comportamento, protocolo e dados não mudam. Branch local `feat/visual-trilho`, sem push até o mantenedor testar. Voltar ao visual atual: `git switch main`.

## Princípios

- ADE silencioso: quatro faixas fixas (trilho, sessões, conversa, painel direito), sem decoração.
- Tokens atuais de `apps/ui/src/styles/theme.ts` e de [ui-redesign.md](ui-redesign.md). Nenhuma cor nova. Cor só em status.
- Status por forma: rodando = ponto cheio com pulso, aguardando = anel vazado âmbar, concluído = ponto verde.

## Layout (desktop)

| Faixa          | Largura     | Conteúdo                                                                                  |
| -------------- | ----------- | ----------------------------------------------------------------------------------------- |
| Trilho         | 48px        | Marca (lua), Sessões, Agendamentos, Hosts; Configurações no rodapé. Ativo = fundo elevado |
| Sessões        | 232px       | Sessões agrupadas por projeto (rótulo em caixa alta), ponto de status, título, tempo mono |
| Conversa       | flexível    | Cabeçalho 42px (título, projeto, branch mono), conversa, compositor                       |
| Painel direito | 400px, fixo | Abas Diff, Arquivos, Preview; Terminal em bloco inferior de 190px; fecha com ✕            |

- O painel direito é o Explorer sidebar existente ([explorer-sidebar.md](../docs/explorer-sidebar.md)), aberto por padrão. Cmd+E continua alternando.
- Terminal inferior reutiliza o painel de terminal existente, hospedado no Explorer.
- Fundo do trilho e do painel direito: `sidebar`. Conversa: `background`.

## Textos (contrato de copy)

Trilho: "Sessões", "Agendamentos", "Hosts", "Configurações" (tooltips). Painel: "Diff", "Arquivos", "Preview", "Terminal". Compositor: "Peça algo ao agente…". Demais textos ficam como estão.

## Estados

| Tela           | Estados a cobrir                                                                                              |
| -------------- | ------------------------------------------------------------------------------------------------------------- |
| Sessão         | principal, vazio, carregando, offline, permissão pendente (desenhados só o principal e a permissão no mockup) |
| Painel direito | Diff, Arquivos, Preview, Terminal, vazio, fechado (conversa ocupa a largura)                                  |
| Trilho         | item ativo, hover, com contador de pendências                                                                 |
| Demais telas   | configurações, novo workspace, hosts, onboarding, command center: mesmo trilho, conteúdo no lugar da conversa |

Claro e escuro em todas. Largura < 1100px: painel direito recolhe e abre como painel sobreposto.

## Plano de implementação (fatias pequenas, todas na branch local)

1. Trilho de 48px e reposicionamento de Configurações/Agendamentos/Hosts a partir do rodapé da sidebar (`components/left-sidebar.tsx`, `sidebar-nav-rows.tsx`).
2. Lista de sessões 232px agrupada por projeto, linhas com tempo mono (`sidebar-status-list.tsx`).
3. Explorer aberto por padrão com abas Diff/Arquivos/Preview e terminal inferior.
4. Cabeçalho e compositor da conversa.
5. Demais telas herdam o trilho; revisar estados claro/escuro.

## Fora de escopo

Protocolo, daemon, persistência, mobile.

## Mapa mockup × app (status da implementação)

Legenda: OK = feito e checado por typecheck/lint/teste; VER = feito, falta conferir na tela; FALTA = não feito.

| Detalhe do mockup B                                        | Onde está no app                                         | Status |
| ---------------------------------------------------------- | -------------------------------------------------------- | ------ |
| Trilho 48px: lua, Nova sessão, Agendamentos, Configurações | `components/app-rail.tsx`                                | VER    |
| Trilho: item ativo com fundo elevado                       | —                                                        | FALTA  |
| Trilho: Hosts                                              | rodapé da sidebar                                        | FALTA  |
| Lista 232px                                                | `DEFAULT_SIDEBAR_WIDTH` (só quem não tem largura salva)  | VER    |
| Sem cabeçalho de marca na lista                            | `left-sidebar.tsx`                                       | VER    |
| Rótulo de projeto em caixa alta                            | `sidebar-section-header.tsx` (já existia, 11px)          | VER    |
| Tempo em mono à direita da linha                           | `workspace-trailing/index.tsx` (preferência "timestamp") | VER    |
| Ponto de status por forma (cheio, anel, verde)             | `sidebar-workspace-row-content.tsx`                      | VER    |
| Cabeçalho da conversa 42px: título, projeto, branch mono   | cabeçalho atual do workspace                             | FALTA  |
| Placeholder "Peça algo ao agente…"                         | `i18n/resources/pt-BR.ts`                                | OK     |
| Painel direito aberto por padrão                           | `use-default-explorer-open.ts`                           | VER    |
| Abas: Diff, Arquivos                                       | `explorerSidebar.changes` = "Diff" (pt-BR)               | VER    |
| Aba Preview                                                | sem equivalente no Explorer                              | FALTA  |
| Terminal fixo embaixo (190px)                              | —                                                        | FALTA  |
| Mini-rail antigo de 56px ao recolher                       | `left-sidebar.tsx`                                       | FALTA  |

## Direção B · Painéis (escolhida em 2026-12-09)

Substitui o visual "trilho com bordas" atual. Mockup: canvas "Luna – 3 direções visuais da tela de sessão" (B · Painéis e B · Painel recolhido). Preto AMOLED, três cartões arredondados (raio 14) com 8px de vão, sem divisórias entre faixas.

- Acento azul-lua `#7aa7ff` só em: aba ativa, ponto "rodando", Commit, Enviar. Usar `theme.colors.palette.blue[400]` (já usado no app); não criar token novo.
- Painel direito recolhível: botão no cabeçalho das abas recolhe; recolhido vira alça de 44px com Expandir, Diff, Arquivos, Terminal (clicar em um ícone expande já na aba). Cmd+E continua alternando. Estado persiste por workspace (já existe em `workspace-layout-store`).
- Painel esquerdo (sessões) também recolhível: botão no cabeçalho do painel; recolhido vira alça de 52px com Expandir, Nova sessão, Agendamentos, Hosts e Configurações. Preferência global (`toggleDesktopAgentList` em `panel-store`, já existe). Os dois painéis recolhem de forma independente e usam o mesmo `CollapsedRail`.

## Auditoria de componentização (2026-12-09)

| Peça                                                 | Hoje                                                                                                                      | Lacuna                                                                                                     |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Recolher/expandir painel direito                     | Lógica pronta: `showExplorerSidebar`/`hideExplorerSidebar`/`toggleExplorerSidebar` (`workspace-tabs/explorer-sidebar.ts`) | Falta botão visível; só há Cmd+E                                                                           |
| Cartão de painel (fundo, borda, raio, vão)           | Não existe; cada área pinta o seu                                                                                         | Criar `PanelSurface` em `components/ui/` e usar nas 3 faixas                                               |
| Alça recolhida (esquerda e direita)                  | Não existe; a esquerda tem só `toggleDesktopAgentList` sem botão                                                          | Criar `CollapsedRail` reutilizável (ícones + expandir), usada no painel direito e no mini-rail da esquerda |
| Trilho de ícones                                     | `components/app-rail.tsx`, itens inline e rótulos fixos em pt-BR                                                          | Extrair `RailItem` e ler rótulos do i18n                                                                   |
| Linha de sessão, cabeçalho de grupo, ponto de status | Já são componentes (`sidebar-status-list`, `sidebar-section-header`, `sidebar-workspace-row-content`)                     | Só reestilizar                                                                                             |
| Botão de ícone                                       | `ToolbarButton`                                                                                                           | Reusar                                                                                                     |
| Abas Diff/Arquivos                                   | `SegmentedControl` / abas do Explorer                                                                                     | Reusar                                                                                                     |

Regra: nenhuma cor, raio ou vão novo fora de `theme.ts`; as 3 faixas usam `PanelSurface`.

## Estado final · Painéis (B)

- Trilho de 48px removido. Três cartões (`PanelSurface`) com vão de 8px: sessões, conversa e Explorer. Recolhidos viram `CollapsedRail` de 44px.
- Azul de destaque: `palette.moon[400]` (`#7aa7ff`) no Commit, no sublinhado das abas e no botão de enviar.
- Conversa: título, chip de branch em mono e Commit. A faixa de abas do workspace fica abaixo. O status do agente saiu do cabeçalho. Largura do conteúdo: 620px.
- Explorer: abas de texto Diff, Arquivos, Preview (só desktop) e Orquestrador, mais um cartão fixo de Terminal com 200px.
- Sessões: sem o rótulo "SESSÕES". As preferências de exibição ficam na linha da marca. O rodapé é uma linha: host, cotas e configurações.
- Resumo do turno: cartão "leu/editou N arquivos" com "Ver diff", sob turnos com ferramentas.
- Compositor: controles do agente dentro do cartão. Projeto e branch ficam abaixo dele.
- Diferenças aceitas: botão de voz no lugar do enviar com o campo vazio; ícone de projeto e chevron nos grupos de sessões; setas nos controles do compositor.
