# Inicialização no Windows

## Objetivo

Reduzir o tempo entre iniciar o aplicativo desktop e a primeira ação disponível. Medir antes e depois no mesmo cenário.

## Linha de base exploratória

Em 10/12/2026, com a versão instalada em `C:\Program Files\Luna`, uma instância com dados isolados e configuração de primeiro uso chegou ao botão habilitado “Pular” em 8,24 s, 7,17 s, 7,87 s e 7,30 s. A ferramenta de acessibilidade adiciona latência, portanto estes tempos são limites superiores, não tempos exatos de renderização. Em outra tentativa o botão não foi detectado em 30 s; a causa ainda não foi estabelecida.

Nas duas execuções em que a janela também foi observada, a detecção ocorreu em 1,58 s e 2,61 s, respectivamente. Isso inclui a latência de observação e não identifica o trabalho que domina o tempo até a ação.

## Pendente

- Os marcadores do processo principal são ativados por `LUNA_STARTUP_TIMING=1` e registram tempos desde o início do processo, sem conteúdo do usuário. Eles cobrem bootstrap, inicialização do Electron, perfis do navegador, ponte Muse, janela, DOM e carregamento; ainda falta correlacioná-los com a primeira ação utilizável.
- Validar os marcadores em uma build local instrumentada e adicionar uma medição do primeiro controle utilizável.
- Repetir medições para primeiro uso e sessão existente, em condições equivalentes, e comparar os resultados.
- Identificar o gargalo por perfil antes de alterar o caminho de inicialização e medir novamente após a correção.
- As tentativas de obter um trace automático via flags do Chromium e pré-carregamento da API de tracing do Electron não produziram arquivo na versão instalada.
