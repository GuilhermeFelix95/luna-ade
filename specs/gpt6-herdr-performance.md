# Pedido para o GPT-6 na Luna — desempenho do desktop Herdr no Windows

Quero que você investigue, implemente e teste uma otimização de desempenho da Luna. A versão de desenvolvimento com visual Herdr fica lenta em vários pontos, inclusive sem agente executando tarefas. Priorize a causa mensurável que mais interfere na interação. Preserve o visual, os recursos e a atualização automática ao editar código.

## Ambiente e limites

- Trabalhe em C:\Users\guilh\Documents\luna-herdr-idle. Confira git status -sb e git log -2 --oneline. A branch dedicada perf/herdr-idle parte de feat/herdr-workspace-visual (91a9a94) e já contém b9ba369. Leia AGENTS.md, CLAUDE.md, specs/desktop-metro-performance.md e specs/workspace-herdr-terminal.md. Consulte a documentação oficial das bibliotecas envolvidas antes de alterar o comportamento.
- Mantenha a sessão de desenvolvimento em luna-herdr-visual aberta. Na sessão ativa, use somente leitura. Não reinicie processos, não anexe um depurador e não altere o estado do usuário. Faça alterações de código e testes automatizados na cópia isolada. As dependências podem ser junções compartilhadas. Não edite node_modules nem reinstale dependências sobre elas.
- Não abra uma segunda interface, não use dados reais nos testes e não publique logs privados. Não faça push, PR ou merge. Se alguma medição exigir reinício ou interação com a sessão, identifique a pendência na entrega.

## Evidências e limites do diagnóstico

Na sessão original, o Expo consumiu 17 a 19,5% da CPU total em amostras curtas numa máquina com 12 processadores lógicos. O daemon de desenvolvimento ficou em 0,16% em uma dessas amostras. Um contador do Windows registrou cerca de 61 mil operações de E/S da categoria Other por segundo. Esse contador sozinho não identifica a operação nem o arquivo. Um processo Expo isolado ficou quase ocioso após inicializar. Investigue a diferença entre os dois cenários.

O daemon de desenvolvimento na porta 6788 registrou 19 solicitações lentas, incluindo criação de workspace de 4,58 s e inspeção de provedor de 2,85 s. Não há correlação demonstrada com a lentidão em repouso. Os tempos de 8 a 9 s vieram da Luna instalada na porta 6767. Exclua-os da comparação.

O commit b9ba369 alterou apps/ui/metro.config.cjs para ignorar packages/desktop/.dev. Em testes sintéticos separados, as consultas à árvore temporária caíram de 301 para zero e os eventos de 300 arquivos JSON caíram de 300 para zero. Uma edição de código continuou detectável. O teste versionado apps/ui/metro.config.test.cjs verifica a expressão de exclusão. A medição do observador foi experimental. A sessão aberta ainda usa a configuração anterior. Falta demonstrar o efeito na CPU e na interação.

## Ordem de investigação

1. Identifique os processos atuais pelo comando de origem, árvore de processos e portas. Confira packages/desktop/scripts/dev.ps1 e packages/desktop/scripts/watch-electron.mjs. Diferencie Expo, compilador, Electron principal, renderer, GPU e daemon. Não fixe PIDs. Em três janelas de 30 s, registre CPU, memória privada, handles e E/S por processo. Calcule CPU total em porcentagem como 100 vezes a variação de segundos de CPU dividida pelo tempo real decorrido e pelo número de processadores lógicos. Descarte amostras com compilação ou testes concorrentes e registre as condições.
2. Reproduza primeiro o custo do Expo em um teste automatizado isolado. Compare a mesma carga com e sem a regra de b9ba369, sem trocar o checkout da sessão ativa. Separe inicialização, repouso e criação, alteração e remoção de arquivos temporários. Use temporários próprios. Conte eventos, consultas de metadados, diretórios observados e tempo de CPU. Verifique quais caminhos o Metro realmente observa, inclusive junções, saídas de build e raízes duplicadas. Confira a versão efetivamente carregada de @expo/metro-file-map. Instrumente apenas o processo de teste. Se não reproduzir a CPU alta, registre essa limitação.
3. Investigue a interface independentemente do Expo. Use a infraestrutura de testes de componentes do projeto, relógio controlado e contadores de commits do React Profiler. Simule estado estável, atualizações de uma sessão em segundo plano, digitação, mudança de aba e eventos de streaming. Compare a quantidade de renderizações e o trabalho por atualização com os mesmos dados. Não apresente duração de teste em Node como latência real de digitação.
4. Em apps/ui/src/screens/workspace/workspace-screen.tsx, confira assinaturas de sessão, layout e orquestrador. Em workspace-connection-strip.tsx, siga useHostRuntimeConnectionStatus até apps/ui/src/runtime/host-runtime.ts. Verifique se eventos de outro servidor invalidam a árvore visível. Em apps/ui/src/components/sidebar-workspace-list.tsx, conte recomputações de agrupamentos, ordenações e linhas após atualizar uma sessão. Em apps/ui/src/composer/input/input.tsx, confira se digitar invalida abas e barra lateral. São hipóteses a testar.
5. Se as medições apontarem para o daemon, correlacione horários, tipos de pedido, duração, concorrência e atraso do event loop em packages/desktop/.dev/luna-home/daemon.log. Procure solicitações repetidas sem alteração de estado. Siga o caminho do cliente até core/daemon/src/server/session/usage/usage-session.ts quando o problema envolver relatórios de uso. Antes de deduplicar, teste isolamento por host, parâmetros, cancelamento, reconexão e atualização de dados.

