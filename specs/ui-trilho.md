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
