# Redesign Luna (visual e layout)

Substitui as decisões visuais de [ui.md](ui.md) ("reutilizar componentes e tokens atuais"). Comportamento, protocolo e dados não mudam. Mockup interativo aprovado: [mockups/luna-desktop-cc/index.html](mockups/luna-desktop-cc/index.html) (abrir no navegador; tema e estados por botões). Brief: [DESIGN.md](../DESIGN.md).

## Princípios

- Inspirado no app desktop do Claude Code: sidebar de sessões, chat de uma coluna, painéis laterais sob demanda.
- Minimalista: uma coisa principal por tela, sem caixas e ícones decorativos.
- Desktop apenas (Electron e Expo Web como renderer).
- Cor só em status. Botão primário invertido (claro no escuro, escuro no claro).

## Tokens

Fonte: projeto Stitch `16497631007986006664`, telas "Workspace (Modo Claro)" e "Workspace (Modo Escuro AMOLED)". Substitui a paleta creme anterior.

| Token                                    | Escuro (AMOLED)                   | Claro (slate)                    |
| ---------------------------------------- | --------------------------------- | -------------------------------- |
| Fundo                                    | `#000000`                         | `#f8fafc`                        |
| Sidebar                                  | `#050505`                         | `#f1f5f9`                        |
| Cartão / compositor                      | `#0a0a0a`                         | `#ffffff`                        |
| Elevado / selecionado                    | `#111111`                         | `#ffffff`                        |
| Hover                                    | `#141414`                         | `#e2e8f0` a 50%                  |
| Linha / linha de cartão / linha de botão | `#1a1a1a` / `#222222` / `#2a2a2a` | `#e2e8f0`                        |
| Texto / mudo                             | `#ffffff` / `#888888`             | `#0f172a` / `#64748b`            |
| Botão primário                           | fundo `#ffffff`, texto `#000000`  | fundo `#000000`, texto `#ffffff` |
| Sucesso / erro                           | `#22c55e` / `#ef4444`             | `#16a34a` / `#dc2626`            |

- Tipografia: UI na fonte do sistema (Segoe UI no Windows). Títulos (marca, nome do projeto) em serifa do sistema (Iowan Old Style, Palatino, Georgia), 18px, peso 600. Texto do assistente 14px, entrelinha 22px. Mono do sistema em caminhos, comandos, código e tempo. Nenhuma fonte empacotada: o Stitch usa Inter, Newsreader e JetBrains Mono, e o app mantém as equivalentes do sistema.
- Raios: 8px controles, 12px cartões/blocos de ferramenta, cartões grandes, compositor e balão do usuário.
- Rodando é preto/branco com pulso, não verde: cor só em concluído (verde) e erro (vermelho).
- Estados: cor mais forma (ponto cheio, anel vazado, pulso lento). O pulso respeita movimento reduzido.
- Conferir contraste contra `theme-contrast.test.ts` ao implementar.

## Layout

| Área           | Largura                   | Conteúdo                                                                                                                                                                           |
| -------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sidebar        | 264px                     | Marca, recolher; "Nova sessão", "Agendamentos"; filtro; sessões agrupadas por projeto (pasta recolhível, ponto de status, título truncado, tempo); rodapé com host e configurações |
| Chat           | flexível, coluna de 720px | Cabeçalho (título, projeto, contador `+N −M`, atalhos); conversa; compositor                                                                                                       |
| Painel direito | 46% (380–620px)           | Diff, terminal, arquivos e preview, sob demanda; fecha com ✕                                                                                                                       |

