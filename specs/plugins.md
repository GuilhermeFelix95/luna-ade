# Plugins

**Status: aprovado em 2026-12-24; etapas 1–6 implementadas (integração visual de drivers/tools na UI segue como próxima etapa).** Exemplo em [examples/plugins/notas](../examples/plugins/notas). Cenários "Plugins: …" do [mockup](mockup/index.html).

A Luna é open source e o usuário pode mudar o que quiser nela. Um plugin usa a mesma stack da Luna: tela em TypeScript/Svelte e, se precisar, um programa em Go.

## Confiança

Um plugin ligado **pode tudo o que a Luna e o usuário podem**: ler as conversas, responder pedidos de aprovação, escrever no terminal e rodar programas. Não há sandbox. Por isso:

- todo plugin chega desligado e ligar pede confirmação, com esse aviso; as subopções de um plugin também chegam desligadas;
- nada é carregado de dentro do projeto aberto;
- `luna --no-plugins` abre sem nenhum, para quando um plugin quebrar a tela;
- as regras "a UI não define o que a Luna executa" e "nada é aprovado sozinho" continuam valendo para a Luna, não para o que um plugin ligado faz por escolha do usuário.

## Etapas

| Etapa | Entrega |
|---|---|
| 1 | pasta local, ligar e desligar, recarregar, temas, comandos e botões |
| 2 | painéis próprios na barra direita |
| 3 | eventos: ver e alterar a mensagem antes de enviar, fim da resposta, pedido de aprovação |
| 4 | programa em Go, compilado pela Luna com o Go da máquina; instalar por endereço git, com botão "Atualizar" (nunca sozinho) |
| 5 | inspirada no Pi Roam (mantendo a stack atual, sem novas dependências): views/apps completos, itens na barra lateral, modais, storage KV por plugin, eventos bidirecionais Go→UI, ações de sessão/aprovação e proteção leve do nome e logo da Luna |
| 6 | protocolo stdio NDJSON no backend: hooks de prompt, `tools` (`tool.call`) e drivers externos (`PluginConverser`). Integração visual no seletor de agente e bridge MCP automática para CLIs seguem como próxima etapa |

## Etapa 1

### Pasta

`~/.local/share/luna/plugins/<id>/` com `plugin.json` e os arquivos.

```json
{ "name": "Notas", "version": "1.0.0", "description": "Guarda notas da sessão",
  "main": "main.ts",
  "themes": [{ "id": "floresta", "name": "Floresta", "file": "floresta.css" }] }
```

`id` é o nome da pasta: letras minúsculas, números e hífen. `main` e `themes` são opcionais.

### API

```ts
export default function (luna: Luna) {
  luna.command({ name: 'nota', description: 'Anota a data', run: () => luna.insert(new Date().toLocaleDateString()) });
  luna.button({ title: 'Copiar pedido', run: () => luna.toast(luna.session()?.title ?? '') });
  return () => {}; // opcional: desfaz o que o plugin fez, ao desligar ou recarregar
}
```

| Função | O que faz |
|---|---|
| `command` | entra no menu `@`, marcado com o nome do plugin; escolher executa `run` e tira o `@nome` da caixa |
| `button` | botão no topo da sessão |
| `insert`, `send` | escreve na caixa; envia uma mensagem na sessão atual |
| `session` | sessão atual (id, título, pasta) ou nada |
| `toast` | aviso curto |

A API é a `v1`; mudança incompatível muda o número, e um plugin que pede outra versão não carrega.

### Temas

Um arquivo CSS que redefine as variáveis de cor (`--canvas`, `--surface`, `--raise`, `--line`, `--text`, `--muted`, `--accent`, `--on-accent`, `--error`, `--add`, `--add-bg`, `--del-bg`, `--term`, `--shadow`). Escolhido em Configurações, "Geral", "Tema"; "Luna" é o padrão.

### Carregamento

1. O núcleo lista os arquivos dos plugins ligados.
2. A tela tira os tipos do TypeScript com `amaro` (SWC em WebAssembly, ~1,4 MB, carregado só se houver plugin ligado) e devolve o resultado. O pacote é feito para o Node: na tela, `node:buffer` e `util` viram atalhos para funções do navegador (testado em 2026-12-24 num ambiente sem módulos do Node).
3. O núcleo serve o JavaScript em `/plugins/<id>/…`; importações relativas funcionam escritas com a extensão (`./util.ts`).

