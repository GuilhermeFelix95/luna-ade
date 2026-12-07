# Tema GTA VI da Luna

Status: aprovada e implementada em 2026-12-07. O tema é opcional e separado das paletas existentes.

## Escopo aprovado em 2026-12-07

Tema adicional chamado GTA VI, com modos claro e escuro. Preservar layout e componentes existentes da Luna. Referência 1: cenário panorâmico de pôr do sol. Referência 2: roxo/rosa, brilho pontual e compositor com destaque. Manter a marca Luna e sua lua; não usar a identidade Claude Code da referência. Cores são estimativas das imagens, ajustadas para leitura.

## Mockup e tokens propostos

[Protótipo navegável](../mockups/luna-gta-vi/index.html). Fonte única dos valores propostos: [tokens.css](../mockups/luna-gta-vi/tokens.css). Tokens por função: superfície, sidebar, painel, texto, borda, foco, primário e estados semânticos. Tipografia, medidas e raios seguem a estrutura atual; UI do sistema, leitura em serifa e código em mono.

| Papel            | Escuro    | Claro     |
| ---------------- | --------- | --------- |
| Fundo            | `#130f20` | `#fff7f3` |
| Painel           | `#1c1528` | `#fffaf8` |
| Texto            | `#f9eff9` | `#30203b` |
| Texto secundário | `#c1afcb` | `#725970` |
| Ação             | `#f65bb9` | `#a32371` |
| Foco             | `#ff9ed8` | `#9a266e` |

Usar o cenário em áreas livres, com camadas de contraste. Chat, código, terminal e controles permanecem sobre superfícies legíveis. Não animar o wallpaper. Hover mais discreto que seleção; foco visível por teclado; carregamento e seleção preservam dimensões. Reduzir movimento desativa animações.

## Telas, estados e textos

- Inicial, ambos os modos: “Nova sessão”, marca Luna, “GTA VI EDITION”, “O que vamos construir hoje?”, ações “Abrir uma pasta” e “Continuar projeto”, compositor “Descreva o que você quer construir…”.
- Sessão ativa, ambos os modos: conversa de exemplo, leitura de ferramentas, diff, painel direito de arquivos/terminal e permissão pendente. Ações “Permitir” e “Negar”. Não executar tarefas reais no protótipo.
- Folha de estados, ambos os modos: normal, hover, pressionado, foco, desabilitado, carregando e selecionado; erro de conexão com “Tentar novamente”; espera e sucesso; carregamento de conteúdo e nomes longos com truncamento/tooltip.
- Listas com um, poucos ou muitos itens, busca sem resultados, mudança por outro cliente, expiração e demais estados existentes: preservar componentes e comportamentos atuais; o tema altera apenas aparência. Sem novo fluxo de busca, colaboração, expiração ou undo nesta proposta.
- Mobile não se aplica: produto desktop. Verificar janela ampla e compacta. Preferência de aparência é local; papéis e usuários novos não criam variantes visuais próprias.

## Componentes e impacto, antes de implementar

| Peça               | Regra                                   | Estados na proposta                                   | Produção que poderá ser afetada                      |
| ------------------ | --------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------- |
| Tema e superfícies | Adicional; não substituir paleta padrão | Claro/escuro e contraste                              | `apps/ui/src/styles/theme.ts`, registro de aparência |
| Botões             | Uma ação principal por contexto         | Normal/hover/pressionado/foco/desabilitado/carregando | `components/ui/button.tsx`, por tokens               |
| Compositor         | Destaque rosa pontual, conteúdo legível | Vazio/foco/ação indisponível                          | Compositor atual, por tokens                         |
| Sidebar e sessões  | Mesmo layout, seleção distinta de hover | Normal/selecionado/nomes longos                       | Sidebar atual, por tokens                            |
| Status e permissão | Texto/ícone além de cor                 | Espera/sucesso/erro                                   | Componentes atuais de alertas/permissão              |
| Wallpaper          | Decorativo, sem semântica nem animação  | Inicial/sessão, claro/escuro                          | Camada de fundo a definir após aprovação             |

## Revisão do protótipo

Ao ativar o tema, a paleta deve alcançar Novo workspace, conversas, Configurações, navegação, modais, arquivos, diff e terminal pelos tokens compartilhados. As paletas padrão continuam separadas. O protótipo não altera nenhuma dessas superfícies de produção.

- Seis telas renderizadas: inicial, sessão e estados em ambos os modos; janela ampla 1480 px e compacta 1024 px verificadas.
- Contrastes dos pares funcionais medidos: mínimo 4,88:1; não representa auditoria de todas as combinações da futura implementação.
- Ajustes da autocrítica: placeholder claro escurecido, modelo preservado no compositor compacto, cartão de permissão enquadrado e foco por teclado destacado. Carregamento preserva dimensões e respeita movimento reduzido.
- Capturas e resultados em `mockups/luna-gta-vi/`; verificações de interação operam somente na demonstração.

## Implementação

O seletor de Aparência registra `GTA VI — escuro` e `GTA VI — claro`. Cada escolha é salva na preferência local existente (`theme`) e restaurada na inicialização. O atalho de alternância troca entre as duas variantes GTA VI; as opções padrão continuam no ciclo Escuro AMOLED, Claro e Sistema. Não há mudança de protocolo.

As paletas são temas Unistyles completos, então navegação, Novo workspace, chat, compositor, modais, arquivos, diff e terminal recebem os tokens sem trocar seus componentes. O cenário local `apps/ui/assets/themes/gta-vi-sunset.png` aparece como camada decorativa no Novo workspace, na sessão e no rodapé da sidebar; superfícies de leitura e controles preservam os fundos dos tokens. O arquivo só é solicitado nessas áreas quando uma das variantes GTA VI está selecionada.

A arte local transparente `apps/ui/assets/themes/gta-vi-characters.png`, com Lucia e Jason, acompanha o cenário à direita da área livre no Novo workspace. Ela é decorativa, não recebe eventos de ponteiro nem acessibilidade, e some em layouts compactos; sua altura e posição deixam livre a faixa dos seletores e do compositor. Na sessão ativa, mantém-se apenas o cenário para não colocar personagens atrás da transcrição. O rodapé da sidebar usa apenas o cenário em baixa opacidade, sem alterar sua estrutura de gestos. Nenhuma imagem é animada ou carregada de rede.

As cores semânticas de sucesso/erro/aviso continuam diferenciadas e o foco usa o token `ring`. O painel claro mantém o placeholder `#80677d`. Os testes de contraste do catálogo verificam as variantes junto aos temas existentes.

## QA final da implementação

- Novo workspace verificado em modo claro e escuro nas janelas 1480×960 e 1024×800: personagens sem overflow e compositor livre. A transparência dos cantos do PNG foi confirmada.
- Sessão ativa verificada nos dois modos com daemon isolado: o cenário aparece e os personagens não ficam atrás da transcrição.
- Tema padrão `pureBlack` verificado sem imagens GTA VI.
- Export de produção Electron/Web concluído em `.dev/gta-vi-qa/export`; o diretório exportado contém os assets do cenário e dos personagens.
- Os 207 testes específicos reportados anteriormente passaram. O registro disponível não identifica os arquivos/suítes executados; esse total não inclui os checks de typecheck, lint e formatação reportados separadamente.
