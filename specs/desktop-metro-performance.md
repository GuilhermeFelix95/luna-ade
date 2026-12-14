# Metro no desktop em desenvolvimento

O Metro deve ignorar o estado local em `packages/desktop/.dev` durante a
indexação inicial e o monitoramento de mudanças. O desktop mantém o daemon,
os dados de usuário e os arquivos temporários nessa pasta. Edições de código
continuam observáveis. A regra cobre caminhos absolutos e relativos à raiz
monitorada, com os dois separadores.

Executar `node --test apps/ui/metro.config.test.cjs`. Para validar o efeito,
comparar eventos do observador do Metro com 300 arquivos JSON temporários
em uma réplica de `.dev/luna-home/terminal-worker` e uma edição em `source.ts`.
Esperam-se zero eventos dos JSON e a detecção da edição. Esse teste não mede
a latência do renderer nem o consumo em repouso da sessão existente.