- A tela nunca manda caminho: identifica o arquivo pelo plugin e pela posição na lista recebida.
- Só arquivos regulares dentro da pasta do plugin; atalhos para fora são ignorados.
- A CSP ganha `'wasm-unsafe-eval'`, só para o compilador.
- Só a sintaxe que se remove sem transformar (`enum` e `namespace` não). A Luna não compila `.svelte`.
- Sem plugin ligado, nada muda no tempo de abrir nem na memória.

### Telas

| Onde | O quê |
|---|---|
| Configurações, "Plugins" | lista com nome, versão, descrição e chave liga/desliga; "Recarregar" e "Abrir pasta" |
| Vazio | "Nenhum plugin. Crie uma pasta com um plugin.json em ~/.local/share/luna/plugins." |
| Com erro | o erro na linha do plugin; a Luna segue funcionando |
| Ao ligar | "Ligar <nome>?" "Ele poderá fazer tudo o que você faz na Luna: ler conversas, aprovar ações e rodar programas. Ligue só se confiar em quem escreveu." Cancelar · Ligar |

## Etapa 2: painéis

**Status: aprovado em 2026-12-24 e implementado.** Cenários "Plugins: painel …" e "Plugins: vários painéis" do [mockup](mockup/index.html).

```ts
luna.panel({
  title: 'Notas',
  render(element) {           // chamado quando o painel aparece
    element.textContent = 'oi';
    return () => {};          // opcional: chamado quando ele sai da tela
  },
});
```

| Item | Regra |
|---|---|
| Onde | uma aba na barra direita, depois de "Alterações" e "Terminal", com a inicial do título; recolhida, um ícone com a inicial |
| Conteúdo | o plugin desenha dentro de `element`, com DOM (componentes `.svelte` ainda não são compilados pela Luna); as variáveis de cor do tema valem ali |
| Muitos painéis | as abas rolam de lado |
| Troca de sessão | o painel é refeito; `luna.session()` diz qual é a atual |
| Sem sessão na tela | não há barra direita, então não há painel |
| Erro em `render` | a mensagem aparece no lugar do painel; o resto da Luna segue |
| Aba lembrada | a última aberta vale enquanto a Luna está aberta; se o plugin sair, volta para "Alterações" |

## Criar um plugin: `@luna-plugin`

**Status: aprovado em 2026-12-24 e implementado.** Cenário "Menu @: skills e comandos" do [mockup](mockup/index.html).

É o jeito de criar e alterar plugins: o usuário escreve `@luna-plugin quero um painel de tarefas` numa sessão de chat.

| Item | Regra |
|---|---|
| Menu `@` | primeiro da lista, "Criar um plugin para a Luna", em qualquer CLI; vem com a Luna, não depende de plugin ligado |
| O que o agente recebe | o pedido e, junto, o guia: pasta, `plugin.json`, a API, a stack (TypeScript, DOM, CSS), os limites e um exemplo |
| Na conversa | aparece só o que foi digitado |
| Onde o agente escreve | `~/.local/share/luna/plugins/<id>/`, fora do projeto: ele pede permissão como para qualquer arquivo de fora |
| Depois | o plugin chega desligado; o usuário liga em Configurações, "Plugins", com a confirmação de sempre |
| Alterar um já ligado | vale ao recarregar, sem nova confirmação; o guia manda o agente avisar o que mudou |
| Sessão no terminal | não tem menu `@`, então não vale |

## Etapa 3: eventos

**Status: aprovado em 2026-12-24 e implementado.** Não muda nenhuma tela.

```ts
luna.on('send', ({ text, session }) => text + '\nResponda em português.'); // antes de enviar
luna.on('reply', ({ session, text }) => luna.toast(`${session.title} respondeu`)); // fim da resposta
luna.on('approval', ({ session, title, detail }) => luna.toast(title)); // o agente pede permissão
```

