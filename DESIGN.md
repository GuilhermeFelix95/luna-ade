# DESIGN.md

Resumo de design da Luna. Componentes, estados e textos ficam em [specs/ui.md](specs/ui.md).

## Product

ADE leve para Linux (nome provisório "Luna"): sessões paralelas de agentes de código, revisão de diffs, terminal e git. A tela principal serve para pedir uma tarefa e acompanhar o agente.

## Audience and voice

Quem programa com Claude, Codex ou OpenCode. Textos em português do Brasil, curtos, sem explicação que a tela já mostra.

## Mood

"Noite em camadas": calmo, moderno, sem ruído. Nunca feio, datado ou cheio de avisos.

## Brand

- Design system source: `frontend/src/app.css` (tokens) e `frontend/src/lib/components/`.
- A lua em fases é o status da sessão (na barra recolhida e onde houver estado sem texto).
- Fontes do sistema, ícones SVG de traço, temas claro e escuro.

## References

| Referência | Copiar (assumido) | Evitar (assumido) |
|---|---|---|
| Codex e Claude (desktop) | caixa de mensagem como centro da tela, poucos controles dentro dela, muito espaço | marca, cores e ilustrações deles |

## Constraints

- Wails com WebKitGTK; janela de desktop, sem versão de celular.
- Instalador até 30 MB, memória parada até 250 MB, abertura abaixo de 1 s: nenhuma fonte ou biblioteca de interface nova.
- Visuals aceita HTML restrito em prévia isolada conforme specs/ui.md. Markdown comum mantém o renderizador atual.
- Foco visível pelo teclado e movimento reduzido respeitado.

## Decisions log

- 2026-12-24: visual "noite em camadas" aprovado e implementado.
- 2026-12-24: um só Claude na lista de provedores, pela assinatura.
- 2026-12-24: modelo e effort na barra da caixa, na nova sessão e na conversa; provedor fixo depois de aberta a sessão; escolha lembrada por provedor.
- 2026-12-24: sem textos abaixo da caixa; "Isolar numa cópia" fica apagada quando não dá para usar, com a explicação ao passar o mouse.
- 2026-12-24: sem ferramenta de design; mockups em HTML em `specs/mockup/`, sem importação de componentes.
- 2026-12-24: peça nova, lista suspensa em pílula (com busca acima de 8 itens), para provedor, modelo e effort.
- 2026-12-24: Claude sem login mostra a instrução do terminal, sem botão (a Luna não oferece login do claude.ai).
- 2026-12-24: marca passa a ser uma pantera (desenho enviado pelo usuário); a lua segue só como estado das sessões.
- 2026-12-24: barras laterais recolhidas por padrão; terminal e alterações dividem a barra direita.
- 2026-12-24: parar é o próprio botão de enviar; renomear, arquivar e excluir ficam na lista à esquerda, e o topo da sessão fica só com o título.
- 2026-12-24: na barra esquerda o ícone do projeto (ou a inicial) substitui a lua; "Permitir tudo" sai da lista e fica no topo da sessão.
- 2026-12-24: plugins mudam a Luna com tema, comandos no `@` e botões no topo da sessão; aviso curto de plugin aparece no alto da janela; painel de plugin é uma aba da barra direita, marcada pela inicial.
- 2026-12-24: aba "Arquivos" na barra direita; só a aba ativa mostra o nome. O editor (etapa 2) usará CodeMirror 6, exceção aprovada à regra de biblioteca nova.
- 2026-12-24: CLI, permissão e aba do painel são lembradas entre aberturas.
- 2026-12-25: na barra esquerda, a lua de status aparece ao lado do texto e os estados ativos animam; o topo do painel mantém a lua original.
- 2026-12-26: redesenho na direção "Palco" (mockup em `specs/mockup/redesenho/`, aprovado e implementado): barra lateral mantida, cards de Alterações e Plano minimizáveis e lembrados, terminal e arquivos à direita, conversa e caixa na mesma coluna centralizada. Na grade, a caixa estreita mostra só anexo, "provedor · effort", Planejar e enviar. O plano do agente vira lista de passos ao vivo no card "Plano".
- 2026-12-26: modal "O que mudou" exibido automaticamente na primeira abertura após atualização (quando há notas disponíveis) e acessível em Configurações › Atualizações; modo de cor (Automático/Claro/Escuro) em Aparência sempre ativo como base mesmo com plugin de tema; idioma (Sistema/Português/English) em Geral com recarregamento imediato.
- 2026-12-26: raciocínio e ações viram um card de atividade animado, de altura fixa (1 ação) e rolagem própria, com nomes amigáveis (specs/ui.md), no lugar da lista de comandos crus.

## Open questions

- O que exatamente copiar e evitar do Codex e do Claude desktop (a tabela acima é suposição).
- 2026-12-26: o card "Alterações" só abre ao clicar na pílula (aparecer sozinho atrapalhava); o "Plano" continua aparecendo quando há passos, inclusive de agentes sem ferramenta de tarefas, via MCP da Luna.
- Worktree por conversa mantém o histórico arquivado e permite escolher o retorno à main para preservar o contexto do usuário.
