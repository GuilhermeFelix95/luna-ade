# Luna

ADE leve e open source (nome provisório). Specs em [specs/](specs/README.md).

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
