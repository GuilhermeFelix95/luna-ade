# Avaliação no Terminal-Bench (Harbor)

Status: ferramenta de desenvolvimento; não faz parte do produto.

## Objetivo

Medir o motor nativo da Luna (`internal/agent`) em benchmarks de terminal pelo Harbor (Terminal-Bench), sem abrir a janela e com as mesmas ferramentas e limites do driver nativo.

## Binário de avaliação (`cmd/luna-agent`)

- Compila estático (`CGO_ENABLED=0`), sem Wails, GTK, SQLite ou cofre: importa `internal/agent` e `internal/eval`.
- Executa um turno no diretório informado (`-dir`), com o enunciado em `-prompt` ou `-prompt-file`.
- Ferramentas iguais às do driver nativo (`Workspace.Tools()` + `run_command`), aprovação automática, sem gate de planejamento, sem MCP e sem navegador. `delegate_tasks` só com `-delegate` (padrão 4 subagentes, `-max-subagents`).
- Padrões iguais aos da Luna: 100 passos (`-max-steps`), 5 min por comando (`-command-timeout`), system prompt do driver nativo. Compactação com `CompactLimit`; janela e saída máxima vêm de `/models` quando a API informa (`-context-window` e `-max-output` sobrescrevem; sem informação vale 400 mil).
- Provedor por `-kind` (`compatible`, `openai`, `anthropic`, `google`), `-base-url`, `-model` e `-effort`. A chave vem da variável de ambiente nomeada por `-key-env` (padrão `OPENKODO_API_KEY`); não vai para log, resultado nem argumento de processo.
- `-allow-insecure-http` aceita HTTP fora do loopback **apenas neste binário** (campo `AllowInsecureHTTP` nos provedores); o produto continua exigindo HTTPS ou loopback.
- Saída: resposta final no stdout, progresso no stderr e, com `-result`, um JSON (`final`, `steps`, `toolCalls`, `inputTokens`, `outputTokens`, `costMicros`, `costKnown`, `model`, `error`).
- Uso medido por `MeteredProvider` sem store; sem preço cadastrado, `costKnown` é `false`.

## Agente Harbor (`bench/harbor/luna_agent.py`)

- `BaseAgent` com `setup` (envia o binário para `/usr/local/bin/luna-agent`, faz `chmod +x` e envia o bundle de CAs do host para `/tmp/luna-ca-certificates.crt`) e `run` (envia o enunciado para `/logs/agent/instruction.txt`, executa com `environment.exec` e lê `/logs/agent/luna-result.json`).
- O bundle de CAs do host (`SSL_CERT_FILE` ou `/etc/ssl/certs/ca-certificates.crt`) é passado por `SSL_CERT_FILE`: imagens de tarefa sem `ca-certificates` fariam o Go recusar o HTTPS do provedor.
- Configuração do host (ou `--ae`): `OPENKODO_API_KEY` (obrigatória), `LUNA_EVAL_MODEL` (padrão: `-m` do Harbor, senão `deepseek-v4.1-flash-1214`), `LUNA_EVAL_BASE_URL` (padrão `https://api.openkodo.ai/v1`), `LUNA_EVAL_KIND`, `LUNA_EVAL_MAX_STEPS`, `LUNA_EVAL_COMMAND_TIMEOUT`, `LUNA_EVAL_DELEGATE`, `LUNA_EVAL_EFFORT`, `LUNA_EVAL_BINARY` (caminho do binário no host) e `LUNA_EVAL_CA_BUNDLE`.
- A chave entra só no ambiente do `environment.exec` daquele turno (o Harbor a repassa com `docker compose exec -e`); não é gravada em arquivo nem em log.
- Contexto do Harbor: `n_input_tokens`, `n_output_tokens` e `metadata` (passos, chamadas de ferramenta, resposta final, erro, código de saída). Custo fica vazio (`costKnown=false`).
- Logs em `/logs/agent/answer.txt` (stdout) e `/logs/agent/luna-agent.log` (stderr).

## Execução

- `make eval-bin` gera `bench/harbor/bin/luna-agent` (linux/amd64 estático).
- `make eval-smoke` roda `bench/harbor/smoke.sh`: servidor OpenAI falso local, sem Docker e sem chave, conferindo ferramentas, resultado e uso.
- `bench/harbor/run.sh [argumentos do harbor run]` roda o dataset (padrão `terminal-bench/terminal-bench-2-1`) com o agente `luna_agent:LunaAgent`; exige `harbor` (`uv tool install harbor`), Docker e `OPENKODO_API_KEY`.
- Jobs em `bench/harbor/jobs/` (fora do git).

## Fora desta entrega

- SWE-Atlas-QnA e outros datasets.
- Trajetória ATIF (o agente não declara `capabilities.atif`).

## Verificação

- Testes de `internal/agent` e `internal/eval` com servidor OpenAI falso (chamada de ferramenta, `run_command`, uso, erro).
- Smoke local do binário estático.
- Uma tarefa real do Terminal-Bench 2.1 pelo Harbor (`write-compressor`, 2026-12-25): reward 1.0, 17 passos, 17 chamadas de ferramenta, 358.768 tokens de entrada e 29.806 de saída, em 2m58s. O `/models` do OpenKodo informou janela de 1.000.000 e saída de 393.216 (limitada a 32.768 por chamada, como no motor).
