# Chave de API do Muse

Permite usar o provedor Muse só com uma chave de API, sem `muse login`.

## Contrato

- A chave é a variável `META_API_KEY` do Muse. O Luna a guarda em `providers.muse.env.META_API_KEY` do `config.json` do daemon, em texto, como qualquer `env` de provedor. Não há cofre de segredos no projeto.
- Salvar escreve a chave com `patchConfig`, que mescla o `env` e preserva as outras variáveis.
- Remover grava a chave vazia. O patch não apaga chaves, e o plugin e o Muse tratam valor vazio como sem chave (`hasApiKey` usa `trim()`; `muse serve` responde `loggedOut`).
- O valor nunca volta para a tela. A UI só sabe se a chave está definida e não vazia.
- Uma chave recusada pelo Muse aparece no alerta de erro que a página do provedor já mostra no topo. Não há estado próprio para isso.

## UI

Seção "Chave de API", na página do provedor `muse`, logo depois de "Instalação". Não aparece em outros provedores.

| Estado          | Conteúdo                                                                                                                                                            |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sem chave       | Linha com título, dica ("Alternativa a `muse login`. A chave fica no config.json do daemon, em META_API_KEY.") e campo mascarado "Cole a chave" com o botão Salvar. |
| Configurada     | Título "Chave configurada", dica "META_API_KEY definida. O valor não é exibido." e os botões Substituir e Remover.                                                  |
| Substituindo    | O campo mascarado e Salvar voltam, com Cancelar.                                                                                                                    |
| Salvando        | Botão em carregamento.                                                                                                                                              |
| Falha ao salvar | Mensagem de erro na linha, com o texto do daemon.                                                                                                                   |

Salvar com o campo vazio não faz nada e mostra "Cole a chave".

## Textos

Chaves em `settings.providers.apiKey.*` nos 9 idiomas: `title`, `hint`, `placeholder`, `save`, `replace`, `remove`, `cancel`, `configured`, `configuredHint`, `empty`, `saveFailed`.

## Testes

- Lógica pura (`muse-api-key.ts`): detectar chave configurada, montar o patch de salvar e de remover.
- Componente: a chave não é exibida; Salvar chama o patch; Remover grava vazio.
