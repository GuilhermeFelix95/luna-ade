# Metro no desktop em desenvolvimento

O Metro deve ignorar o estado local em `packages/desktop/.dev` durante a
indexação inicial e o monitoramento de mudanças. O desktop mantém o daemon,
os dados de usuário e os arquivos temporários nessa pasta. Edições de código
continuam observáveis. A regra cobre caminhos absolutos e relativos à raiz
monitorada, com os dois separadores.

Executar `node --test apps/ui/metro.config.test.cjs`. Para validar o efeito,
comparar eventos do observador do Metro com 300 arquivos JSON temporários
em uma réplica de `.dev/luna-home/terminal-worker` e uma edição em `source.ts`.
Esperam-se zero eventos dos JSON e a detecção da edição. Esse teste não mede
a latência do renderer nem o consumo em repouso da sessão existente.

## Reproduzir o monitoramento no Windows

Execute `node --test apps/ui/metro.config.test.cjs apps/ui/metro.watcher.test.cjs`.
O segundo teste resolve o FallbackWatcher a partir da CLI do Expo. A versão
verificada foi @expo/metro-file-map 57.0.5. O teste cria uma pasta temporária
por cenário e usa packages/desktop como raiz. Compara a ausência de filtro
com o blockList do projeto. Os demais filtros não correspondem aos dados
sintéticos. A instrumentação fica no processo do teste.

O observador inicia com 300 JSON, aguarda um segundo, remove, recria e edita
os arquivos em lotes de 20 para que o Windows entregue as notificações. Uma
gravação síncrona de 300 arquivos de uma vez perdeu notificações no controle.
Cada fase de mutação também edita source.ts e exige a detecção da mudança.
O teste conta caminhos JSON distintos com evento, chamadas lstat nos arquivos
e registros fs.watch. Uma execução por cenário no Windows produziu os pares
abaixo, sem e com a regra de b9ba369, respectivamente.

| Fase          | JSON com evento | lstat nos JSON | Diretórios | CPU do teste (ms) |
| ------------- | --------------- | -------------- | ---------- | ----------------- |
| Inicialização | 0 / 0           | 300 / 0        | 4 / 1      | 16 / 16           |
| Repouso       | 0 / 0           | 0 / 0          | 4 / 1      | 16 / 0            |
| Remoção       | 300 / 0         | 300 / 0        | 4 / 1      | 141 / 63          |
| Criação       | 300 / 0         | 600 / 0        | 4 / 1      | 983 / 108         |
| Alteração     | 300 / 0         | 600 / 0        | 4 / 1      | 610 / 79          |

A CPU inclui gravações, instrumentação e processamento do observador.
A contagem de lstat pode variar por sistema. A carga em repouso do Expo
não se reproduziu nesse recorte. A detecção do arquivo de controle cobre
o observador, sem verificar o Fast Refresh de ponta a ponta.

A configuração da cópia isolada retornou 12 raízes físicas distintas em
watchFolders. A lista inclui node_modules (junção), plugins, apps/ui,
packages/desktop e oito pastas de core. Oito raízes têm uma junção
node_modules interna. O walker registra links sem descer por eles.
packages/desktop/build permanece dentro da raiz e passa pelo filtro.
Esses dados descrevem a configuração em disco. A sessão ativa não recebeu
instrumentação para enumerar diretórios abertos.

## Sessão de desenvolvimento antes da regra

Em 14/12/2026, a coleta via Win32_Process cruzou comandos, parentesco e
portas de escuta (Expo 8081 e daemon 6788). Três intervalos de 30,38,
30,33 e 30,36 segundos, com 12 processadores lógicos. CPU total em % =
100 × variação de segundos de CPU de usuário e kernel / segundos reais / 12.
O levantamento a cada cinco segundos não detectou testes ou typecheck
concorrentes. Processos breves entre leituras podem escapar. A tabela
apresenta mínimos e máximos nas três janelas, memória privada e handles
ao final de cada uma e taxas de operações de leitura, escrita e Other.

| Processo             | CPU (%)       | MiB           | Handles | Leitura/s | Escrita/s | Other/s     |
| -------------------- | ------------- | ------------- | ------- | --------- | --------- | ----------- |
| Expo                 | 16,663–17,381 | 1577,4–1581,0 | 1269    | 0         | 0         | 58818–71610 |
| watch-electron (TS)  | 0–0,017       | 454,8         | 773     | 0         | 0         | 92–104      |
| Electron principal   | 0,021–0,051   | 124,5         | 1239    | 4         | 4,3–4,4   | 13,2–13,5   |
| GPU                  | 0–0,004       | 79,5–79,7     | 679     | 0,5–0,6   | 0,3       | 0–0,1       |
| Rede                 | 0–0,004       | 12,3          | 385     | 0,6–0,7   | 0,6–0,7   | 0           |
| Renderer persistente | 0–0,009       | 322–322,5     | 354     | 0,4–0,6   | 0,4–0,6   | 0           |
| Pai do daemon        | 0–0,009       | 60,1          | 231     | 0,1       | 1,1       | 0,2         |
| Daemon               | 0,017–0,034   | 258,4–258,5   | 339     | 3–3,1     | 0         | 17,7–18,2   |

Um segundo renderer mudou de PID e ficou fora da comparação. Other não
identifica arquivos nem operações específicas. Para avaliar causalidade,
repetir as janelas e as mesmas interações após reinício autorizado com
a regra ativa, mantendo as condições de carga e o mesmo workspace.
