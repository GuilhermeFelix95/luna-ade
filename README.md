# Luna

ADE leve e open source. Specs em [specs/](specs/README.md).

## Aviso sobre o Claude

A conversa em chat com o Claude usa o `claude` instalado na sua máquina, com o seu login. Os [termos da Anthropic](https://code.claude.com/docs/en/legal-and-compliance) não permitem que apps de terceiros usem os planos Free, Pro ou Max: sua conta pode ser limitada, e o risco é seu. A sessão de terminal roda o `claude` original, sem modificação.

## Requisitos (Linux)

Go 1.26+, Node 22+, GTK4, WebKitGTK 6.0, Wails CLI 3.2.0 e o `claude` instalado.

```bash
sudo apt install build-essential pkg-config libgtk-4-dev libwebkitgtk-6.0-dev
```

```bash
go install github.com/wailsapp/wails/v3/cmd/wails3@v3.2.0
```

## Comandos

`make run`, `make test`, `make verify`, `make deb`, `make measure`.