## Como decidir e corrigir

Escolha um gargalo comprovado por vez. Antes de editar a implementação, crie um teste que falhe pelo trabalho redundante e registre o resultado inicial. Prefira contagens determinísticas a limites de tempo frágeis. Por exemplo, se uma atualização de outro host provocar renderização da faixa de conexão, teste também que uma mudança real de conexão do host ativo continua visível. Corrija na origem com a menor alteração possível. Não aplique memoização generalizada, não desative o Fast Refresh, não esconda atualizações com atrasos artificiais e não descarte eventos de streaming.

Se só conseguir reproduzir a carga do observador, transforme o experimento em teste automatizado reproduzível com dados sintéticos e limpeza garantida. Não atribua a ele toda a lentidão. Se encontrar um segundo problema independente, descreva a evidência e mantenha a correção separada.

## Validação e entrega

Execute node --test apps/ui/metro.config.test.cjs, os testes específicos do código alterado, npm run typecheck e git diff --check. Confira a formatação e revise git status para excluir arquivos gerados sem relação com a mudança. Documente o cenário reproduzível nas specs. Preserve alterações de terceiros.

Entregue a causa comprovada, o teste que falhava, os arquivos alterados e uma tabela com cenário, métrica, antes, depois, número de amostras e limitações. Separe CPU, trabalho do observador, renderizações e experiência real. Informe o commit local e o próximo teste recomendado. Só declare resolvida a lentidão percebida quando houver medição comparável da interação real.

## Resultado da investigação React

`WorkspaceScreenContent` dependia do snapshot inteiro do host para resolver o estado da rota, embora só usasse `connectionStatus` e `lastError`. Uma atualização de `probeByConnectionId` substituía o snapshot e acordava essa assinatura ampla sem alterar o estado visível da rota. O hook agora usa as assinaturas primitivas já disponíveis no runtime. Uma alteração real de conexão continua atualizando a rota.

Reprodução unitária em `apps/ui/src/screens/workspace/use-workspace-route-state.test.tsx`: com dados sintéticos, a atualização de sondagem produzia 2 renders antes da correção e produz 1 depois; uma desconexão real produz 2 renders e estado `reconnecting`. São contagens de renderização do React em Node, não latência de interação nem medição de CPU da sessão desktop. O teste anterior falhou com `expected 1, received 2`; depois da correção, os testes do hook e do modelo de rota passaram (21 testes).

A assinatura é limitada a mudanças emitidas pelo runtime do host da rota e a alterações nos dois valores selecionados. Ainda falta medir Profiler e interação real na sessão já aberta; esta correção não mede nem explica o consumo de CPU do Metro/Expo.

### Investigações React adjacentes

Manter como trabalhos separados: medir o custo de renderização/derivação da lista da sidebar após mudanças de sessão; verificar se a digitação no compositor invalida abas ou listas; e perfilar eventos de streaming em sessões de fundo. Não houve evidência suficiente nesta tarefa para alterar esses caminhos.
