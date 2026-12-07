# Interface e estados

> O visual e o layout foram substituídos por [ui-redesign.md](ui-redesign.md). Comportamento e estados abaixo continuam valendo.

## Fonte visual

- Brief: [DESIGN.md](../DESIGN.md).
- Guia e tokens existentes: `docs/design.md` e `apps/ui/src/styles/theme.ts`.
- Mockup aprovado: [index.html](mockups/luna-desktop/index.html) com capturas de cada tela.
- Reutilizar componentes e tokens atuais. A paleta AMOLED corresponde a `darkPureBlackTheme` e é o padrão; manter tema claro e tema do sistema como as três opções internas.

## Idioma e plataforma

- Desktop apenas.
- Português brasileiro como idioma padrão; preservar os outros idiomas disponíveis.
- Considerar janela desktop compacta, teclado, foco visível e estados sem daemon.

## Área de trabalho

**Objetivo:** acompanhar uma sessão, orientar o agente e revisar o resultado. A sidebar mantém sessões e pastas/workspaces. Nesta etapa, a execução coordenada mantém seu fluxo e apresentação atuais; o painel novo de plano revisável fica adiado.

**Escopo desta etapa:** preservar a capacidade atual de orquestração e os subagentes nativos dos provedores. O fluxo novo de apresentar, editar e aprovar um plano antes da execução foi adiado para uma etapa posterior. O bloco de configuração da orquestração sai do onboarding e permanece em Configurações.

**Estados:** primeira execução sem sessão; carregando/atualizando; busca sem resultado; lista extensa e nomes truncados com detalhe acessível; daemon desconectado; falha de carga; tarefa ativa; aguardando aprovação/permissão; concluída; pausada; execução com erro; alteração feita por outro cliente. Em falha, oferecer nova tentativa ou saída clara. Não representar erro como pausa voluntária. Os estados de plano e etapa pertencem à futura spec do novo fluxo.

## Provedores

**Objetivo:** encontrar, conectar e configurar provedores.

**Estrutura aprovada:** grade de cartões; cada cartão mostra identidade, resumo, status e ação pertinente. Reusar `ProviderGlyph`, definições e estados derivados do snapshot/instalação. Não fixar a lista nem os estados de exemplo do mockup.

**Estados:** conectado; instalado e aguardando autenticação; disponível; desativado; indisponível; carregando; falha individual; nenhum provedor; busca sem resultado; instalação/configuração em andamento, sucesso ou erro. A ação em andamento não deve deslocar o cartão. A falha fica no cartão afetado.

## Onboarding

**Estrutura aprovada:** uma etapa de provedor, que pode ser configurada ou pulada, com CTA final “Abrir uma pasta”. O onboarding não lista projetos, não coleta diretórios e não configura ferramentas/skills/CLI de orquestração. Aparência fica disponível em Configurações.

**Estados:** primeira execução; provedor conectado/selecionado; configuração pulada; erro de conexão com nova tentativa; retorno de usuário, que segue direto para a área de trabalho.

## Acessibilidade e interação

- Todos os controles devem ser operáveis por teclado e expor foco visível.
- Hover é mais discreto que seleção; desabilitado e carregando mantêm o tamanho do controle.
- Texto longo deve truncar em listas e permanecer acessível no detalhe.
- Estados de tela inteira (vazio, offline, falha de carga) têm ação de recuperação. Falhas de um item aparecem junto ao item.

## Fora do mockup

- Cores de acento diferentes da paleta existente.
- Tema claro detalhado; o mockup mostra apenas AMOLED.
- Layout mobile ou web standalone.

## Próximas melhorias planejadas

A direção aprovada para a tela Novo workspace e Configurações, os estados, o comportamento do host e as animações estão em [luna-next-improvements.md](luna-next-improvements.md). O mockup A final está em `mockups/luna-proximas/herdr/a.png`. Planejamento aprovado; implementação ainda não autorizada.
