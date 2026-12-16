# DESIGN.md · Luna Desktop

> If this file and the code disagree, the code wins until the person decides. Note the conflict under Open questions.

## Product

Desktop app for developers who run and manage coding agents. The main screen helps them follow an agent's work, give it direction, and review the result. No native mobile app or standalone web client in this clone. Expo Web remains the Electron renderer.

## Audience and voice

Technically curious developers using coding agents. Portuguese (Brazil) is the default interface language; keep the existing translations available. Use short, direct, technically clear labels.

## Mood

Words: minimalist, technical, discreet.

## Brand

- Logo: the white crescent from `C:\Users\guilh\Documents\luna code\crates\luna-ui\assets\luna-48.png` (confirmed). The selected source is 48 × 48; a scalable master for larger placements is not present in this clone.
- Dark theme: true AMOLED black as the base surface (confirmed).
- Light theme and system-following theme remain available (confirmed).
- Design system source: `docs/design.md` and `apps/ui/src/styles/theme.ts`.
- Exact accent palette and typography changes are undecided; start from the current token system until those are designed.

## References

- [Zed](https://zed.dev/docs/): take the restrained, developer-focused hierarchy; avoid copying its editor layout or visual identity.
- [Raycast](https://manual.raycast.com/new-in-v2): take fast command/search access and compact controls; avoid glass effects and copying its visual identity.

## Constraints

- Desktop only. Remove native mobile and standalone web clients, plus mobile-specific relay, pairing, and push infrastructure. Keep Expo Web as the Electron renderer.
- Support dark AMOLED, light, and system themes.
- Provider settings use a grid of cards with visible status and actions.
- Remove the Projects step only from onboarding; keep directory and workspace flows elsewhere.
- Keep orchestration capability and provider-native subagents. Redesign Luna's orchestration flow and visual presentation; remove its setup block from onboarding and keep those options in Settings.
- Preserve the current design system and extend its tokens rather than moving or replacing it.

## Decisions log

- 2026-12-14 — Explorar workspace minimalista com chat em foco, sessões à esquerda e ferramentas à direita sob demanda. Recorte aprovado. Mockup pendente de aprovação em `specs/mockups/workspace-minimal.html`.

- 2026-12-13 — Abrir o navegador interno à direita do conteúdo atual, reutilizar as abas do painel e preservar o foco do chat quando um agente abrir uma página. Manter o divisor ajustável em janela estreita. Mockup em `specs/mockups/workspace-browser-split.html`.

- 2026-12-07 — Criar mockup de tema opcional GTA VI, com claro/escuro e telas inicial, sessão e estados — escopo confirmado pelo mantenedor. Naquele momento, a implementação aguardava aprovação visual.
- 2026-12-07 — Aprovar, implementar e validar em QA final o tema opcional GTA VI, com variantes clara e escura, preferência local persistida, cenário nas telas Novo workspace/sessão/sidebar e personagens no Novo workspace. Evidências: `specs/themes/gta-vi.md`.

- 2026-12-05 — Use the old white crescent logo — confirmed by the maintainer after locating the source in the local Luna Code project.
- 2026-12-05 — Keep desktop only — native mobile and standalone web clients are out of scope; Expo Web stays as the Electron renderer.
- 2026-12-05 — Keep orchestration capability but redesign its experience — differentiation should come from Luna's own workflow and identity.
- 2026-12-05 — Review the orchestration plan before starting — users see the assigned steps and can approve or edit the plan.
- 2026-12-05 — Use AMOLED dark, light, and system themes — confirmed by the maintainer.
- 2026-12-05 — Approve the desktop mockup — workspace, provider cards, and one-step onboarding; use the plan-review flow for orchestration.
- 2026-12-05 — Remove the Luna Relay service — accept loss of Relay-based remote host access; retain local, direct, and SSH connections.
- 2026-12-05 — Defer the new orchestration plan-review flow — preserve the current execution behavior and orchestration capability in this implementation.

- 2026-12-06 — Redesign total substitui "preservar o design system atual" — pedido do mantenedor; a Direção A de Novo workspace deixa de ser restrição.
- 2026-12-06 — Aprovar o redesign inspirado no app desktop do Claude Code (sidebar de sessões por projeto, chat de uma coluna, compositor com permissões, modelo e esforço, cartão de diff). Mockup em `specs/mockups/luna-desktop-cc/`. Terminal, diff e arquivos ficam na sidebar direita.
- 2026-12-06 — Manter AMOLED (#000) com botão invertido; claro em creme quente; cor só em status. Tipografia do sistema, serifa no texto do assistente; sem fonte empacotada.
- 2026-12-06 — Lua em vetor: usar `assets/brand/marks/luna-*.svg`. Sem "Automações" nem "Pull requests" globais na navegação (não existem como telas).
- 2026-12-06 — Código mobile será arquivado por completo em PR separado, fora do redesign.

- 2026-12-08 — Seletor de modelos: aprovar a opção A (lista compacta, uma coluna, provedores em trilho de ícones que vira abas no estreito, sem rosa, seleção neutra, perfis como primeira seção da lista). Substitui os chips rosa e a grade de 2 colunas. Mockup em `specs/mockups/model-selector-options.html`.

- 2026-12-08 — Seletor de modelos, rodada 2: a opção A foi rejeitada ("tudo"). Aprovar a direção P (paleta de comandos): uma lista única agrupada por provedor com logo, Favoritos e Recentes no topo, estrela ao passar o mouse, rodapé com atalhos, sem chips e sem rosa. Inspiração: Zed (favoritos) e shadcn AI Elements (paleta agrupada). Mockup em `specs/mockups/model-selector-options-2.html`.

- 2026-12-08 — Seletor de modelos, rodada 3 (T3 + Luna): a direção P foi rejeitada. Novo desenho inspirado no T3 Chat: largura fixa enxuta (420px), abertura padrão em Favoritos (modelos fixados com estrela + Perfis), botão "Mostrar todos" no rodapé, busca que pesquisa em todos os modelos + filtro de provedor ao lado, e linha enxuta com micro-ícones discretos de raciocínio/velocidade. Mockup em `specs/mockups/model-selector-t3.html`.

- 2026-12-08 — Seletor de modelos, rodada 4 (Dois painéis): direção T3 em coluna única rejeitada após revisão no app. Aprovado o layout de dois painéis (`560px`): trilho esquerdo (`168px`) com Perfis e CLIs (com spinner/alerta discreto para provedores com erro) e painel direito exibindo os modelos da CLI selecionada.

## Open questions

- Tema adicional GTA VI é uma exceção opcional à paleta discreta; suas duas variantes e superfícies estão documentadas em `specs/themes/gta-vi.md`.

- Which accent colors should distinguish Luna's themes from the current palette?
- What API and persisted plan model will support orchestration-plan generation, editing, approval, execution, pause, and recovery?

## Próximas melhorias aprovadas para planejamento

- 2026-12-06 — Aprovar a direção A “Console compacto” para Novo workspace; usar inspiração técnica e compacta do Herdr, manter ícones profissionais, Configurações no rodapé e composer menor ancorado embaixo.
- 2026-12-06 — Aprovar Configurações agrupadas em Geral, Aparência, Agentes, Ambiente, Ferramentas e Avançado, com busca e preservação das opções de plugins.
- 2026-12-06 — Simplificar o host: ocultar a escolha quando houver só a máquina local; preservar host local e opções de conexão remota.
- 2026-12-06 — Planejar animações suaves nas barras laterais esquerda e direita e respeitar movimento reduzido.
- As mudanças acima estão planejadas, não implementadas; detalhes em `specs/luna-next-improvements.md`.
- 2026-12-06 — Implementar a proposta A para Novo workspace e os grupos de Configurações; manter o host local implícito quando não houver alternativas e animar abas laterais com movimento reduzido respeitado.

- 2026-12-08 — 3 direções visuais para o workspace em `specs/mockups/luna-visual-novo/index.html` (A Foco: abas + paleta, sem sidebar; B Trilho: trilho + lista + painel direito fixo; C Livro-razão: linha do tempo de passos + diff). Aguardando escolha do mantenedor; nenhuma implementada.

- 2026-12-08 — Visual B (Trilho) aprovado pelo mantenedor para todo o app. Implementação em branch local `feat/visual-trilho`, sem push até o mantenedor testar; voltar ao visual atual = trocar para `main`.
