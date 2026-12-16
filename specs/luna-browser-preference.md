# Navegador da Luna como padrão

A opção "Usar navegador interno da Luna por padrão" (`daemon.tools.groups.browser`) controla duas coisas:

- Ativada: as ferramentas `browser_*` ficam disponíveis e o daemon acrescenta ao prompt de cada agente a instrução de usar o navegador da Luna no lugar de qualquer outro (`PREFER_LUNA_BROWSER_PROMPT` em `agent-manager.ts`).
- Desativada: as ferramentas internas de automa??o ficam desabilitadas. O daemon informa aos novos agentes que podem usar qualquer outra ferramenta de navega??o dispon?vel, conforme as permiss?es dela. A prefer?ncia n?o instala nem seleciona uma ferramenta externa.

A instrução vale para agentes iniciados depois da mudança. Agentes já em execução mantêm o prompt com que começaram.

Teste: `agent-manager.test.ts`, "agents are told to prefer Luna's browser only while its browser tools are on".
