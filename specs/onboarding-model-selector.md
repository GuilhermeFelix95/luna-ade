# Onboarding conversacional e seletor de modelos

Status: mockups aprovados. Mockups: [onboarding](mockups/onboarding.html), [modelos](mockups/models.html).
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

O gatilho é `apps/ui/src/components/combined-model-selector.tsx`; o conteúdo do popover é `model-browser-panes.tsx`. Comportamento, atalhos de teclado e testIDs não mudam.

- Provedores viram chips no topo, no lugar da coluna lateral. Provedores com erro aparecem em cor muted.
- Modelos em cards numa grade de 2 colunas. Seção "Recomendados" acima do fold, quando há modelos anteriores para recolher. "Modelos anteriores (N)" é o fold recolhido.
- "Da sua configuração" não é exibida. O protocolo não marca quais modelos vêm do settings.json, e a seção só entra com esse dado. Pendência: campo de origem em `AgentModelDefinition` (mudança de protocolo, fora deste escopo).
- Card selecionado: borda `accent` e fundo `surface2`, com check. O mockup usa rosa, mas o tema do app é slate com preto primário (`specs/ui-redesign.md`). Rosa exige token novo no tema: pendência de decisão.
- Medidores de velocidade e raciocínio (1 a 4 pontos): tabela curada em `apps/ui/src/provider-selection/model-meters.ts`, chaveada pelo id do modelo. Os valores iniciais vêm do mockup e não são medidos. Modelo fora da tabela não mostra medidor.

## Pendências

1. Mobile sem host: o chat não oferece adicionar host. Os flows Maestro `land-in-chat.yaml` e `connect-direct-if-welcome.yaml` vão falhar até o mobile entrar em escopo.
2. "Da sua configuração" no seletor depende de campo de origem em `AgentModelDefinition` no protocolo. Já registrado; manter como pendência até o campo existir.
3. Falta spec Playwright do chat de onboarding.
4. Contraste do branco sobre rosa `#e0607e` é 3.4:1, abaixo de 4.5:1 do WCAG AA para texto normal. Revisar cor ou texto.
