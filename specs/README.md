# Luna — specs

ADE (Agentic Development Environment) open source, licença Apache 2.0, com foco em leveza.
O nome é **Luna** (decidido em 2026-12-24).

| Spec | Conteúdo |
|---|---|
| [arquitetura.md](arquitetura.md) | Stack, camadas, pastas, segurança, desempenho, ferramentas |
| [api.md](api.md) | Drivers de agente, uso do ACP, contrato UI ↔ núcleo |
| [plugins.md](plugins.md) | Plugins: confiança, etapas, API e temas |
| [question.md](question.md) | `@luna-question`: seletor interativo (`ask_question`) e comandos oficiais no `@` |
| [dados.md](dados.md) | Persistência e arquivos |
| [performance.md](performance.md) | Benchmarks fixos e medições de performance antes e depois |
| [avaliacao.md](avaliacao.md) | Modo de avaliação do motor no Terminal-Bench (Harbor), fora do produto |
| [regras-de-negocio.md](regras-de-negocio.md) | Sessões, permissões, autenticação, diffs, Git |
| [ui.md](ui.md) | Telas, componentes, estados e textos; [mockup](mockup/index.html) aprovado |
| [threads-de-worktree.md](threads-de-worktree.md) | Plugin de worktree v2: threads automáticas, `@tarefa`, merge e limpeza (em aprovação) |

## Escopo do MVP

- Claude Code primeiro; Codex e OpenCode depois.
- Sessões paralelas, cada uma em um git worktree.
- Terminal embutido.
- Aprovação de ações do agente.
- Revisão de diffs (aceitar ou rejeitar por arquivo).
- Git: commit, push e abertura de PR.

**Fora do MVP:** editor de código, LSP, agente próprio, sandbox de sistema, macOS e Windows, mobile.

## Marcos

Cada marco é uma branch e um PR pequeno (ou poucos), com teste próprio.

| # | Entrega | Pronto quando |
|---|---|---|
| M1 | Janela Wails + terminal rodando `claude` numa pasta | Terminal interativo funciona e o orçamento de leveza foi **medido** |
| M2 | Projetos, sessões e worktrees paralelos | Duas sessões simultâneas sem interferir nos arquivos uma da outra |
| M3 | Driver ACP (Claude) com aprovações | Prompt, resposta em streaming, aprovar/negar e cancelar funcionam |
| M4 | Revisão de diffs | Aceitar e rejeitar por arquivo, com backup do rejeitado |
| M5 | Commit, push e PR | PR aberto pela interface com confirmação |
| M6 | Drivers Codex e OpenCode | Mesmo fluxo de M3 nas duas |

M1 decide a stack: se o orçamento de RAM for inviável com WebKitGTK, parar e revisar antes de seguir.

## Pendências

- [x] Mockup da interface aprovado (2026-12-23).
- [x] Medir o orçamento de leveza (M1): ver [arquitetura.md](arquitetura.md).
- [x] Orçamento de RAM elevado para 250 MB (medido ~210 MB).
- [x] M2: projetos, sessões e worktrees paralelos (2026-12-23).
- [x] Acréscimos do M2 na interface aprovados ([ui.md](ui.md#acréscimos-do-m2)).
- [ ] Retomar a conversa do Claude ao reiniciar uma sessão de terminal.
- [x] Chave do adaptador: `ANTHROPIC_API_KEY`; modos `default`, `acceptEdits`, `plan`, `auto`, `dontAsk`, `bypassPermissions` (a Luna usa `default`).
- [x] M3: adaptador real 0.119.2 sem chave (recusa a assinatura) e com chave inválida (`LUNA_REAL_ADAPTER=... go test -run TestRealAdapter ./internal/drivers/acp/`).
- [x] M3: teste com chave de API válida, confirmado pelo usuário (2026-12-23).
- [x] Diferenças do M3 em relação ao mockup aprovadas ([ui.md](ui.md#diferenças-do-m3)).
- [x] M4: aprovado pelo usuário (2026-12-23), com as diferenças em relação ao mockup ([ui.md](ui.md#diferenças-do-m4)).
- [x] M5: aprovado pelo usuário (2026-12-23), com as diferenças em relação ao mockup ([ui.md](ui.md#diferenças-do-m5)).
- [x] M6: modos de permissão, Codex e OpenCode (2026-12-23). `codex-acp` 2.17.0 com `codex` 0.179.0 testado nos dois modos (2026-12-24).
- [x] Turno real do OpenCode 2.6.7 nos dois modos, com modelo gratuito e `HOME` vazia (2026-12-24).
- [ ] Erro do agente aparece como JSON bruto na conversa (ex.: falta de créditos no OpenCode).
- [x] Conexões nas Configurações e barras recolhíveis (2026-12-23). Falta ver um login real de Codex e OpenCode pela tela.
- [x] Fluxo simples e visual novo (2026-12-24): sessão na pasta com desfazer, sem confiança nem `git init`.
- [x] Renderizar Markdown nas respostas.
- [x] Nome: Luna (decidido pelo usuário em 2026-12-24, sem busca de registro de marca; a OpenAI tem um modelo com o mesmo nome).
- [x] Provedor, modelo e effort: teste na janela com o Claude pela assinatura (2026-12-24). Codex e OpenCode conferidos só nas listas, sem enviar mensagem.
