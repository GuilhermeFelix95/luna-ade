# Orquestrador: papéis, skills, comando e indicador

Complementa [orchestrator.md](orchestrator.md). Altera a interface existente em `apps/ui/src/orchestrator`.

## Problemas de hoje

- O painel **Orques** não lê agentes reais. `runtime-store.startSession` grava "Enviando contexto isolado → X" e nada mais atualiza: o painel fica em "enviando" e todos os workers em "aguardando".
- A animação do fio é um loop JS (`Animated.loop`, `useNativeDriver: false`) e só move um ponto de 34 px. Contraria `docs/running-indicators.md`: animação perpétua vai para o motor da plataforma, só com `transform` e `opacity`.
- 25 papéis fixos, vários genéricos ("Performance", "i18n", "DevOps") com descrição de uma linha.

## Decisões

| Tema                | Decisão                                                                                                                                                   |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fonte do estado     | Agentes reais: filhos do orquestrador (`luna.parent-agent-id`) e os eventos de turno que o `WorkerMetricsRecorder` já observa. O painel deixa de simular. |
| Papéis fixos        | 10, cada um com função, entrada, saída e critério de pronto. Os outros ficam por conta do usuário.                                                        |
| Papéis removidos    | Sessões salvas que usam um papel removido o mantêm como papel personalizado, com o prompt antigo. Nada é perdido.                                         |
| Papel personalizado | Criado com `/luna-orquestrador`, editável na interface, salvável como preset.                                                                             |
| Skills              | Cada papel tem a sua lista de skills. Só o worker daquele papel as recebe.                                                                                |
| Indicador           | No chat do orquestrador, rodapé do turno: ícone animado, verbo rotativo e contagem de workers ativos.                                                     |

## Papéis fixos

Todos devolvem o bloco curto do `orchestrator.md` (`feito`, `arquivos`, `pendente`), mais o que consta em "Devolve".

| Papel       | Função                                            | Recebe                 | Devolve                                                     | Pronto quando                                          |
| ----------- | ------------------------------------------------- | ---------------------- | ----------------------------------------------------------- | ------------------------------------------------------ |
| Planejador  | Divide o objetivo em etapas                       | Objetivo, restrições   | Etapas com dependências, arquivos-alvo e critério de aceite | Cada etapa cabe em um worker e tem como ser verificada |
| Pesquisador | Levanta fatos em documentação oficial e no código | Pergunta               | Fatos com fonte e data; o que não achou                     | Nenhuma afirmação sem fonte                            |
| Arquiteto   | Decide estrutura e fronteiras de módulos          | Plano, código atual    | Decisão, alternativas descartadas e por quê                 | Decisão não conflita com as specs                      |
| Executor    | Implementa uma etapa                              | Etapa, arquivos-alvo   | Resumo da mudança e arquivos tocados                        | Mudança mínima, só nos arquivos-alvo                   |
| Revisor     | Revisa o diff contra o plano                      | Diff, plano            | Achados com arquivo e linha, por gravidade                  | Cada achado é reproduzível ou citado                   |
| Testador    | Escreve e roda testes da etapa                    | Etapa, diff            | Comandos rodados e resultado; falhas reproduzíveis          | Teste novo falha sem a mudança e passa com ela         |
| Depurador   | Isola causa raiz após falhas repetidas            | Falha, logs            | Teste que reproduz, causa, correção mínima                  | Causa comprovada, não suposta                          |
| Segurança   | Audita o diff                                     | Diff                   | Falhas de autenticação, injeção, segredos e permissões      | Cada falha com cenário de exploração                   |
| Interface   | Cuida de hierarquia, estados e tokens             | Tela, `docs/design.md` | Ajustes e estados faltantes                                 | Mockup aprovado antes de implementar                   |
| Dados       | Revisa modelagem, queries e migrações             | Esquema, diff          | Riscos de integridade, índices, bloqueios                   | Cada risco com consulta ou caso                        |

Removidos da lista fixa: Refatorador, Performance, DevOps, Migração, Acessibilidade, i18n, Contratos de API, E2E, Triagem de specs e os demais. Viram papéis que o usuário cria.

## Skills por papel

- Papel guarda `skills: string[]`, ids de skills instaladas na Luna.
- O worker do papel é criado só com essas skills; o orquestrador e os outros papéis não as recebem.
- Na interface: seção "Skills" no editor do papel, com busca nas skills instaladas e remoção por chip.
- Risco aberto: o modo de carregar skill por agente varia por provedor. O primeiro passo é medir quais provedores aceitam skills escopadas por agente; nos que não aceitam, o campo aparece desabilitado com o motivo.

## Comando `/luna-orquestrador`

1. Usuário: `/luna-orquestrador revisor de acessibilidade para telas React Native`.
2. O agente escreve nome, função, prompt, esforço, modelo sugerido e skills sugeridas.
3. A interface mostra o rascunho para revisão (sem salvar).
4. O usuário ajusta e confirma. O papel entra na lista de papéis personalizados.
5. Pergunta se salva também como preset (papel dentro de uma composição).

Regras: o agente nunca salva sem confirmação; nome duplicado pede outro; o prompt gerado vai com o formato de retorno do `orchestrator.md`.

## Indicador de trabalho

- Rodapé do turno do orquestrador: ícone animado, verbo rotativo, tempo decorrido e "N workers ativos".
- Verbos conforme a fase: Planejando, Delegando, Aguardando workers, Verificando, Resumindo.
- Estados: `moving`, `held`, `resting`, via `useIndicatorMotion()`, como os demais indicadores.
- Só `transform` e `opacity`, entregue ao motor da plataforma uma vez.
- Para de animar quando a orquestração termina, falha ou é pausada; o texto muda para o estado final.

## Painel Orques

- Cada cartão de worker reflete o agente real: aguardando, trabalhando, concluído, falhou.
- O fio entre orquestrador e worker anima só enquanto há troca em andamento naquele worker.
- Cartão concluído mostra duração (medida pela Luna) e resultado.
- "Últimas trocas" lista eventos reais, não texto fixo.

## Testes

- Modelo: papéis fixos têm função, entrada, saída e critério; papel removido continua carregável como personalizado.
- Estado: turno iniciado e concluído de um filho muda o cartão correspondente; sem simulação.
- Skills: o worker de um papel recebe só as skills dele.
- Comando: rascunho não salva sem confirmação; nome duplicado é recusado.
- Indicador: para ao fim da orquestração.

## Fora do escopo

Teto de tokens, verificação por comandos do projeto e concorrência máxima seguem em [orchestrator.md](orchestrator.md).
