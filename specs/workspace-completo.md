# Workspace da Luna Desktop

O mockup apresenta a conversa no centro, a navegação por projeto à esquerda e um painel de ferramentas à direita. O cabeçalho mostra a sessão e o caminho do projeto. A faixa inferior mostra a conexão. O compositor mantém modelo e envio juntos.

A navegação destaca uma sessão por vez. O painel direito reúne terminal, arquivos e navegador em abas. Em janelas estreitas, a navegação fica recolhível e o painel de ferramentas passa para baixo do chat no menor tamanho. O protótipo simula troca de sessão, troca de ferramenta, envio e recolhimento.

A implementação deve preservar o estado das abas ao recolher o painel. A abertura de navegador pelo agente deve preservar o foco. A lista de etapas mantém os estados atuais e permanece expandida após a conclusão. A conexão precisa representar o estado real, incluindo reconexão e falha. Usar a infraestrutura existente de painéis e temas e medir atualizações da sidebar e do compositor com streaming em segundo plano.