- Sidebar (Stitch): rótulo do projeto em caixa alta pequena e muda; sessão ativa como card branco (`surfaceCard`) com linha de 1px. Painel direito com 360px por padrão.
- Linha de ferramenta (Stitch): check verde à esquerda quando concluída, nome e caminho em mono, chevron sempre visível à direita (gira ao abrir). Card de permissão: escudo, "Permissão necessária • ferramenta", "Aguardando aprovação" à direita, comando em mono e botões "Negar" / "Permitir" alinhados à direita, sem ícones.
- Compositor (Stitch): chips de modelo, esforço e permissões com borda de 1px, raio 8 e texto de 12px; envio preto com raio 8.
- Terminal, diff, arquivos e demais painéis de apoio ficam na **sidebar direita** (decisão do mantenedor). O contador `+N −M` do cabeçalho abre o diff nela.
- Conversa: mensagem do usuário em balão arredondado à direita; resposta do agente em serifa sem caixa; ferramentas em blocos de cartão conforme [Timeline de ferramentas](#timeline-de-ferramentas); edição como cartão com o diff; permissão como cartão com "Permitir" (Enter), "Permitir sempre neste workspace" e "Negar" (Esc).
- Compositor: campo de 20px de raio com `+`, chip de permissões, modelo, esforço e envio; abaixo, chips de ambiente (`Local`), pasta e branch.
- Host: com só a máquina local não há seletor de host.

## Timeline de ferramentas

Mockup aprovado: [mockups/chat-timeline-redesign.html](../mockups/chat-timeline-redesign.html). Vale para escuro (AMOLED) e claro; cor só em status.

- **Card único por bloco.** Ferramentas consecutivas formam um só cartão (`surfaceCard`: `#0a0a0a` no escuro, branco no claro), borda hairline, raio 12px e padding interno de 12px. As linhas internas são separadas apenas por divisores hairline — sem borda, raio ou fundo de cartão por linha.
- **Cabeçalho do bloco.** Clicável (recolher/expandir; o chevron gira), com o texto-resumo atual gerado pelo modelo e o ícone do **pior status do bloco**: erro > rodando > concluído. Erro é destrutivo, concluído é check verde, rodando é neutro pulsante. Bloco concluído começa recolhido; bloco rodando começa expandido.
- **Ritmo vertical (tokens de spacing existentes).** 16px entre parágrafo de texto e bloco; 12px entre blocos/itens de trabalho. Exceções preservadas: itens aninhados (`nested`) e host aberto (`openedHost`) com gap 0, e o padding do trilho de indentação (`IndentRail`).
- **Linha de ferramenta.** Ícone de status da linha, nome em mono, resumo secundário muted e chevron à direita. Clicar numa linha expande o detalhe inline abaixo dela (comportamento atual preservado). Com o grupo expandido, os filhos são linhas sem cartão próprio, como acima.
- **Thinking.** Linha interna discreta dentro do bloco (muted), sem cartão próprio e sem destaque.
- **Virtualização.** As estimativas de altura devem corresponder às linhas sem cartão dentro do grupo expandido; ajustar as constantes apenas quando o valor atual deixar de corresponder.
- Detalhes expandidos de ToolCall e Todo standalone também usam `surfaceCard`, efeito aceito.
- O gap de 12px entre blocos de trabalho inclui `todo_list`, `turn_summary` e `thought`.
- Limitação conhecida: `TurnSummaryLine` não propaga status ao grupo.
- Desvio aceito do mockup: cabeçalho rodando usa Wrench e shimmer, sem slot de spinner no badge.

## Telas e estados

Escuro e claro em todas. Textos do mockup valem como contrato de copy.

| Tela           | Estados                                                                                                                                                             |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sessão         | principal; vazio ("O que vamos construir hoje?"); carregando (skeleton sem mudar altura); offline (faixa com "Tentar agora"); menus de permissões, modelo e esforço |
| Painel direito | diff aberto; terminal; arquivos; vazio                                                                                                                              |
| Demais telas   | seguem o mesmo layout; desenhar quando forem implementadas: configurações, novo workspace, hosts, command center, onboarding                                        |

## Fora de escopo

- Código mobile (arquivamento em PR separado).
- Fluxo de plano revisável da orquestração (adiado, ver [ui.md](ui.md)).
- Protocolo, daemon e persistência.
