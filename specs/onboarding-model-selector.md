# Onboarding conversacional e seletor de modelos

Status: mockups aprovados. Seletor de modelos revisado em 2026-12-08 (opção A, [mockup](mockups/model-selector-options.html)). Mockups: [onboarding](mockups/onboarding.html), [modelos](mockups/models.html).
Escopo: desktop (Windows, macOS, Linux). Mobile fora de escopo, o app mobile não está pronto.

## Onboarding conversacional

Substitui `apps/ui/src/components/welcome-screen.tsx`. Chat único com a Luna, sem wizard de passos.

- Falas e ações roteirizadas. Sem LLM, sem credencial, funciona offline.
- A detecção de agentes instalados e de projetos recentes é real (dados do daemon).
- Não há pareamento de celular em nenhum passo.

Fluxo:

1. Luna se apresenta e pede permissão para olhar o computador. Chips: "Pode olhar" / "Prefiro escolher".
2. Lista de agentes detectados: instalado ou não, versão, logado ou não.
3. Projetos recentes como chips, mais "Outra pasta…".
4. Fechamento: abre o projeto escolhido. Chip "Começar".

Estados: escaneando ("Luna está digitando…"), nenhum agente encontrado (orienta instalar, com opção de pular), nenhum projeto recente (vai direto a "Outra pasta…"), erro de detecção (mostra a falha e oferece escolher manualmente).
Regras: pular a qualquer momento; textos em i18n (pt-BR primeiro); a escolha "Prefiro escolher" leva à seleção manual de agentes e projetos.

## Seletor de modelos

O gatilho é `apps/ui/src/components/combined-model-selector.tsx`; o conteúdo do popover é `model-browser-panes.tsx`. Comportamento no mobile/sheet compacto não muda.

- **Layout de dois painéis (`560px`):** barra de busca global no topo (`"Buscar modelos..."`), trilho lateral esquerdo (`168px`) apenas com as CLIs/provedores (sem seção de Perfis), e painel direito exibindo os modelos da CLI selecionada.
- **Trilho de CLIs:** cada item exibe ícone e nome; provedores em carregamento mostram spinner e provedores com erro mostram ícone de alerta (`AlertTriangle`) discreto no trilho sem poluir a lista principal.
- **Painel direito:** cabeçalho com nome do provedor e atalho de configurações, modelos em linhas com ícone, nome, descrição curta e check no selecionado (sem bolinhas de medidores), além do fold `"Modelos anteriores (N)"`.
- **Navegação por teclado:** `↑`/`↓` navegam nas linhas ou no trilho; `←`/`→` alternam entre trilho e lista; `Enter` seleciona; `Esc` limpa a busca antes de fechar.

## Pendências

1. Mobile sem host: o chat não oferece adicionar host. Os flows Maestro `land-in-chat.yaml` e `connect-direct-if-welcome.yaml` vão falhar até o mobile entrar em escopo.
2. "Da sua configuração" no seletor depende de campo de origem em `AgentModelDefinition` no protocolo. Já registrado; manter como pendência até o campo existir.
3. Falta spec Playwright do chat de onboarding.
4. Contraste do branco sobre rosa `#e0607e` é 3.4:1, abaixo de 4.5:1 do WCAG AA para texto normal. Revisar cor ou texto.
