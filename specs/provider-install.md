# Instalar a CLI de um provedor pelo botão "Instalar"

Status: aguardando aprovação do mockup e deste contrato. Piloto: Muse Code. Validar primeiro no Windows desktop.
Escopo: desktop e web, layout não compacto. Mobile fica fora (o daemon instala na máquina dele, mas o app não executa nada local).

## Problema

O botão "Instalar" da página do provedor só abre um link (`installUrl`). O Luna já sabe atualizar uma CLI (`provider.installation.update.*`), mas não instalar.

## Decisões fechadas

1. Branch própria, `feat/provider-install`.
2. Piloto no Muse Code; depois cada provedor ganha só a declaração do seu instalador.
3. O Luna executa o **instalador oficial do fabricante**, de um host oficial declarado pelo provedor. Não baixa nem empacota binários.
4. Nada roda sem confirmação que mostra o **comando exato** e o host de origem.
5. **PATH só do Luna.** O Luna instala em uma pasta dele e a acrescenta ao PATH usado para iniciar agentes. O PATH do sistema não muda.

## O que o instalador oficial do Muse faz (script lido, não executado)

Fonte: `https://dev.meta.ai/install.ps1`, 8 KB, lido em 2026-12-10.

- Instala em `%LOCALAPPDATA%\Programs\muse`, ou em `MUSE_INSTALL_DIR` quando definida.
- Cria o atalho `muse.cmd` e baixa o launcher de `https://api.meta.ai/muse-launcher.ps1` (só HTTPS, checksum quando o servidor anuncia).
- **Altera o PATH do usuário no registro**, a menos que `MUSE_NO_MODIFY_PATH` esteja definida.
- Sai com código diferente de zero em qualquer falha (`Die`).
- Não precisa de `-ExecutionPolicy`: roda como comando (`irm … | iex`), não como arquivo.

Com isso a decisão 5 se cumpre sem remendo: o Luna define `MUSE_INSTALL_DIR=<LUNA_HOME>/tools/muse` e `MUSE_NO_MODIFY_PATH=1`.

## Contrato

### Plugin (`ProviderInstallation`)

Novo campo opcional `install`:

| Campo                               | Significado                                                                                              |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `host`                              | Host oficial do instalador (ex.: `dev.meta.ai`).                                                         |
| `commands.win32` / `commands.posix` | A linha exata executada em cada plataforma.                                                              |
| `env`                               | Variáveis para a instalação (ex.: `MUSE_NO_MODIFY_PATH=1`). O Luna acrescenta o diretório de instalação. |

O daemon recusa a instalação quando a linha não tem URL `https` ou quando o host da URL difere de `host`.

### Protocolo (aditivo, sem quebrar clientes antigos)

- `ProviderInstallationSchema` ganha `install?: { command: string; host: string }` (a linha da plataforma do daemon) e `canInstall?: boolean`.
- Nova RPC `provider.installation.install.request` com `.response` que devolve o mesmo snapshot do update. Gate por `server_info.features`, sem caminho alternativo.
- A operação ganha `kind: "install" | "update"` (opcional). Progresso, saída e cancelamento reaproveitam `provider.installation.update.subscribe` e `.progress`: há uma operação por provedor, e instalar e atualizar não rodam juntas.

### Daemon

- `ProviderInstallations.install(provider)` usa a mesma `ProviderUpdateOperation`, com limite de saída e cancelamento.
- Windows: `powershell.exe -NoProfile -NonInteractive -Command <linha>`, com `System32` no início do PATH (mesmo cuidado do update do Codex). POSIX: `sh -c <linha>`.
- Sucesso = código 0 **e** a CLI aparece na inspeção depois. Código 0 sem a CLI achada é falha com mensagem própria.
- O diretório `<LUNA_HOME>/tools/<provider>` entra no PATH de todo launch do provedor, mesmo antes da instalação (pasta ausente é ignorada).

## UI

Reaproveita a seção de instalação já existente.

| Estado                          | Mostra                                                                                              |
| ------------------------------- | --------------------------------------------------------------------------------------------------- |
| Não instalado, com `canInstall` | Botão "Instalar" abre o diálogo de confirmação.                                                     |
| Não instalado, sem `canInstall` | Comportamento atual: abre `installUrl`.                                                             |
| Confirmando                     | Título, o comando exato em bloco monoespaçado, "Origem: host", Cancelar e Instalar.                 |
| Instalando                      | Saída ao vivo (mesmo componente do update), "Cancelar instalação". Fechar o diálogo não interrompe. |
| Concluído                       | "Muse Code instalado", versão encontrada, Fechar.                                                   |
| Falha                           | Mensagem curta e a saída; "Tentar de novo" e "Abrir guia" (`installUrl`).                           |

Textos em sentença, sem ponto final em rótulos, sem "com sucesso". Chaves em todos os 9 idiomas.
Mockup: aprovado quando o usuário responder no chat (3 estados: confirmar, instalando, concluído).

## Testes

- Daemon: recusa de host divergente; linha por plataforma; sucesso exige CLI achada; cancelamento aborta; PATH do launch inclui a pasta de tools.
- Protocolo: campos opcionais, cliente antigo ignora.
- UI: estados do diálogo.
- Sem baixar nada de verdade nos testes: o runner é injetado e o teste usa um instalador falso local.

## Fora de escopo

- Instalar os outros provedores (só descrever o instalador de cada um depois).
- Desinstalar.
- Atualizar o Muse (já existe).
