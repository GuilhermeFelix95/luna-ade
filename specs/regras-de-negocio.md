# Regras de negócio

## Projetos

1. Um projeto é qualquer pasta. A Luna não roda `git init`. Só cria commit nela no primeiro, para isolar numa cópia, e quando o usuário confirma ([ui.md](ui.md#primeiro-commit-para-isolar)).
2. Não há aviso de confiança (ver [Fluxo simples](#fluxo-simples-aprovado-em-2026-12-24)).

## Sessões

3. Por padrão o agente trabalha na própria pasta do projeto. Com "Isolar numa cópia", a sessão tem branch `luna/<slug>-<id curto>` e worktree próprios, criados a partir do `HEAD` atual.
4. Na cópia isolada, alterações não commitadas da pasta não vão junto; a UI avisa.
5. Status: `starting`, `running`, `waiting_approval`, `idle`, `exited`, `error`.
6. **Parar**: numa conversa cancela o turno e o agente continua aberto; a fila de mensagens segue. Numa sessão de terminal não há botão: interrompe-se pela própria CLI. Os arquivos são mantidos. **Arquivar** esconde a sessão. **Excluir** remove o que a Luna criou para ela (worktree e branch, ou o retrato); nunca a pasta do projeto.
7. Excluir sessão com alterações não commitadas ou commits não enviados exige confirmação que diga o que será perdido.
8. Ao fechar o app, os processos são encerrados (grupo de processos inteiro). Ao encerrar um agente de conversa, ou uma consulta de login ou de uso que passou do tempo, a Luna também encerra o que foi aberto fora do grupo (o `opencode-cli` abre um servidor em sessão própria), achado pelo parentesco enquanto o agente está vivo; nunca um processo que a Luna não iniciou. Se o agente cai sozinho, o que ele abriu fora do grupo não é alcançado. Sessões reabrem como `exited` e podem ser retomadas se o agente suportar. No terminal, **Reiniciar** (também depois de fechar o app) volta na conversa da sessão ([api.md](api.md#sessões-no-terminal)). Sem conversa salva, a CLI abre uma nova.

Um projeto só pode ser removido da Luna depois que todas as suas sessões, inclusive as arquivadas, forem excluídas. Só uma instância da Luna roda por vez.

## Permissões

9. Sessões ACP começam no modo do agente que pede permissão (no Claude, `default`, mesmo que o padrão dele seja outro). A Luna nunca seleciona sozinha um modo sem aprovações. Regras de permissão já escritas nas configurações do Claude continuam valendo.
10. Cada `session/request_permission` mostra a ação, o alvo e as opções do próprio agente. Sem resposta, o agente fica esperando; nada é aprovado por tempo.
11. Parar ou cancelar responde as aprovações pendentes como canceladas.
12. A Luna só controla o que o agente submete a ela. Quais ações pedem permissão depende do agente e do modo dele; no terminal, as permissões são inteiramente da CLI.

### Modos de permissão (M6)

Valem para toda CLI ou agente da Luna, inclusive os que vierem depois; substituem a última frase sobre o modo na regra 9. Cada sessão tem um modo, escolhido pelo usuário na criação: **Pedir permissão** (padrão) ou **Permitir tudo**. A Luna nunca escolhe "Permitir tudo" sozinha, e uma CLI em que o modo pedido não possa ser garantido não abre.

| Agente | Pedir permissão | Permitir tudo |
|---|---|---|
| Claude (conversa) | modo `default` | modo `bypassPermissions` |
| Claude (terminal) | `--permission-mode default` | `--dangerously-skip-permissions` |
| Codex (conversa) | modo `read-only`: leitura roda direto; editar arquivo pede aprovação; comando que escreve é barrado pelo sandbox, a menos que o Codex peça aprovação | modo `agent-full-access` |
| OpenCode (conversa) | regras `ask` injetadas pela Luna, ignorando a configuração do projeto | regras `allow` |

- Codex: usa o login já feito com `codex login`; a Luna não lê nem guarda essa credencial.
- O pedido de aprovação sempre mostra o comando ou os arquivos afetados.
- "Permitir sempre" é uma regra do próprio Codex e, para comandos, pode valer além da sessão.
- OpenCode: usa as credenciais do próprio `opencode auth login`.
- OpenCode em "Pedir permissão": ler, listar e buscar rodam direto; ler arquivos `.env` e todo o resto pedem aprovação. As regras entram por `OPENCODE_CONFIG_CONTENT`, acima das configurações global e do projeto; uma configuração gerenciada pelo sistema (`/etc/opencode`) ainda vale mais.
- Limite conhecido: um agente que o usuário definiu na configuração global **com permissões próprias** mantém as dele, mesmo em "Pedir permissão"; chamá-lo como subagente ainda pede aprovação.

## Autenticação

13. A Luna não oferece login do claude.ai, não lê, guarda nem repassa tokens de assinatura.
14. A conversa ACP do Claude usa o `claude` instalado, com o login que o próprio usuário fez nele. A Luna remove `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN` e `CLAUDE_CODE_OAUTH_TOKEN` do ambiente do adaptador e não guarda chave nenhuma.
15. Risco aceito pelo usuário (2026-12-24), inclusive no lançamento: a página de termos da Anthropic restringe apps de terceiros a usarem a assinatura; a conta de quem usar pode ser limitada. Cada usuário assume esse risco, e o README avisa.
16. A Luna não modifica o binário do Claude Code nem desativa seus métodos de login, e não paga, revende ou intermedeia o uso.
17. Nome e logo "Claude Code" / "Anthropic" não fazem parte da marca da Luna; o texto pode dizer que ela roda o Claude Code.
18. Antes de publicar: revisar os [termos](https://code.claude.com/docs/en/legal-and-compliance) e os Termos Comerciais da Anthropic.

### Conexões

- A Luna só pergunta a cada CLI se há login (`claude auth status`, `codex login status`, `opencode auth list`, `agy login --status`); do `claude` lê apenas o campo `loggedIn`. Nunca abre as credenciais.
- O terminal das Configurações só roda `codex login`, `opencode auth login` ou `agy login`, um por vez, na pasta pessoal; fecha junto com a tela. Não existe login do Claude ali (regra 13).

## Diffs

19. O diff compara o worktree com o `base_commit`, incluindo arquivos novos e removidos.
20. **Aceitar** marca o arquivo para o commit (stage).
21. **Rejeitar** volta o arquivo ao estado do `base_commit`. Exige confirmação e salva antes um backup em `backups/`.
22. Arquivo alterado depois de aceito volta a "pendente".
- "Aceito" é decisão do usuário guardada pela Luna; `git add` ou commit feito pelo agente não aceita nada.
- Aceitar e rejeitar valem para o conteúdo mostrado na tela: se o arquivo mudou, a ação é recusada (`file_changed`).
- A UI só age sobre caminhos presentes na lista de alterações; a Luna não segue links para fora do worktree.
- Rejeitar é recusado (`unsupported_file`) se o caminho virou pasta ou está bloqueado por um arquivo, para nada ser apagado sem backup.
- Arquivos ignorados pelo git não aparecem. Renomeação aparece como removido + novo.
- Diff e restauração exigem projeto com confiança, pois o git pode executar filtros e hooks do repositório.
- Diff mostrado até 512 KB e 3000 linhas; acima disso, aviso para abrir no editor.
- Editor externo: o escolhido em Configurações ou o primeiro achado entre `code`, `codium`, `zed`, `gnome-text-editor`, `gedit`, `kate`.

## Git e PR

23. Commit inclui só arquivos aceitos.
24. Push e PR só por ação do usuário, com confirmação mostrando remoto e branch. Nunca `--force`.
25. PR usa o `gh` já autenticado; sem ele, o botão fica desabilitado com o motivo.
- Commit leva o conteúdo atual dos arquivos aceitos e nada mais, mesmo que o agente tenha feito `git add` de outros. Rejeitar uma mudança já commitada permite commitar o desfazer.
- Commit exige o worktree na branch da sessão e autor do git configurado. Hooks do repositório rodam como num commit manual (o projeto precisa de confiança); se o `core.hooksPath` apontar para arquivos versionados, uma edição do agente neles roda no commit: revise antes.
- Remoto: `origin`, ou o único que houver. A confirmação do push mostra branch, destino (sem credenciais), os commits enviados e os arquivos commitados que o usuário não aceitou. Se a branch ou o destino mudarem depois de exibidos, o push é recusado.
- PR só depois do push da ponta da branch; a base é a branch padrão do repositório.
- A Luna não lê o token do `gh`: verifica o login com `gh auth token` e descarta a saída.
26. A Luna não faz merge no MVP.

## Fluxo simples (aprovado em 2026-12-24)

Substitui as regras 1, 2 e a parte de worktree obrigatório da regra 3.

- Um projeto é qualquer pasta. A Luna não roda `git init`. Só cria commit nela no primeiro, para isolar numa cópia, e quando o usuário confirma ([ui.md](ui.md#primeiro-commit-para-isolar)).
- Não há aviso de confiança. Consequência aceita pelo usuário (2026-12-24): hooks e configurações de um repositório de terceiros podem executar comandos sem aviso.
- Por padrão o agente edita a própria pasta. Para o diff e o desfazer, a Luna guarda um retrato dela num repositório git próprio, fora da pasta, respeitando o `.gitignore`. Aceitar atualiza o retrato daquele arquivo; rejeitar restaura, com backup.
- "Isolar numa cópia" mantém o worktree e a branch atuais; exige git com commit. Commit, push e PR só existem nela.
- Várias sessões podem trabalhar na mesma pasta ao mesmo tempo, por decisão do usuário.
- "Isolar" só vale quando a pasta aberta é a raiz do repositório.
- Acima de 20 mil arquivos ou 500 MB (sem contar ignorados), ou se o git não conseguir ler a pasta, a sessão é criada sem diff e sem desfazer.
- O retrato é da pasta inteira: mudanças feitas por você ou por outra sessão também aparecem. Repositórios dentro da pasta não são revisados arquivo a arquivo.

## Troca de modelo ou provedor no meio da conversa (aprovado em 2026-12-24)

- A próxima mensagem abre uma conversa nova no agente escolhido, com um recorte do histórico que a Luna guarda: pedido original, mensagens recentes e ferramentas usadas, até cerca de 16 mil tokens. Conversa curta vai inteira. A mensagem nova nunca é cortada.
- Nenhum modelo é chamado para resumir e o agente anterior não é usado, então funciona sem cota nele.
- Raciocínio e saída bruta de ferramentas não vão. O que ficou de fora não pode ser buscado pelo agente.
- O recorte não aparece na conversa. Effort troca sem recorte.


## Antigravity

- Usa a conta Google do próprio `agy login`; a Luna não lê nem repassa o token e remove `GEMINI_API_KEY` e `GOOGLE_API_KEY` do ambiente do agente.
- A Luna roda o `agy` sem modificar. Os termos do Antigravity proíbem usar as credenciais dele fora do runtime oficial.
- "Pedir permissão" usa o modo `default` do agente; as regras `allow` do `settings.json` do `agy` continuam valendo.

## Modelos do OpenCode

A Luna mostra só os provedores declarados em `provider` no `opencode.json` (ou `.jsonc`) global do usuário. Sem nenhum declarado, ou se o usuário já usa `enabled_providers`, mostra o que o OpenCode oferecer. A Luna lê apenas os nomes dos provedores.

## Atualização do Claude Code e do Codex

- Ao abrir, a Luna consulta `registry.npmjs.org` (só o nome do pacote). É a única conexão que ela faz por conta própria.
- Nada é instalado sem o clique em "Atualizar". O atualizador é o do próprio programa (`claude update`, `codex update`), com limite de 5 minutos.
- O atualizador roda com a pasta do programa no início do `PATH`; instalado por npm, atualiza no mesmo prefixo (`npm_config_prefix`), nunca na pasta do sistema.
- Depois de atualizar, a conversa em andamento é retomada no programa novo na próxima mensagem.

## Plugins

- Um plugin ligado tem o mesmo poder que o usuário: as regras sobre aprovação e sobre o que a UI executa não o limitam (decisão do usuário, 2026-12-24).
- Chega desligado, ligar pede confirmação, nada vem de dentro do projeto e `--no-plugins` abre sem eles. Ver [plugins.md](plugins.md).

## Sessão sem projeto (aprovado em 2026-12-24)

- Cada uma tem uma pasta vazia própria na pasta de dados da Luna, criada com a sessão. Excluir a sessão apaga a pasta; é o único caso em que a Luna apaga arquivos em que o agente trabalhou.
- Não há cópia isolada (worktree). Diff e desfazer funcionam como numa pasta sem git.
- A Luna só apaga a pasta que ela mesma criou, conferida dentro da pasta de dados.

## Agente adiantado (aprovado em 2026-12-24)

- O agente inicia ao abrir a sessão nova (projeto e CLI escolhidos) ou uma conversa antiga, sem nada visível. Ele roda na pasta da sessão, com os hooks e MCPs do projeto, antes de o usuário enviar.
- Agente ocioso é encerrado (2 min; 30 min se não retoma). O que ele deixou rodando, como um servidor de desenvolvimento, encerra junto.

## Agente próprio e provedores de API — implementação em andamento

O agente Luna usa chaves fornecidas pelo usuário, guardadas no cofre do sistema ou temporariamente em memória se o cofre estiver indisponível. Essa é uma exceção aprovada à regra anterior sobre a Luna não guardar credenciais. Provedores nativos previstos: OpenAI, Anthropic e Google, além de endpoints compatíveis com OpenAI. Editar arquivos e executar comandos requerem aprovação, exceto no modo **Permitir tudo** escolhido para a sessão. O diretório de trabalho não é um sandbox para comandos.
