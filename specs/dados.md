# Dados

## Locais (XDG)

| O quê | Onde |
|---|---|
| Pasta de dados | `~/.local/share/luna` (release) ou `~/.local/share/luna-dev` (cópia compilada do código); os caminhos abaixo usam a da release |
| Banco | `~/.local/share/luna/luna.db` |
| Worktrees | `~/.local/share/luna/worktrees/<project_id>/<session_id>/` |
| Sessões sem projeto | `~/.local/share/luna/scratch/<session_id>/` (0700; apagada com a sessão) |
| Backups de rejeição | `~/.local/share/luna/backups/<session_id>/` |
| Logs | `~/.local/state/luna/logs/` (rotacionados) |
| Segredos | a Luna não guarda nenhum; cada CLI guarda o próprio login |

Diretórios criados com permissão `0700`, banco com `0600`.

## Tabelas

```sql
CREATE TABLE projects (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  path        TEXT NOT NULL UNIQUE,
  trusted_at  INTEGER,  -- sem uso desde o fluxo simples
  created_at  INTEGER NOT NULL
);

CREATE TABLE agents (
  id       TEXT PRIMARY KEY,
  name     TEXT NOT NULL,
  mode     TEXT NOT NULL CHECK (mode IN ('acp','terminal')),
  command  TEXT NOT NULL,
  args     TEXT NOT NULL DEFAULT '[]',  -- JSON
  env      TEXT NOT NULL DEFAULT '{}',  -- JSON, sem segredos
  builtin  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE sessions (
  id           TEXT PRIMARY KEY,
  project_id   TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  agent_id     TEXT NOT NULL REFERENCES agents(id),
  title        TEXT NOT NULL,
  branch       TEXT NOT NULL,  -- vazio: sessão na pasta do projeto
  base_commit  TEXT NOT NULL,  -- vazio na pasta do projeto
  worktree     TEXT NOT NULL,  -- pasta onde o agente trabalha
  agent_ref    TEXT,  -- id da sessão no agente, para retomar
  status       TEXT NOT NULL,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL,
  archived_at  INTEGER
);

CREATE TABLE events (
  session_id  TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  seq         INTEGER NOT NULL,
  type        TEXT NOT NULL,
  payload     TEXT NOT NULL,  -- JSON
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (session_id, seq)
);

CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
```

## Regras

- Migrações numeradas (`PRAGMA user_version`) e aplicadas na abertura, numa transação. A versão 1 cria `projects`, `agents` e `sessions`; a 2 cria `events`, `settings` e o agente `claude-acp`.
- `sessions.parent_id`: conversa principal da qual a sessão em worktree é thread; `''` se não for. Se a principal sumir, a sessão volta à raiz da barra.
- Sessão sem projeto: `sessions.project_id` é `''`, que aponta para uma linha reservada em `projects` (criada por migração), nunca listada, devolvida nem removida.
- Cada linha de `events` é um item da conversa (`user`, `message`, `thought`, `tool`, `plan`, `approval`, `error`) e é substituída quando o item muda. Pode conter trechos de código e comandos do projeto.
- `settings` guarda só preferências (`claude_path`, `claude-agent-acp_path`, `editor_path`). A grade de painéis fica em `panes` (chaves separadas por vírgula) e `pane_focus`; `notify` vale `off` quando os avisos do sistema estão desligados.
- Preparo da worktree em `settings`: `prep:<projeto>` guarda em JSON os caminhos dos arquivos a copiar e o comando (nunca o conteúdo deles); `prep_due:<sessão>` marca a cópia que ainda não foi preparada.
- A versão 3 cria `accepted` (`session_id`, `path`, `fingerprint`): o conteúdo que o usuário aceitou de cada arquivo.
- Backup de rejeição: `backups/<session_id>/<instante em ns>/<caminho do arquivo>`, permissão 0600; link simbólico vira `<caminho>.symlink` com o destino. Os backups ficam mesmo depois de excluir a sessão.
- Ao abrir, toda sessão passa a `exited`: nenhum processo sobrevive ao fechamento.
- `XDG_DATA_HOME`, se absoluto, substitui `~/.local/share`.
- Mensagens em streaming são enviadas à interface em deltas incrementais e gravadas periodicamente no banco (~2 s quando alteradas) além da gravação consolidada no fim, limitando a perda em caso de queda.
- Saída de terminal não é persistida (pode conter segredos); fica só num buffer em memória com limite de 1 MB por sessão.
- Projeto removido apaga registros da Luna, nunca o repositório do usuário.
- Versão 4: coluna `sessions.allow_all` (0 = pedir permissão) e agentes `codex-acp` e `opencode-acp`.

## Retratos

Sessões na pasta do projeto guardam um repositório git em `<dados>/snapshots/<id da sessão>`; o índice dele é o estado aceito. É apagado ao excluir a sessão.

## Listas dos agentes

Em `settings`, chave `catalog <agente> <modelo>`: modelos, effort, skills e comandos da última consulta, em JSON. São mostrados na hora e conferidos em segundo plano (ao abrir a Luna e depois de atualizar um programa). Se a consulta falhar, a cópia salva continua valendo. Não há segredo ali.

## Credenciais de provedores do agente Luna — implementação em andamento

Exceção aprovada à regra geral de não armazenar segredos: chaves de API de provedores configurados pelo usuário ficam no cofre do sistema operacional, nunca em SQLite, arquivos do projeto, histórico ou logs. Se o cofre não puder gravar, ficam apenas na memória do processo e precisam ser informadas novamente depois do encerramento da Luna. SQLite guarda somente configurações não secretas, um identificador aleatório da credencial e o tipo de armazenamento; não guarda a chave.

`native_state.compact` guarda o teto de contexto escolhido para a sessão.
