WAILS ?= $(shell go env GOPATH)/bin/wails3
VERSION := 0.1.0
# Set only for a release: a copy built from the code never updates itself.
RELEASE :=
# A copy built from the code is "Luna Dev" and has its own binary.
BIN = bin/luna$(if $(RELEASE),,-dev)

.PHONY: build run test verify deb measure bindings install-user eval-bin eval-smoke
USERDATA := $(or $(XDG_DATA_HOME),$(HOME)/.local/share)

frontend/node_modules: frontend/package.json
	cd frontend && npm install --no-fund --no-audit
	touch $@

bindings:
	$(WAILS) generate bindings -ts -d frontend/bindings ./cmd/luna

frontend/dist/index.html: frontend/node_modules bindings $(shell find frontend/src -type f) frontend/index.html
	cd frontend && npm run build

build: frontend/dist/index.html
	go build -tags production -trimpath -buildvcs=false -ldflags="-w -s -X main.version=$(RELEASE)" -o $(BIN) ./cmd/luna

run: build
	./$(BIN)

test: frontend/node_modules
	go test ./internal/...
	cd frontend && npm test

verify: build test
	gofmt -l cmd internal frontend/embed.go | (! grep .)
	go vet ./cmd/... ./internal/...
	cd frontend && npm run lint && npm run fmt:check && npm run check

# The package is always a release build.
deb: RELEASE := $(VERSION)
deb: build
	VERSION=$(VERSION) $(WAILS) tool package -format deb -name luna -config packaging/nfpm.yaml -out bin

measure: deb
	scripts/measure.sh

# "Luna Dev" in this user's menu, running the build in this folder.
install-user: build
	install -Dm644 packaging/dev.luna.app.dev.svg "$(USERDATA)/icons/hicolor/scalable/apps/dev.luna.app.dev.svg"
	# The desktop only looks for new icons when the theme folder changes.
	touch "$(USERDATA)/icons/hicolor"
	mkdir -p "$(USERDATA)/applications"
	sed 's|^Exec=.*|Exec="$(CURDIR)/$(BIN)"|' packaging/dev.luna.app.dev.desktop > "$(USERDATA)/applications/dev.luna.app.dev.desktop"

# Evaluation binary: static, no GTK, no database. See specs/avaliacao.md.
eval-bin:
	CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o bench/harbor/bin/luna-agent ./cmd/luna-agent

eval-smoke: eval-bin
	bench/harbor/smoke.sh
