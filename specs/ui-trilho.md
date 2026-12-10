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
