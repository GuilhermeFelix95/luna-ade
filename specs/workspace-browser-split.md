# Navegador interno em tela dividida

Comportamento aprovado para o navegador interno da Luna no workspace desktop. [Mockup interativo](mockups/workspace-browser-split.html) aprovado para implementação.

- A primeira abertura, manual ou por agente, coloca o navegador em um painel à direita do conteúdo atual.
- Novas páginas abrem como abas no painel que já contém o navegador, sem criar um painel por página.
- A preferência que libera navegadores externos é independente. Esta spec descreve somente a posição do navegador interno.

A visualização Preview do Explorer continua sendo um destino dedicado, separado das abas comuns de navegação.

## Estados para o mockup

| Estado                                     | Comportamento esperado                                                                        |
| ------------------------------------------ | --------------------------------------------------------------------------------------------- |
| Workspace sem navegador                    | O conteúdo atual continua visível à esquerda e o navegador abre à direita.                    |
| Navegador já aberto                        | Uma nova página acrescenta uma aba ao painel do navegador.                                    |
| Painel direito ocupado                     | Acrescentar uma aba no painel direito existente e preservar terminal, arquivos e demais abas. |
| Página aberta por agente durante digitação | Selecionar a página no painel direito mantendo o foco e o cursor no campo do chat.            |
| Janela estreita                            | Manter a divisão horizontal redimensionável com acesso às abas e aos controles do navegador.  |
| Carregamento, falha ou fechamento          | Usar os controles existentes do navegador e preservar o conteúdo aberto no workspace.         |

A implementação deve validar abertura manual e por agente, reaproveitamento de painel, preservação das outras abas e falha na criação de uma aba. Aprovar o mockup antes de alterar o app.