| Evento | Regra |
|---|---|
| `send` | vale para mensagens de chat, antes de sair da caixa (também as que entram na fila e as de `luna.send`). Devolver um texto troca a mensagem; devolver nada mantém |
| `send`, o que se vê | a conversa mostra o que foi enviado, já alterado |
| `send`, vários plugins | em ordem de `id`, um recebe o texto do anterior |
| `send`, falha | erro ou mais de 2 s: a mensagem segue sem a mudança daquele plugin, com um aviso |
| `reply` | quando um turno termina, em qualquer sessão de chat, com o texto da última resposta |
| `approval` | só avisa: o plugin não permite, não nega e não atrasa o pedido. Quem responde é o usuário |
| Sessão em "Permitir tudo" | nada é perguntado, por plugin nenhum, e o evento `approval` não acontece |
| Sessão no terminal | não tem eventos |
| Desligar ou recarregar | os ouvintes do plugin saem |

## Visual

Um plugin pode mudar todo o visual da Luna, inclusive a caixa de chat (CSS do tema ou DOM), **menos a logo** (decisão do usuário, 2026-12-24). Áreas com nome fixo, para não depender de classes internas: `[data-luna="sidebar"]`, `"main"`, `"header"`, `"conversation"`, `"composer"`, `"new-session"`, `"panel"` e `"logo"`. Como o plugin tem todo o poder, a regra da logo é uma instrução do guia, não uma trava técnica.

## Tema com imagem de fundo

**Status: aprovado em 2026-12-24 e implementado.** Cenário "Plugins: tema com imagem de fundo" do [mockup](mockup/index.html).

```json
{ "id": "floresta", "name": "Floresta AMOLED", "file": "tema.css", "wallpaper": "fundo.png" }
```

| Item | Regra |
|---|---|
| Onde | atrás da conversa e da tela de nova sessão; não cobre as barras, o terminal nem os modais |
| Como | centralizada, preenchendo a área (corta as sobras), por trás do texto a 25% de força; o tema muda com `--wallpaper-opacity` |
| Arquivo | `.png`, `.jpg` ou `.webp` dentro da pasta do plugin, até 5 MB |
| Sem tema com imagem | nada muda |
| `@luna-plugin` | o guia explica o campo e manda copiar a imagem gerada para a pasta do plugin |

## Etapa 4: programa em Go e instalação por git

**Status: aprovado em 2026-12-24 e implementado.** Cenários "Plugins: instalado por git" até "Plugins: sem novidade" do [mockup](mockup/index.html).

### Programa em Go

```json
{ "name": "Relógio", "main": "main.ts", "go": "backend" }
```

`go` é a pasta, dentro do plugin, com `go.mod` e um `main`. Na tela: `await luna.call('hora', { fuso: 'UTC' })`. No programa, uma linha JSON por pedido na entrada e uma por resposta na saída:

```
→ {"id":1,"method":"hora","params":{"fuso":"UTC"}}
← {"id":1,"result":"21:30"}      ou {"id":1,"error":"fuso desconhecido"}
```

| Item | Regra |
|---|---|
| Compilar | `go build` com o Go da máquina, ao ligar ou recarregar se o código mudou; `CGO_ENABLED=0`, `GOTOOLCHAIN=local` (não baixa outro Go). Módulos de terceiros são baixados pelo próprio Go, conferidos pelo `go.sum` |
| Onde fica o binário | pasta de dados da Luna, fora da pasta do plugin; um binário que venha no plugin nunca é executado |
| Rodar | um processo por plugin, na pasta do plugin, iniciado ao carregar (cada "Recarregar" reinicia), encerrado ao desligar e ao fechar a Luna; sem shell. Se a Luna for morta à força, a entrada fecha e o programa deve terminar |
| Limites | 30 s por pedido, 1 MB por linha; se o programa cair, o erro aparece no plugin e "Recarregar" reinicia |
| Confirmação | o aviso ao ligar diz que ele compila e roda um programa |

### Instalar por git

