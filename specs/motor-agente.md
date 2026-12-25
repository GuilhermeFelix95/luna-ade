# Motor próprio de agente

Status: planejamento aprovado; implementação em andamento. Os comportamentos abaixo são requisitos, não uma declaração de que já existem.

## Arquitetura e provedores

Motor independente das CLIs, integrado aos contratos de sessão da Luna. Adaptadores para OpenAI, Anthropic e Google nativos e endpoints compatíveis com OpenAI; suportar servidor local e exigir HTTPS para endpoints remotos. Compatibilidade de ferramentas e imagens depende do modelo e do protocolo.

## Credenciais e dados

A chave é armazenada no cofre do sistema operacional. Se indisponível, fica somente em memória durante a sessão. Não gravar em SQLite, logs, histórico, prompts nem devolver a chave à interface. Ao integrar, atualizar as regras atuais que proíbem guardar segredos para documentar esta exceção explícita.

## Sessões e ferramentas

Streaming, cancelamento, retomada, arquivos e busca, edição, comandos, planejamento, perguntas, imagens, MCP e navegador. Pedir permissão para edição e comandos; permitir tudo é opção explícita por sessão. Subagentes podem ser delegados automaticamente, com concorrência configurável, mesma política de permissões e coordenação de edições em arquivos compartilhados.

## Uso e limites

Exibir uso e custo quando conhecidos. Catálogo de preços datado com ajuste manual por modelo; limites opcionais de tokens e dinheiro compartilhados por agente e subagentes. Não iniciar chamadas com limite monetário quando preço não for confiável. Um limite estimado não garante impedir ultrapassagem durante chamada já iniciada.

## Interface

Mockup aprovado: configuração de provedores em seção própria, com tipo, nome, endpoint, modelo, chave, teste de conexão e limites. Apresentar falhas, ausência de cofre, estado de conexão e custos desconhecidos sem mostrar a chave armazenada. A interface usará os componentes e tokens da Luna.

## Verificação

Testar provedores com servidores simulados, cancelamento, retomada, restrições de endpoint, proteção de chaves, aprovações, concorrência, limites e integração de sessões. Validar cofre nos sistemas suportados; não alegar compatibilidade real de provedor ou modelo sem testes correspondentes.

## Servidores MCP do usuário

Cada perfil de provedor aceita até 8 servidores MCP (`mcpServers`): nome único (letra inicial; letras, números, `_` e `-`; até 32), transporte `http` (`url`: HTTPS, ou HTTP só em loopback) ou `stdio` (`command` e até 32 `args`, sem shell). Não há campo para credenciais ou cabeçalhos.

- A conexão é feita no primeiro turno com o perfil, reaproveitada nos seguintes e refeita quando a lista muda. O processo `stdio` roda na pasta da sessão, herda o ambiente da Luna e termina com a conversa.
- Falha ao conectar encerra o turno com o nome do servidor.
- As ferramentas aparecem como `mcp_<servidor>_<ferramenta>`; nomes que o provedor recusaria são omitidos; saída limitada a 100 mil bytes.
- Sempre pedem aprovação (salvo **Permitir tudo**) e ficam bloqueadas no Planejamento antes do plano.

Na tela, a seção **Servidores MCP** fica no formulário do provedor, antes de "Uso e limites": cada servidor tem nome, tipo (HTTP ou Comando), endereço ou comando com argumentos (um por linha) e **Remover**; **+ Adicionar servidor** desabilita com 8. Aviso: "O comando roda no seu computador com as suas permissões. Não coloque senhas ou chaves nestes campos."

## Modelos de cada chave

Um perfil vale para todos os modelos da API. **Modelo padrão** é opcional e preseleciona a sessão; preço cadastrado vale só para ele (nos demais o custo fica desconhecido, e um limite de gasto bloqueia a chamada).

- A lista vem de `GET /models` do provedor, com cache em memória de 10 minutos (30 s em caso de falha) e limpo ao salvar ou remover o perfil.
- Entram os modelos de texto que aceitam ferramentas: por `supported_parameters` e `output_modalities` quando a API informa; senão, pelo nome (exclui embeddings, áudio, imagem, vídeo e afins).
- Se a lista falhar, fica o modelo padrão. A escolha na sessão é `perfil:modelo`.
- Dados opacos do provedor (raciocínio, assinaturas) só voltam ao mesmo modelo que os gerou. `reasoning_content` é devolvido em APIs compatíveis, como exige o DeepSeek.
- **Testar** sem modelo padrão apenas lista os modelos, sem custo.
- Nenhum arquivo de configuração das CLIs é lido ou alterado.

## Effort, saída e respostas interrompidas

- **Effort:** aparece quando a API informa `reasoning_efforts` (tipos OpenAI e compatível); **Padrão** não envia nada. Anthropic e Google ainda não têm effort.
- **Limite de saída:** quando a API informa o do modelo, é enviado, até 32.768. Sem informação, Anthropic usa 8.192.
- **Cada chamada** pode durar até 10 minutos; cancelar é imediato.
- **Resposta cortada** no limite: é descartada e o agente é orientado a dividir o trabalho, até 2 vezes por turno. **Conexão encerrada** sem motivo: uma nova tentativa. Cada tentativa é uma chamada cobrada.

## Ferramentas

- `write_file` cria as pastas que faltam; arquivos novos seguem a permissão padrão do usuário (umask).
- `read_file` devolve até 2.000 linhas ou 50 KiB por vez (`offset`, `limit`), e informa onde continuar.
- `run_command` guarda o começo e o fim da saída (64 KiB cada) e informa quanto omitiu.
- `delegate_tasks` aceita até 8 tarefas por chamada (ou o limite de simultâneos, se maior); rodam 4 por vez por padrão (configurável de 1 a 16) e as demais aguardam.
- O confinamento das ferramentas de arquivo é a pasta da sessão, não uma subpasta pedida no texto. Comandos não são confinados.
