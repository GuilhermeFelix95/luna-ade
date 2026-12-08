# Print inline no chat

Status: mockup aprovado; implementado, aguardando validação no app. Mockup: [chat-inline-screenshot](mockups/chat-inline-screenshot.html).
Escopo: desktop e web, layout não compacto. Validar primeiro no Windows desktop. Mobile e layout compacto ficam fora.

## O que muda

Hoje o paste funciona (`composer/input/input.tsx`, `collectImageFilesFromClipboardData`) e a mensagem enviada mostra as imagens num bloco separado (`components/message.tsx`, `images[]`). A imagem não fica na posição onde foi colada.

Passa a valer: o paste insere o marcador `[Image #N]` no cursor; a mensagem enviada troca cada marcador por um chip de texto clicável, na posição do texto.

## Decisões

- **Posição = marcador no texto.** O texto da mensagem guarda `[Image #N]`; `images[]` não muda. Sem alteração no protocolo, daemons e apps antigos continuam funcionando (veem só o texto e o bloco de imagens). O agente também recebe o marcador e sabe qual imagem é qual.
- **Composer:** o campo é texto simples (`EditingTextInput`), então não há chip dentro do texto. O marcador fica como texto e as miniaturas numeradas ficam na linha de anexos.
- **Mensagem enviada:** o marcador vira um chip de texto inline ("Imagem N", sublinhado, clicável) que abre `AttachmentLightbox`. A miniatura no chip ficou de fora: o texto da mensagem é um `Text` do React Native e uma `View` dentro dele quebra a quebra de linha. As miniaturas continuam no bloco de imagens acima do texto.

## Regras

1. `N` é a posição da imagem em `images[]`, a partir de 1, estável durante a edição do rascunho.
2. Paste de várias imagens insere os marcadores em sequência, separados por espaço.
3. Remover a miniatura remove o marcador e renumera os seguintes (`renumberMarkersAfterRemoval`), para o número sempre bater com a posição em `images[]`. Apagar o marcador à mão não remove o anexo: a imagem continua no bloco de anexos.
4. Marcador sem imagem correspondente (usuário digitou à mão) fica como texto puro.
5. Imagem sem marcador (mensagem antiga, outro cliente) continua no bloco atual.

## Estados

| Estado                              | Comportamento                                                                                                      |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Rascunho com marcador               | Marcador como texto; as miniaturas ficam na linha de anexos (sem número e sem destaque no hover: não implementado) |
| Enviada, imagem carregada           | Chip de texto, abre lightbox                                                                                       |
| Enviada, carregando ou indisponível | Chip de texto sem ação, cor atenuada                                                                               |
| Sem marcador                        | Bloco de imagens atual                                                                                             |

## Textos

- Chip: "Imagem {n}" (`composer.attachments.inlineImage`, nos 9 idiomas).
- Acessibilidade do chip: usa `composer.attachments.openImage` existente.

## Fora do escopo

Anotar/desenhar sobre o print, mobile, editor rico no composer.

## Testes

Teste de unidade do parser que divide o texto em trechos e marcadores e do ajuste de marcadores ao remover anexo. Adicionado ao conjunto de testes existente de `composer/attachments`.