| Item | Regra |
|---|---|
| Endereço | só `https://` ou `ssh` (`git@host:repo`); nada de outros transportes nem de senha no endereço |
| Instalar | `git clone` sem submódulos e sem perguntar senha; o `id` é o nome do repositório; chega **desligado**; nada é compilado nem executado antes de ligar |
| Já existe | não sobrescreve: avisa |
| Atualizar | só pelo botão, nunca sozinho: busca, mostra as mudanças novas e pede confirmação; continua ligado e é recarregado |
| Alterado à mão | não atualiza: avisa, para não apagar o que você mudou |

## Etapa 5: extensibilidade estilo Pi Roam (sem mudar a stack)

**Status: aprovado em 2026-12-26 e implementado.** Mantém compatibilidade total com plugins `version: 1` e usa exclusivamente a stack atual (Go + Wails + SQLite + Svelte 5 + TypeScript + `amaro`, sem novas dependências).

### Novos recursos da API na tela

| Recurso | O que faz |
|---|---|
| `luna.view({ id, title, render })` | registra uma tela/app completo na área principal (`main`), renderizado em DOM |
| `luna.sidebar({ id, title, view?, run? })` | adiciona um item na barra lateral (abre uma `view` registrada ou executa `run`) |
| `luna.openView(id)` / `luna.closeView()` | abre ou fecha a view ativa na área principal |
| `luna.modal({ title, render })` | abre um modal sobre a tela com `render(element, close)` |
| `luna.storage.get(key)` / `luna.storage.set(key, value)` | armazena valores JSON isolados por plugin no SQLite da Luna (prefixo `plugin-data:<id>:`, até 256 KB por valor e 1000 chaves por plugin, sem migração extra) |
| `luna.onEvent(event, handler)` | recebe eventos push enviados pelo programa em Go do próprio plugin (`{"event":"nome","data":{...}}` sem `id` no stdout) |
| `luna.sessions()` | lista todas as sessões conhecidas (`id`, `title`, `folder`, `status`), incluindo arquivadas |
| `luna.actions` | ações estruturadas: `rename(id, title)`, `cancel(id)`, `respond(id, requestId, optionId)` |

### Proteção leve da marca (nome e logo)

Tudo na Luna pode ser modificado por plugins e temas, **exceto o nome "Luna" e a logo**. Além da regra explícita no guia `@luna-plugin`, a tela aplica uma verificação leve pós-tema/reload em `[data-luna="logo"]` e `[data-luna="brand-name"]`: se algum tema ou script esconder ou zerar a opacidade desses elementos, a visibilidade padrão é restaurada.

### Etapa 6: protocolo stdio NDJSON para agentes

**Status: aprovado em 2026-12-26 e implementado.** Reaproveita o modelo de subprocesso de `plugingo.go` (sem CGO e sem plugins nativos `.so` do Go):

- **Hooks de prompt**: plugins com `"hooks": ["prompt"]` e programa Go respondem ao método `prompt.hook` (`{ stage: "system"|"send", sessionId, agentId, text }` → `{ text }`), timeout de 2 s por plugin e orçamento total de 3 s; falha ou lentidão é ignorada.
- **Tools**: plugins declaram `"tools": [{ "name", "description", "inputSchema" }]` e respondem `tool.call` (`{ name, arguments, sessionId }`). São expostas ao agente nativo como `plugin__<pluginId>__<toolName>` (com `RequiresApproval: true`, truncamento em 100 KB e bloqueio no gate de planejamento) e às CLIs externas ACP via servidor MCP HTTP local `luna-plugins`.
- **Drivers externos**: plugins declaram `"drivers": [{ "id", "name", "mode": "acp" }]`. `driver.open` (recebe `attachmentDir`, `planAutoImplement`, `browser`, `question`), `driver.options`, `driver.commands`, `driver.set_option`, `driver.cancel`, `driver.respond` e `driver.stop` são RPCs com propagação de `context.Context`; `driver.prompt` é notificação sem timeout de 30 s (o turno termina em `driver.event` `turn_end`). A fila de escrita do stdin tem teto de 1024 mensagens pendentes. Eventos chegam como `{"event":"driver.event","data":{"conversationId":"...","kind":"text|tool|permission|turn_end",...}}`.
- **Exemplo completo**: `examples/plugins/showcase/` exercita `view`, `sidebar`, `modal`, `storage`, `onEvent`, `hooks`, `tools` e `driver`.
