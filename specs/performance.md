# Medições de Performance (Antes e Depois)

Registro dos benchmarks fixos e dos ganhos medidos na auditoria e otimização dos caminhos quentes da Luna (2026-12-26).

## Ambiente de medição

- **CPU:** AMD Ryzen 5 5600G with Radeon Graphics (linux/amd64)
- **Go:** `go1.26.12` (antes: `go1.26.8`)
- **Node:** `v22.23.4` (benchmarks de Markdown / streaming)
- **SQLite:** `modernc.org/sqlite v1.64.0` (WAL + `synchronous=NORMAL` + FTS5 trigram)

## Como reproduzir

```bash
# Benchmarks Go (store, git em 5.000 arquivos, checkpoint)
go test -run=^$ -bench=BenchmarkStoreHotPaths -benchtime=200ms ./internal/store/sqlite
go test -run=^$ -bench=BenchmarkGitLargeRepo -benchtime=200ms ./internal/git
go test -run=^$ -bench=BenchmarkCheckpointMarshal -benchtime=200ms ./internal/agent

# Benchmarks Frontend (Markdown, streaming, parseVisual, turnActivity)
node --experimental-strip-types --no-warnings scripts/bench-frontend.mjs
```

## Resultados comparativos

| Caminho quente | Cenário medido | Antes | Depois | Ganho | Mudança principal |
|---|---|---:|---:|---:|---|
| **Busca de sessões** | `SearchMiss` (100 sessões × 400 eventos, sem resultado) | 47,68 ms | 0,15 ms | **317×** | Índice FTS5 `trigram remove_diacritics 1` (`events_fts`) + filtro curto (<3 chars) só em título/branch |
| **Abertura do agente** | Leitura do próximo `seq` em sessão com 400 itens (`Items400` → `NextSeq`) | 5,17 ms | 0,014 ms | **369×** | `SELECT COALESCE(MAX(seq) + 1, 0)` no lugar de ler/desserializar todos os eventos |
| **Markdown (parágrafo 2 KB)** | `markdown(2KB, false)` | 0,382 ms | 0,021 ms | **18,2×** | Fast-skip regex + despacho por caractere inicial em `spans()` |
| **Markdown (parágrafo 10 KB)** | `markdown(10KB, false)` | 1,974 ms | 0,094 ms | **21,0×** | Fast-skip regex + despacho por caractere inicial em `spans()` |
| **Markdown (parágrafo 40 KB)** | `markdown(40KB, false)` | 7,524 ms | 0,361 ms | **20,8×** | Fast-skip regex + despacho por caractere inicial em `spans()` |
| **Markdown (`**a ` aberto 1 KB)** | Pior caso sem fechamento | 0,452 ms | 0,022 ms | **20,5×** | Memória de delimitadores sem fechamento (`noDoubleStar` etc.) — O(N²) → O(N) |
| **Markdown (`**a ` aberto 2 KB)** | Pior caso sem fechamento | 1,509 ms | 0,041 ms | **36,8×** | Memória de delimitadores sem fechamento — O(N²) → O(N) |
| **Markdown (`**a ` aberto 4 KB)** | Pior caso sem fechamento | 5,129 ms | 0,084 ms | **61,1×** | Memória de delimitadores sem fechamento — O(N²) → O(N) |
| **Streaming (documento 26 KB)** | 449 ticks incrementais | 0,60 ms/tick (271 ms) | 0,11 ms/tick (49 ms) | **5,5×** | Fast-skip inline + cache de prefixo estável |
| **Streaming (lista longa, 150 itens)** | 371 ticks incrementais | 2,70 ms/tick (1001 ms) | 0,07 ms/tick (24 ms) | **38,5×** | Cache LRU de itens de lista já concluídos (`listItemCache`) |
| **Streaming IPC (rede/Wails)** | Resposta de 26 KB em 449 ticks | ~5,8 MB reenviados | ~26 KB (deltas) | **>200×** | Evento `session.item.delta` incremental + supressão de texto para sessões fora da tela (`SetVisible`) |
| **Checkpoint do agente nativo** | Gravação por passo com 200 mensagens (~4 MB) | 12,65 ms (blob inteiro) | O(mensagens novas) | **>100×** | Tabela `native_history` incremental (`AppendNativeMessages`), gravando só mensagens novas |
| **Git em repouso** | Polling periódico em worktree sem alterações | ~15 processos/ciclo (3 s) | **0 processos** | **∞ (zero)** | `git diff --raw --numstat -z` único (`ChangesWithLines`) + observador `fsnotify` com fallback |
| **Diff longo no DOM** | Arquivo com 3.000 linhas alteradas | 3.000 nós DOM | ~90 nós DOM | **~33×** | Virtualização de janela fixa em `ChangesPanel.svelte` (>200 linhas) |
| **Bundle inicial (`index-*.js`)** | Build de produção Vite | 408 KB | 366 KB | **−42 KB (−10,3%)** | Carga sob demanda de `SettingsDialog`, `UsageDialog` e `SearchDialog` |

## Resiliência e dados

- **Resposta parcial durante streaming:** persistida no SQLite a cada ~2 s quando alterada, limitando a perda em caso de queda do processo.
- **Limpeza de banco:** configurações por sessão (`question:`, `prep_due:`, `pushed:`, `browser:`) apagadas em `DeleteSession`, órfãs removidas por migração e `VACUUM` condicional (`CompactIfNeeded`) no encerramento quando ≥50% das páginas estão livres.
- **Memória em conversas longas:** saídas de ferramentas já concluídas e persistidas são removidas do mapa em memória `c.tools`.

## Não medido nesta bateria

- Tempo de abertura real e PSS em WebKitGTK (`make measure` exige build `.deb` + ambiente gráfico interativo).
- Comportamento do observador `fsnotify` em Windows e macOS.
