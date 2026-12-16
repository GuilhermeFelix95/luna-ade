# Plano de correções e melhorias da Luna

Escopo aprovado: Luna Desktop no Windows e os serviços que o atendem. A primeira rodada cobre abertura, workspace, chat, terminal, reconexão e configurações. Usar leitura de código e testes automatizados. Validação visual em uma instância e medições de uso na build empacotada ficam para uma rodada autorizada. Manter as três branches existentes e validar cada uma separadamente.

## P1 — Recuperação da janela após falhas consecutivas

- **Confirmado no código:** após três recargas em 60 segundos, o próximo encerramento do renderer só é registrado no log. O processo principal não oferece recuperação para a janela afetada. Os seis testes existentes do controlador passaram.
- **Regressão a criar:** simular quatro encerramentos com relógio controlado e verificar que o último aciona uma recuperação explícita no processo principal, sem iniciar outra recarga automática. Cobrir também fechamento da janela durante a recuperação. A janela vazia na build empacotada continua como hipótese a validar.
- **Interface proposta:** apresentar uma ação acessível para reabrir a janela após esgotar o limite e preservar o último workspace persistido. Preparar mockup para aprovação antes de implementar.

## Avaliação dos fluxos

| Fluxo         | Cenário para reproduzir ou medir                                                                                                         | Melhoria de interface a avaliar                                                                                             |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Abertura      | Primeiro uso com daemon lento, falha e nova tentativa. Sessão existente com workspace salvo ou ausente.                                  | Direção A já aprovada. Verificar estado de espera, erro recuperável e foco por teclado.                                     |
| Workspace     | Criar localmente com pasta ausente, caminho inválido ou falha de criação. Testar rascunho após falha e fechamento durante a criação.     | Evidenciar pasta, agente e ação principal. Usar a spec existente de Novo workspace e testar nomes longos e janela estreita. |
| Chat          | Enviar durante queda, reconectar no meio do stream e reabrir histórico. Verificar duplicatas, lacunas e perda de progresso no cartão.    | Distinguir enviando, reconectando e falha. Testar a posição da rolagem ao recuperar histórico.                              |
| Terminal      | Interromper e retomar o fluxo de saída simulado, redimensionar durante carga e trocar de aba. Verificar saída, tamanho e foco ao voltar. | Mostrar conexão perdida perto do terminal e manter visível como recuperar a sessão.                                         |
| Reconexão     | Simular daemon reiniciando e dois hosts com estados diferentes. Verificar isolamento entre hosts e retomada de chat e terminal.          | Padronizar estado e ação de recuperação no cabeçalho e na área afetada, com anúncio acessível.                              |
| Configurações | Busca sem resultados, alterações simultâneas, falha de gravação e reabertura. Cobrir seleção de preset e configuração de provedor.       | Avaliar busca e grupos da spec existente. Mostrar erro e confirmação de gravação perto da opção afetada.                    |

## Otimizações a medir antes de alterar

| Candidato                    | Evidência atual                                                                                                                                                                                             | Próxima medição automatizada                                                                                                                   |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Explorer em repouso          | A cada 4 s, o refresh lista a raiz e cada pasta expandida. Ver `file-explorer-pane.tsx` e `file-explorer/tree.ts`.                                                                                          | Contar RPCs em 120 s com 0, 20 e 100 pastas abertas. Comparar tempo de propagação de criação e renomeação externas antes de alterar o polling. |
| Timeline com histórico longo | Um benchmark de 200 deltas sobre 2.000 itens mediu médias de 4,61 ms para janela recente e 2,06 ms para histórico revelado. O mesmo volume de histórico nos dois casos impede concluir como o custo cresce. | Fixar o modo de exibição, variar o histórico entre 200 e 2.000 itens e registrar mediana e p99 do processamento.                               |
| Reconciliação Git            | O daemon faz varredura completa a cada 5 min, com até 4 leituras Git simultâneas. Ver `workspace-reconciliation-service.ts`.                                                                                | Contar subprocessos e medir duração, p99 do atraso do event loop e latência da saída do terminal com 5, 30 e 90 worktrees.                     |

Priorizar recuperação e integridade de dados, depois regressões de fluxo, gargalos reproduzidos e melhorias de interface. Para cada mudança visual, registrar o problema, estados vazio/carregando/erro, navegação por teclado e mockup antes de implementar. Usar componentes e tokens existentes em [Design](../docs/design.md) e aproveitar o [plano anterior de UI](luna-next-improvements.md).

## P1 — Inicialização e primeiro uso (`perf/windows-startup`)

- **Corrigido na branch:** a rota abre o primeiro uso com daemon e registro de hosts ainda iniciando. O teste reproduziu o bloqueio original. A implementação segue a direção A, abertura direta, e o [mockup aprovado](mockups/startup-option-a.html).
- **Aceite:** a saudação fica utilizável durante a inicialização; detectar agentes aguarda a conexão; falha oferece recuperação; finalizar o fluxo só navega quando a conexão está disponível. Sessões que já concluíram o primeiro uso continuam restaurando o último workspace.
- **Desempenho:** comparar builds equivalentes no Windows, com perfil novo e sessão existente, medindo até a primeira ação habilitada. Registrar mediana, faixa e falhas de detecção. O export com divisão de rotas reduziu em 12,2% os bytes JS iniciais sem compressão. Validar os chunks no protocolo `luna://` antes de atribuir qualquer ganho à versão desktop. Confirmar também que ícones aparecem após restauração tardia.

## P1 — Composições do orquestrador (`fix/orchestrator-profile-refresh`)

- **Correção na branch:** a composição nova deve aparecer, ficar selecionada e manter a seleção após reinício. Há teste de componente para salvar, reabrir e evitar interação enquanto a lista carrega.
- **Aceite na build desktop:** criar, selecionar, fechar e reiniciar. Conferir se lista e seleção persistem. Repetir com carregamento lento e falha de gravação. A falha deve ser comunicada sem indicar que o preset foi salvo.

## P2 — Cartão de etapas da timeline (`feat/chat-task-steps`)

- **Limitação confirmada no código:** um novo trecho inferível pode substituir a lista do mesmo turno e descartar o progresso anterior. Adicionar um teste com plano em um trecho, conclusão explícita em outro e uma nova tarefa no terceiro. Preservar as etapas identificadas e seus estados quando a nova tarefa complementar a lista.
- **Aceite:** plano estruturado substitui a inferência no mesmo turno, evidência explícita conclui a etapa correspondente e o cartão segue expandido ao terminar. Exercitar streaming, reconexão e histórico em agentes com plano estruturado e com texto livre.

## Evidência e ordem de entrega

Na auditoria geral, passaram 1.031 testes em 98 arquivos de UI e runtime, mais 19 testes focados em reconexão e terminal e 6 testes do controlador de recuperação do Electron. A revisão inicial também registrou 84 testes de projetos, cache, navegação e runtime. As execuções cobrem a árvore de trabalho atual. A validação da build empacotada e dos fluxos ponta a ponta continua pendente.

Começar pelo teste de regressão do quarto encerramento do renderer e pela linha de base do Explorer. Validar o orquestrador na build quando autorizado, depois cobrir a regressão de progresso da timeline. Para cada PR, registrar reprodução, testes, validação no Windows e impacto medido quando aplicável. Consultar [QA](../docs/qa.md), [performance do Electron](https://www.electronjs.org/docs/latest/tutorial/performance) e [rotas assíncronas do Expo](https://docs.expo.dev/router/web/async-routes/).
