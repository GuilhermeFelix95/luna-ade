# Print inline no chat

Status: mockup aprovado; implementado, aguardando validação no app. Mockup: [chat-inline-screenshot](mockups/chat-inline-screenshot.html).
Escopo: desktop e web, layout não compacto. Validar primeiro no Windows desktop. Mobile e layout compacto ficam fora.

## O que muda

Hoje o paste funciona (`composer/input/input.tsx`, `collectImageFilesFromClipboardData`) e a mensagem enviada mostra as imagens num bloco separado (`components/message.tsx`, `images[]`). A imagem não fica na posição onde foi colada.

O paste insere `[Image #N]` no cursor; a mensagem enviada troca cada marcador válido por um card horizontal no ponto correspondente.

## Decisões

- **Posição = marcador no texto.** O texto da mensagem guarda `[Image #N]`; `images[]` não muda. Sem alteração no protocolo, daemons e apps antigos continuam funcionando (veem só o texto e o bloco de imagens). O agente também recebe o marcador e sabe qual imagem é qual.
- **Composer:** o campo é texto simples (`EditingTextInput`), com marcador literal. Acima dele, a tray apresenta cards horizontais com miniatura, nome e dimensões quando disponíveis e botão de remoção, em linhas com wrap.
- **Mensagem enviada:** cada marcador válido vira um card de bloco clicável, com miniatura de 56px, nome e dimensões quando disponíveis, que abre `AttachmentLightbox`. O parágrafo é segmentado em trechos de texto e cards: `View` dentro de `Text` quebra a disposição no React Native.
- **Sem duplicação:** a fileira acima do texto contém apenas imagens sem marcador válido. Imagens referenciadas aparecem nos cards, inclusive quando o marcador é repetido.
- **Preview:** enquanto carrega, mostrar placeholder; em falha, mostrar placeholder com ícone de imagem quebrada e nome quando disponível. Reutilizar a infraestrutura de preview existente.

## Regras

1. `N` é a posição da imagem em `images[]`, a partir de 1, estável durante a edição do rascunho.
2. Paste de várias imagens insere os marcadores em sequência, separados por espaço.
3. Remover a miniatura remove o marcador e renumera os seguintes (`renumberMarkersAfterRemoval`), para o número sempre bater com a posição em `images[]`. Apagar o marcador à mão não remove o anexo: a imagem continua no bloco de anexos.
4. Marcador sem imagem correspondente (usuário digitou à mão) fica como texto puro.
5. Imagem sem marcador (mensagem antiga, outro cliente) continua no bloco atual.

## Estados

| Estado                              | Comportamento                                            |
| ----------------------------------- | -------------------------------------------------------- |
| Rascunho com marcador               | Marcador como texto; cards na tray de anexos com remoção |
| Enviada, imagem carregada           | Card no ponto do marcador, abre lightbox                 |
| Enviada, carregando ou indisponível | Card com placeholder; falha indica imagem quebrada       |
| Sem marcador                        | Bloco de imagens atual                                   |

## Textos

- Acessibilidade do card: usa `composer.attachments.openImage` existente.

## Fora do escopo

Anotar/desenhar sobre o print, mobile, editor rico no composer.

## Testes

Teste de unidade do parser que divide o texto em trechos e marcadores e do ajuste de marcadores ao remover anexo. Adicionado ao conjunto de testes existente de `composer/attachments`.
