WAILS ?= $(shell go env GOPATH)/bin/wails3
VERSION := 0.1.0
# Set only for a release: a copy built from the code never updates itself.
RELEASE :=

.PHONY: build run test verify deb measure bindings install-user
USERDATA := $(or $(XDG_DATA_HOME),$(HOME)/.local/share)

frontend/node_modules: frontend/package.json
	cd frontend && npm install --no-fund --no-audit
	touch $@

bindings:
	$(WAILS) generate bindings -ts -d frontend/bindings ./cmd/luna

frontend/dist/index.html: frontend/node_modules bindings $(shell find frontend/src -type f) frontend/index.html
	cd frontend && npm run build

build: frontend/dist/index.html
	go build -tags production -trimpath -buildvcs=false -ldflags="-w -s -X main.version=$(RELEASE)" -o bin/luna ./cmd/luna

run: build
	./bin/luna

test: frontend/node_modules
	go test ./internal/...
	cd frontend && npm test

verify: build test
	gofmt -l cmd internal frontend/embed.go | (! grep .)
	go vet ./cmd/... ./internal/...
	cd frontend && npm run lint && npm run fmt:check && npm run check

deb: build
	VERSION=$(VERSION) $(WAILS) tool package -format deb -name luna -config packaging/nfpm.yaml -out bin

measure: deb
	scripts/measure.sh

# Menu entry and icon for this user, running the build in this folder.
install-user: build
	install -Dm644 frontend/src/lib/pantera.svg "$(USERDATA)/icons/hicolor/scalable/apps/dev.luna.app.svg"
	mkdir -p "$(USERDATA)/applications"
	sed 's|^Exec=.*|Exec="$(CURDIR)/bin/luna"|' packaging/dev.luna.app.desktop > "$(USERDATA)/applications/dev.luna.app.desktop"
