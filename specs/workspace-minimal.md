# Workspace minimalista

Proposta inicial rejeitada na revisão visual. [Mockup original](mockups/workspace-minimal.html).

## Revisão com referência no Herdr

[Mockup do console de agentes](mockups/workspace-herdr.html). Agrupar workspaces e agentes na sidebar. Mostrar quem está ativo, quem precisa de resposta e quem concluiu. A seleção de um agente abre sua conversa e mostra a branch no cabeçalho. Manter o compositor compacto e arquivos, terminal e navegador em um painel à direita.

Referência de layout e fluxo: [galeria oficial do Herdr](https://herdr.dev/gallery/). O mockup preserva a marca, os temas e os fluxos da Luna. Aprovação visual pendente.

A segunda revisão substitui a proposta anterior como candidata. [Mockup do workspace de terminal](mockups/workspace-herdr-terminal.html). Adota superfícies retas, tipografia monoespaçada, sidebar com estados em duas linhas e barra inferior de conexão. O estado inicial mostra conversa e terminal lado a lado. Arquivos e navegador ocupam o painel direito quando selecionados. A abertura inicial com terminal é uma escolha do protótipo para avaliar a composição.

- O cabeçalho reúne projeto, sessão e acesso direto a Arquivos, Terminal e Navegador. A navegação à esquerda mostra as sessões e a ação Nova conversa.
- A conversa ocupa o centro em uma coluna de leitura. O compositor destaca envio e agente, com opções secundárias sob demanda. A lista de etapas usa texto e símbolos para indicar estado.
- O painel direito abre sob demanda e mantém a conversa visível. A posição e o reaproveitamento de abas seguem a [spec de tela dividida](workspace-browser-split.md). O mockup simula o painel e o divisor.
- Em janela estreita, a lista de sessões pode ser aberta por um botão. O painel direito permanece redimensionável. Títulos truncados devem continuar acessíveis.
- Em execução, identificar a etapa atual. Durante reconexão, manter o rascunho editável e indicar por que o envio está indisponível. Uma conversa vazia destaca o compositor.
- Usar os temas AMOLED e claro existentes, com foco visível e navegação por teclado.

Pendente de aprovação visual. Implementação e validação no aplicativo ficam para uma etapa posterior.
