# Conector pessoal do Muse

## Escopo autorizado

O Muse controla tarefas, agentes, permissões e workspaces pelas rotas existentes do conector. A ampliação inclui arquivos, terminais, agendamentos e configurações operacionais do daemon. Usa os contratos existentes do SDK, sem alterar o protocolo WebSocket nem o fluxo de orquestração.

## API

Decisão de segurança de 2026-12-07: bloquear exposição direta de ambiente e credenciais, preservando agentes e terminais locais. Não implementar VM nesta entrega. Esta proteção não isola comandos nem impede que saídas de agentes/terminais contenham valores lidos por eles.

- Todas as operações exigem conector ativo e Bearer Token pessoal; somente o OpenAPI é público quando ativo.
- `GET /api/muse-connector/operations` descobre nomes, descrições e JSON Schemas.
- `POST /api/muse-connector/operations/{operation}` executa uma operação explicitamente registrada. Não aceita nomes arbitrários de métodos ou mensagens do daemon.
- Arquivos: listar diretório, ler conteúdo em base64 com limite de 1 MiB, escrever com `expectedModifiedAt`/`expectedRevision`, criar, renomear, duplicar e excluir entradas. Reutilizar a proteção existente contra acesso ao estado privado do daemon.
- Aplicar política própria do conector a caminhos lexicais e canônicos (incluindo symlinks/junctions): negar `.env` e variantes, arquivos conhecidos de credenciais/chaves/perfis de shell e diretórios de credenciais. Ocultar essas entradas na listagem e negar também destinos de criação/renomeação protegidos. Isto não detecta segredos embutidos em arquivos comuns.
- Terminais: listar, criar com `workspaceId` e `cwd`, capturar saída, escrever texto, renomear e encerrar. Escrita confirma envio; não representa término de um comando. Captura posterior permite acompanhar o resultado.
- Agendamentos: listar, criar, inspecionar, logs, atualizar, pausar, retomar, executar uma vez e excluir. Reutilizar schemas de cron, timezone e alvo existentes.
- Configurações: ler e alterar `autoArchiveAfterMerge`, `enableTerminalAgentHooks`, `idleRuntimeCleanup`, `resumeOnStartup`, `resumePrompt` e `appendSystemPrompt`. Outros campos retornam erro; credenciais, env e configuração bruta não são expostos. Expansões de configuração exigem contrato próprio.
- Erros: 400 para payload inválido, 404 para operação desconhecida, 403 desativado ou arquivo privado bloqueado, 401 credencial inválida, 409 conflito de arquivo, 502 falha de operação, 503 conexão local indisponível. Erros operacionais não podem virar sucesso.

## Tailscale e dados

O Funnel aponta para um servidor HTTP loopback exclusivo, montado somente com as rotas públicas do conector. Não publicar a porta do daemon principal. A descoberta de autorização Funnel usa um alvo temporário que responde apenas 404. Fechar ambos os servidores na desativação/falha/shutdown correspondente.

Somente Tailscale Funnel pode ser iniciado pelo conector. Cloudflare não é fallback. Preservar plugins de túnel usados por outras funcionalidades. A URL HTTPS depende do nome DNS e da porta alocada pelo Tailscale; copiar a URL retornada, sem reconstruí-la. Desativar fecha a exposição. Estado e token ficam em `LUNA_HOME/muse-connector.json`; não publicar credenciais no repositório.

## Interface existente

Preservar o modal e suas ações atuais; esta entrega conclui o comportamento já implementado, sem novo layout. Estados: carregando, desativado, ativado, Tailscale ausente, login pendente, Funnel não autorizado, conectando, online e erro com nova tentativa. Cada ação deve mostrar progresso e falha no modal. Navegação da interface é envio de comando ao desktop; não confirma que a tela terminou de renderizar.

## Limites e validação

O conector cobre os domínios acima, não toda função interna da Luna. `/orchestrator` cria um agente com instruções de coordenação; não implementa o futuro fluxo de plano revisável. Validar API com HTTP real e SDK conectado a daemon isolado, arquivos temporários, terminal real e ciclo de agendamento; verificar bloqueio de segredos, payloads inválidos, token e Cloudflare. A conexão final na conta Muse requer validação autenticada nessa conta; não presumir importação automática ou nomes de telas não verificados.
