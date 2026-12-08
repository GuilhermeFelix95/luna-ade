# Scripts de workspace

## Configuração e dados

Os scripts são declarados em `luna.json` no diretório do workspace. Cada entrada tem nome, tipo e comando; serviços podem declarar uma porta. O estado de execução pertence ao daemon e é associado ao ID do workspace e ao nome do script.

## Operações

- `workspace.script.list` retorna os scripts configurados e seus estados.
- `start_workspace_script` e `workspace.script.start` iniciam o comando em um terminal supervisionado pertencente ao workspace. A resposta inclui o terminal ou um erro.
- `workspace.script.stop` encerra o processo supervisionado e retorna o estado atualizado.
- As operações de túnel abrem e fecham a exposição de um serviço em execução por um provedor configurado; o encerramento do serviço encerra seu túnel.
- Alterações de execução são publicadas aos clientes inscritos; clientes sem inscrição não recebem a atualização. Mudanças em `luna.json` atualizam os descritores dos workspaces que compartilham o diretório.

## Regras

- Comandos e hooks de plugins seguem as permissões e os controles de automação existentes.
- Scripts de workspaces diferentes têm estados independentes, mesmo quando compartilham diretório.
- Falhas de configuração, execução, permissão e túnel retornam erros explícitos; nenhuma operação pode deixar processos ou terminais órfãos.
- A execução usa os ambientes e shells de ciclo de vida já adotados pelo daemon em cada plataforma.
