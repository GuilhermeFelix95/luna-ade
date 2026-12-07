# Plano de melhorias da Luna Desktop

Status: implementação autorizada e concluída nesta etapa.

## 1. Tela Novo workspace

Direção aprovada: proposta A, “Console compacto”, inspirada na densidade técnica do Herdr e adaptada à identidade Luna. Mockup: [a.png](mockups/luna-proximas/herdr/a.png).

- Marca na sidebar: lua e nome “Luna”, sem “Desktop”.
- Navegação de sessões e projetos permanece na sidebar. Configurações fica ancorada no rodapé da sidebar.
- Conteúdo de novo workspace usa cabeçalho curto e uma linha compacta de contexto: pasta/projeto, agente e permissões.
- Composer fica ancorado ao rodapé da área de conteúdo, com altura fixa e menor que a atual. Remover “Importar sessão” e a dica Ctrl+L desta tela.
- Usar os ícones Lucide existentes no produto com tamanho e traço consistentes; não desenhar ícones com caracteres de texto.
- Host local é selecionado implicitamente quando só existe o computador local. Mostrar escolha de host quando existirem destinos alternativos. Preservar host local, SSH e conexões privadas existentes.
- Janela estreita reorganiza os controles sem esconder ações; nomes extensos truncam com acesso ao valor completo.

Estados aprovados: pasta ausente ou selecionada; provedores disponíveis/indisponíveis; carregando; falha com nova tentativa; host local e host remoto; janela estreita; foco por teclado; dados que mudam durante a tela.

## 2. Configurações

Direção aprovada como ponto de partida: navegação única com busca no topo e grupos Geral, Aparência, Agentes, Ambiente, Ferramentas e Avançado. Mockup de referência: [settings.png](mockups/luna-proximas/settings.png).

- Geral: idioma, notificações e atualizações.
- Aparência: tema, tipografia, densidade e organização das barras laterais.
- Agentes: provedores, perfis e uso.
- Ambiente: projetos, workspaces, terminal, editor e arquivos.
- Ferramentas: plugins, skills, CLI e voz.
- Avançado: conexões/hosts, servidor, permissões, diagnóstico e sobre.
- Manter todas as opções atuais e contribuições de plugins. A reorganização é de navegação; não remove capacidades.
- Busca filtra nomes de seções e oferece estado vazio com ação para limpar o termo.
- Mudanças mostram salvamento e resultado sem deslocar linhas; erros aparecem na opção correspondente.

Estados aprovados: busca com resultados/sem resultados; opção salvando ou com erro; conexão local/remota; janela estreita; foco por teclado; dados alterados por outra origem.

## 3. Animações nas barras laterais

Planejar transições suaves ao abrir/fechar abas ou painéis nas barras esquerda e direita. Animar largura e opacidade do conteúdo com entrada/saída coordenadas; manter a área central estável e evitar que o texto ou os controles saltem durante a transição. Fechar deve ser mais rápido que abrir. Respeitar preferência de movimento reduzido, que usa transição mínima ou nenhuma. Duração e curvas devem seguir os tokens de movimento do projeto, a confirmar na implementação.

## Limites

A implementação desta etapa está autorizada e concluída; o documento registra o escopo e as limitações. A infraestrutura de host local continua necessária para executar agentes, terminais e workspaces. O seletor pode ser ocultado quando só houver o host local; conexões SSH e privadas permanecem disponíveis. Mockups são referências de estrutura, não lista fixa de provedores/dados.
