# Orquestrador

Rascunho para aprovação. Nada aqui está implementado.

## Problema

Hoje não existe orquestrador como módulo. Qualquer agente com as ferramentas da Luna pode criar outros (`create_agent`, `send_agent_prompt`). Não há plano, verificação, limite de workers nem medição de tempo ou tokens. Cada notificação de worker injeta até 4000 caracteres no contexto do pai (`core/daemon/src/server/agent/finish-subscriptions/internal/notification.ts`), e o catálogo de cerca de 50 ferramentas vai a todo agente.

## Objetivo

Uma orquestração só vale a pena se terminar a tarefa de forma verificada e gastar poucos tokens. Os dois são medidos (ver Medição).

## Decisões

| Tema              | Decisão                                                                                                               |
| ----------------- | --------------------------------------------------------------------------------------------------------------------- |
| Papel             | O orquestrador decompõe, delega, confere e resume. Não edita arquivos nem roda comandos.                              |
| Entrada           | Perfil de agente "Orquestrador" no seletor de agentes e um comando de barra que inicia a partir de qualquer conversa. |
| Modelo            | Escolhido por perfil. Qualquer provedor pode ser orquestrador.                                                        |
| Workers           | Perfis fixos definidos pelo usuário. O orquestrador escolhe entre eles e não inventa provedor nem modelo.             |
| Concorrência      | No máximo 4 workers ao mesmo tempo, configurável.                                                                     |
| Retorno do worker | Resumo estruturado e curto, no lugar da última mensagem inteira.                                                      |
| Verificação       | O daemon roda os comandos de verificação configurados na interface. Nenhum modelo gasta tokens nisso.                 |
| Repetição         | Falhou: repete até 2 vezes. Na terceira falha para e mostra o que falhou.                                             |
| Teto de tokens    | Por perfil. Ao atingir, pausa com o estado salvo e pergunta: continuar, aumentar o teto ou parar.                     |

## Restrição "só orquestra"

Obrigatória. Como cada provedor a aplica (fonte: leitura do código, não testada nas CLIs):

| Garantia             | Provedores                    | Como                                                                                                                                                                                      |
| -------------------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bloqueio pela CLI    | Claude, Codex                 | `disallowedTools` no Claude; sandbox somente leitura com aprovação `never` no Codex                                                                                                       |
| Bloqueio provável    | Muse                          | modo Strict (`denyUnmatched`), imposto pelo Muse, a verificar                                                                                                                             |
| Daemon nega o pedido | Copilot, OpenCode, OMP        | o provedor pede aprovação para editar ou rodar comando e o daemon nega na hora. No OpenCode, o filho em modo sem supervisão herda `auto_accept`; o orquestrador precisa sobrescrever isso |
| Sem garantia         | Pi, Antigravity, ACP genérico | não há modo nem pedido. A Luna avisa na criação do perfil e fica só a instrução no prompt                                                                                                 |

Os workers não herdam a restrição: eles editam e rodam comandos.

## Fluxo

1. O usuário inicia pelo perfil ou pelo comando e descreve a tarefa.
2. O orquestrador monta um plano de passos, cada um com um perfil de worker.
3. A Luna mostra o plano. Os passos independentes rodam em paralelo, até o limite de concorrência.
4. Cada worker devolve um resumo estruturado: o que fez, arquivos alterados, o que não conseguiu.
5. Terminado um worker, o daemon roda os comandos de verificação no workspace dele.
6. Verificação falhou: o worker recebe a saída do erro e tenta de novo, até 2 vezes. Passou: o passo conta como concluído.
7. Terceira falha: a orquestração para e mostra ao usuário o passo, a saída do erro e as opções.
8. Todos os passos concluídos: o orquestrador entrega um resumo final.

## Estados da orquestração

`planejando` → `executando` → `verificando` → `concluída`. Desvios: `pausada` (teto de tokens), `aguardando você` (terceira falha ou pedido de permissão), `falhou`, `cancelada`.

Estados de um passo: `pendente`, `executando`, `verificando`, `repetindo (n de 2)`, `concluído`, `falhou`.

## Comandos de verificação

Configurados na tela de configurações da interface, por projeto, e guardados na máquina do usuário. Cada comando tem um nome e uma linha. Sem comando configurado, a Luna não verifica: avisa na criação da orquestração que o resultado não será conferido. O daemon só roda comandos que o usuário configurou.

## Resumo do worker

O worker é instruído a terminar com um bloco estruturado: `feito`, `arquivos`, `pendente`. O daemon extrai o bloco e entrega ao orquestrador só ele, com teto de tamanho. A mensagem completa continua acessível ao usuário no worker.

## Medição

Antes de otimizar, registrar por worker e por orquestração: tempo, tokens de entrada e saída, repetições e resultado da verificação. Sem essa medição não se prova que a orquestração vale a pena. É o primeiro marco de implementação.

## Interface

- Configurações > Orquestrador: perfil do orquestrador (provedor, modelo, teto de tokens), perfis de worker disponíveis, limite de concorrência, comandos de verificação por projeto.
- Na conversa do orquestrador: painel com o plano, o estado de cada passo, tokens usados contra o teto e as ações (pausar, cancelar, continuar).
- Mockup em aprovação separada. Textos finais saem do mockup aprovado.

## Protocolo

Segue `docs/protocol-compatibility.md` e `docs/rpc-namespacing.md`: RPCs `orchestration.<operação>.request` e `.response`, campos novos opcionais, capacidade em `server_info.features`, tag COMPAT em qualquer atalho. As operações exatas saem do desenho técnico, depois da aprovação desta spec.

## Fora de escopo

- Escolha livre de provedor e modelo pelo orquestrador.
- Verificação por modelo (worker verificador).
- Remoção de agentes, bots ou outros módulos.

## Riscos abertos

- O bloqueio no Muse e o comportamento dos modos "somente leitura" do OpenCode e do Copilot dependem das CLIs e não foram testados.
- O comando de barra e o perfil dependem de como o seletor de agentes aceita perfis novos; a verificar no código.
- Os comandos de verificação ficam na máquina do usuário; outra pessoa não herda a verificação.

## Testes (por marco)

1. Medição: um teste que roda uma orquestração com workers falsos e confere tempo e tokens registrados.
2. Restrição: um teste por provedor com garantia, que confere que o pedido de editar ou rodar comando é negado; para o provedor sem garantia, confere o aviso.
3. Verificação e repetição: falha duas vezes e passa na terceira; falha três vezes e para.
4. Teto: ao atingir, pausa com o estado salvo e retoma.
5. Concorrência: nunca mais de N workers ativos.
